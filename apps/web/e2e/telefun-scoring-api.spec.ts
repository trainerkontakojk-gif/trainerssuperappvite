import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";
import { fetchOwnedTelefunQueueJobs } from "./helpers/telefunScoringQueueHarness";
import {
  TELEFUN_HEARING,
  TELEFUN_REPORT,
  agentSpeechWebm,
  geminiAudio,
  geminiCallKind,
  geminiReply,
  type GeminiPayload,
} from "./helpers/telefunScoringFixtures";

/**
 * Telefun — `POST /telefun/score/:id` pada backend lokal sungguhan.
 *
 * JWT, Hono, PostgREST/RPC, logging, dan FFmpeg sungguhan; rekaman/provider
 * adalah fixture. Rekaman didengar sekali, lalu satu panggilan teks menulis
 * penjelasannya; coaching tetap terpisah. Isi permintaan ke provider diuji di
 * `telefun-astra-scoring-api.spec.ts`.
 */

const env = readLoopbackEnv();
const ns = `telefun-score-${randomUUID().slice(0, 8)}`;
let agent: Awaited<ReturnType<typeof createUserWithJwt>>;
let adminUser: Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let guardedFetch: typeof fetch;
const providerCalls: { kind: string; payload: GeminiPayload }[] = [];
const sessionIds: string[] = [];
const claimTimeouts: number[] = [];
/** Agent words; the fixture sessions have no call transcript of their own. */
let transcript: string;
let fillers: string[];
/** Replaces the whole hearing reply. */
let hearingText: string | undefined;
let recording: Buffer;
let releaseCoaching: (() => void) | undefined;
let holdCoaching = false;
let coachingWrites = 0;
let providerScores = { rate: 9.9, fillers: 9.9 };
let changePolicyAfterHearing = false;
const requestedModelUrls: string[] = [];
let abortAfterHearing: AbortController | undefined;
/** 28 words over 12 s = 140 WPM. */
const SPEECH_SECONDS = 12;
const speech = agentSpeechWebm(SPEECH_SECONDS);
const wordsFor = (wordsPerMinute: number) =>
  Array<string>(Math.round((wordsPerMinute * SPEECH_SECONDS) / 60))
    .fill("layanan")
    .join(" ");

/** Measured speech time may differ from the tone by a frame or two. */
function expectWpm(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(3);
}

async function createSession(overrides: Record<string, unknown> = {}) {
  const id = randomUUID();
  sessionIds.push(id);
  const { error } = await createAdmin(env)
    .from("telefun_history")
    .insert({
      id,
      user_id: agent.userId,
      scenario_title: `${ns} transkripsi`,
      consumer_name: "Konsumen Uji",
      status: "completed",
      telefun_model_id: "gemini-3.8-live",
      telefun_transport: "gemini-live",
      scoring_status: "pending",
      recording_status: "ready",
      recording_error: null,
      recording_path: `${agent.userId}/${id}/full_call.webm`,
      agent_recording_path: `${agent.userId}/${id}/agent_only.webm`,
      recording_ready_at: new Date().toISOString(),
      duration_seconds: 300,
      messages: [],
      ...overrides,
    });
  expect(error).toBeNull();
  return id;
}

async function score(id: string) {
  return tnaApiRequest(app, `http://localhost/api/v1/telefun/score/${id}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${agent.token}` },
  });
}

async function setThinkingPolicy(scope: string, thinkingLevel: string | null) {
  return tnaApiRequest(
    app,
    `http://localhost/api/v1/ai/monitoring/thinking/${scope}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ thinkingLevel }),
    },
  );
}

async function setTelefunAssessmentModel(modelId: string) {
  return tnaApiRequest(
    app,
    "http://localhost/api/v1/ai/monitoring/models/telefun_assessment",
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ modelId }),
    },
  );
}

async function resetTelefunAssessmentModel() {
  if (
    runSql(env, "SELECT to_regclass('public.ai_model_policy') IS NOT NULL") !==
    "t"
  ) {
    return;
  }
  await tnaApiRequest(
    app,
    "http://localhost/api/v1/ai/monitoring/models/telefun_assessment",
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminUser.token}` },
    },
  );
  (
    await import("../../api/src/lib/ai-model-policy")
  ).invalidateAiModelPolicyCache();
}

async function clearThinkingPoliciesIfAvailable() {
  if (
    runSql(
      env,
      "SELECT to_regclass('public.ai_thinking_policy') IS NOT NULL",
    ) !== "t"
  ) {
    return;
  }
  // Setup, not the behaviour under test: reset through the same library call
  // the DELETE route uses. Eight HTTP resets per test spent the admin's
  // 200-requests-per-minute API budget before the file finished (429).
  const { deleteAiThinkingPolicy } =
    await import("../../api/src/lib/ai-thinking-policy");
  for (const scope of [
    "ketik_reply",
    "ketik_review",
    "pdkt_reply",
    "pdkt_evaluation",
    "telefun_assessment",
    "telefun_coaching",
    "sidak_forecast",
  ]) {
    await deleteAiThinkingPolicy(createAdmin(env), scope, adminUser.userId);
  }
  runSql(env, "DELETE FROM ai_thinking_policy_audit;");
}

async function readSession(id: string) {
  const result = await createAdmin(env)
    .from("telefun_history")
    .select(
      "voice_assessment, score, scoring_status, scoring_last_error, scoring_next_attempt_at",
    )
    .eq("id", id)
    .single();
  expect(result.error).toBeNull();
  return result.data!;
}

async function usageLogs() {
  const result = await createAdmin(env)
    .from("ai_usage_logs")
    .select("action, user_id, model_id, input_tokens, output_tokens")
    .eq("user_id", agent.userId);
  expect(result.error).toBeNull();
  return result.data!;
}

const FEEDBACK =
  "Tempo bicara stabil dan jelas sehingga konsumen mudah mengikuti.";
const ASPECT = {
  score: 8.3,
  verdict: "Baik sekali, konsisten",
  feedback: FEEDBACK,
};
/** Penilaian tersimpan yang lengkap: analisis suara memakai cache, tanpa AI. */
const CACHED_ASSESSMENT = {
  overallScore: 8.3,
  speakingRate: { ...ASPECT, wordsPerMinute: 140 },
  intonation: ASPECT,
  articulation: ASPECT,
  fillerWords: { ...ASPECT, count: 0, examples: [] },
  emotionalTone: { ...ASPECT, dominant: "tenang" },
  transcript: "Selamat siang, dengan layanan konsumen OJK.",
  highlights: [
    "Menyapa konsumen dengan ramah",
    "Mengonfirmasi data konsumen",
    "Menutup panggilan dengan sopan",
  ],
  strengths: ["Suara jelas sekali", "Tempo bicara stabil", "Nada tetap tenang"],
  holdManagement: null,
};

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    GEMINI_PROXY_URL: "",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "generativelanguage.googleapis.com") {
      requestedModelUrls.push(url.pathname);
      const payload = (await request.json()) as GeminiPayload;
      const scoringKind = geminiCallKind(payload);
      const kind = scoringKind === "other" ? "coaching" : scoringKind;
      providerCalls.push({ kind, payload });
      if (kind === "hearing") {
        if (changePolicyAfterHearing) {
          runSql(
            env,
            "INSERT INTO ai_model_policy(task,model_id) VALUES ('telefun_assessment','gemini-3.5-flash-lite') ON CONFLICT(task) DO UPDATE SET model_id=EXCLUDED.model_id;",
          );
          (
            await import("../../api/src/lib/ai-model-policy")
          ).invalidateAiModelPolicyCache();
        }
        abortAfterHearing?.abort();
        return geminiReply(
          hearingText ?? { ...TELEFUN_HEARING, fillers, transcript },
        );
      }
      if (kind === "coaching") {
        if (holdCoaching)
          await new Promise<void>((resolve) => {
            releaseCoaching = resolve;
          });
        return geminiReply({
          recommendations: [
            {
              text: "Jelaskan langkah pemeriksaan secara runtut.",
              priority: 3,
            },
          ],
        });
      }
      return geminiReply({
        ...TELEFUN_REPORT,
        speakingRate: {
          ...TELEFUN_REPORT.speakingRate,
          score: providerScores.rate,
        },
        fillerWords: {
          ...TELEFUN_REPORT.fillerWords,
          score: providerScores.fillers,
        },
      });
    }
    if (
      url.origin === new URL(env.apiUrl).origin &&
      url.pathname.startsWith("/storage/v1/object/") &&
      request.method === "GET"
    ) {
      return new Response(new Uint8Array(recording), {
        headers: { "Content-Type": "audio/webm" },
      });
    }
    if (
      url.origin === new URL(env.apiUrl).origin &&
      url.pathname === "/rest/v1/rpc/claim_telefun_scoring"
    ) {
      claimTimeouts.push(
        (await request.clone().json()).p_claim_timeout_seconds,
      );
    }
    if (
      url.origin === new URL(env.apiUrl).origin &&
      url.pathname === "/rest/v1/rpc/upsert_telefun_coaching_summary"
    ) {
      const response = await guardedFetch(request);
      coachingWrites += 1;
      return response;
    }
    return guardedFetch(request);
  };
  adminUser = await createUserWithJwt(env, "admin", `${ns}-admin`);
  agent = await createUserWithJwt(env, "trainer", ns);
  app = (await import("../../api/src/app")).default as unknown as Hono;
  const { env: apiEnv } = await import("../../api/src/lib/env");
  expect(apiEnv.VITE_SUPABASE_URL).toBe(env.apiUrl);
});

test.beforeEach(async () => {
  providerCalls.length = 0;
  requestedModelUrls.length = 0;
  claimTimeouts.length = 0;
  transcript = wordsFor(140);
  fillers = [];
  hearingText = undefined;
  recording = speech;
  holdCoaching = false;
  coachingWrites = 0;
  providerScores = { rate: 9.9, fillers: 9.9 };
  abortAfterHearing = undefined;
  releaseCoaching = undefined;
  changePolicyAfterHearing = false;
  await resetTelefunAssessmentModel();
  // This suite exercises the Gemini transcription and assessment contract.
  // No overwrite of an existing coaching policy in a developer database.
  runSql(env, `INSERT INTO ai_model_policy(task,model_id,updated_by)
    VALUES ('telefun_assessment','gemini-3.8-flash','${adminUser.userId}'),
           ('telefun_coaching','gemini-3.8-flash','${adminUser.userId}')
    ON CONFLICT (task) DO NOTHING;`);
  await clearThinkingPoliciesIfAvailable();
  const deleted = await createAdmin(env)
    .from("ai_usage_logs")
    .delete()
    .eq("user_id", agent.userId);
  expect(deleted.error).toBeNull();
});

test.afterEach(async () => {
  const expectedCoaching =
    providerCalls.filter((call) => call.kind === "report").length +
    (holdCoaching ? 1 : 0);
  // The response can return before the fire-and-forget coaching request starts.
  // Join its DB write as well as usage before deleting/resetting this run's data.
  await expect
    .poll(() => providerCalls.filter((call) => call.kind === "coaching").length)
    .toBe(expectedCoaching);
  releaseCoaching?.();
  await expect.poll(() => coachingWrites).toBe(expectedCoaching);
  await expect
    .poll(async () => (await usageLogs()).length)
    .toBe(providerCalls.length);
});

test.afterAll(async () => {
  if (guardedFetch) globalThis.fetch = guardedFetch;
  await resetTelefunAssessmentModel();
  await clearThinkingPoliciesIfAvailable();
  if (adminUser) {
    runSql(env, `DELETE FROM ai_model_policy WHERE task='telefun_coaching' AND updated_by='${adminUser.userId}';`);
    const deletedAdmin = await createAdmin(env).auth.admin.deleteUser(
      adminUser.userId,
    );
    expect(deletedAdmin.error, "delete run admin user").toBeNull();
  }
  if (!agent) return;
  const admin = createAdmin(env);
  if (sessionIds.length > 0) {
    const deleted = await admin
      .from("telefun_history")
      .delete()
      .in("id", sessionIds);
    expect(deleted.error, "delete run scoring session").toBeNull();
    const remaining = await admin
      .from("telefun_history")
      .select("id")
      .in("id", sessionIds);
    expect(remaining.error, "read back deleted scoring session").toBeNull();
    expect(remaining.data).toEqual([]);
  }
  const deletedUsage = await admin
    .from("ai_usage_logs")
    .delete()
    .eq("user_id", agent.userId);
  expect(deletedUsage.error).toBeNull();
  const deletedUser = await admin.auth.admin.deleteUser(agent.userId);
  expect(deletedUser.error, "delete run scoring auth user").toBeNull();
});

test("the score returns without waiting for the coaching summary", async () => {
  holdCoaching = true;
  const id = randomUUID();
  sessionIds.push(id);
  const { data: row, error } = await createAdmin(env)
    .from("telefun_history")
    .insert({
      id,
      user_id: agent.userId,
      scenario_title: `${ns} skor`,
      consumer_name: "Konsumen Uji",
      status: "completed",
      scoring_status: "pending",
      recording_status: "ready",
      recording_error: null,
      recording_path: `${agent.userId}/${id}/full_call.webm`,
      agent_recording_path: `${agent.userId}/${id}/agent_only.webm`,
      recording_ready_at: new Date().toISOString(),
      voice_assessment: CACHED_ASSESSMENT,
    })
    .select("id")
    .single();
  expect(error).toBeNull();

  const response = await Promise.race([
    tnaApiRequest(app, `http://localhost/api/v1/telefun/score/${row!.id}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${agent.token}` },
    }),
    new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), 10_000),
    ),
  ]);

  expect(response, "the score waited for the coaching AI call").not.toBe(
    "timeout",
  );
  if (response === "timeout") return;
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    success: boolean;
    data: { score: number };
  };
  expect(body.data.score).toBe(8.3);
  // The coaching call was still started.
  await expect.poll(() => providerCalls.length).toBeGreaterThan(0);
});

test("new scoring hears the recording once and persists measured speech facts and clamped scores", async () => {
  fillers = ["Eh", "hm", "anu"];
  const id = await createSession();
  const response = await score(id);
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(providerCalls.map((c) => c.kind)).toEqual([
    "hearing",
    "report",
    "coaching",
  ]);
  expect(
    providerCalls.map((call) => Boolean(geminiAudio(call.payload))),
  ).toEqual([true, false, false]);
  // Two serial 180s provider budgets must fit inside the actual RPC claim lease.
  expect(claimTimeouts[0]).toBeGreaterThan(360);
  const stored = await readSession(id);
  expect(stored.scoring_status).toBe("completed");
  expect(stored.voice_assessment).toEqual(body.data.assessment);
  expect(stored.voice_assessment).toMatchObject({
    transcript,
    speakingRate: { score: 9.9 },
    intonation: { score: 6 },
    articulation: { score: 8 },
    emotionalTone: { score: 7, dominant: "tenang" },
    fillerWords: { count: 3, score: 6, examples: ["Eh", "hm", "anu"] },
    overallScore: 7.4,
    reviewTranscript: null,
  });
  expectWpm(stored.voice_assessment.speakingRate.wordsPerMinute, 140);
  const metrics = stored.voice_assessment.communicationProfile.metrics;
  expect(
    metrics.find((m: { key: string }) => m.key === "speakingRate"),
  ).toMatchObject({
    rawValue: stored.voice_assessment.speakingRate.wordsPerMinute,
    score: 9.9,
  });
  expect(
    metrics.find((m: { key: string }) => m.key === "fillers"),
  ).toMatchObject({ rawValue: 3, score: 6 });
  const logs = await usageLogs();
  expect(
    logs
      .filter((l) => l.action !== "coaching_summary")
      .map((l) => l.action)
      .sort(),
  ).toEqual(["voice_assessment", "voice_assessment_report"]);
  expect(
    logs.every(
      (l) =>
        l.model_id === "gemini-3.8-flash" &&
        l.user_id === agent.userId &&
        l.input_tokens === 10 &&
        l.output_tokens === 5,
    ),
  ).toBe(true);
  const { getUsageActionDefinition } =
    await import("../../api/src/lib/ai-usage-categories");
  // Rows logged before 2026-12-24 keep their category.
  for (const action of ["voice_assessment_report", "voice_transcription"])
    expect(getUsageActionDefinition(action)).toMatchObject({
      category: "review",
      itemKey: "telefun_assessment",
    });
});

const thinkingLevels = () =>
  providerCalls.map(
    (call) => call.payload.generationConfig.thinkingConfig?.thinkingLevel,
  );

test("configured thinking levels are sent per Telefun scope", async () => {
  expect((await setThinkingPolicy("telefun_assessment", "MEDIUM")).status).toBe(
    200,
  );
  expect((await setThinkingPolicy("telefun_coaching", "HIGH")).status).toBe(
    200,
  );
  expect((await score(await createSession())).status).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(thinkingLevels()).toEqual(["MEDIUM", "MEDIUM", "HIGH"]);
});

test("a level the model does not support falls back to LOW, never to the model default", async () => {
  expect((await setTelefunAssessmentModel("gemini-4-neon")).status).toBe(200);
  // Gemini 4 models do not support MINIMAL.
  expect(
    (await setThinkingPolicy("telefun_assessment", "MINIMAL")).status,
  ).toBe(200);
  expect((await score(await createSession())).status).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  // Both scoring calls follow telefun_assessment; coaching has its own
  // telefun_coaching policy (fixture gemini-3.8-flash, MEDIUM).
  expect(requestedModelUrls).toHaveLength(3);
  expect(requestedModelUrls[0]).toContain("gemini-4-neon");
  expect(requestedModelUrls[1]).toContain("gemini-4-neon");
  expect(requestedModelUrls[2]).toContain("gemini-3.8-flash");
  expect(thinkingLevels()).toEqual(["LOW", "LOW", "MEDIUM"]);
});

test("cached historical scoring remains unchanged without any provider request", async () => {
  const id = await createSession({
    scoring_status: "completed",
    score: 8.3,
    voice_assessment: CACHED_ASSESSMENT,
  });
  const response = await score(id);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.cached).toBe(true);
  expect(body.data.assessment).toEqual(CACHED_ASSESSMENT);
  expect((await readSession(id)).voice_assessment).toEqual(CACHED_ASSESSMENT);
  expect(providerCalls).toEqual([]);
  expect(await usageLogs()).toEqual([]);
});

for (const invalid of [
  {
    name: "malformed JSON",
    text: "{rusak",
    error: "Format hasil analisis tidak valid.",
  },
  {
    name: "missing indicator",
    text: JSON.stringify({ ...TELEFUN_HEARING, intonation: undefined }),
    error: "Format hasil analisis tidak valid.",
  },
  {
    name: "empty transcript",
    text: JSON.stringify({ ...TELEFUN_HEARING, transcript: "" }),
    error: "Transkrip rekaman agen gagal dibuat.",
  },
  {
    name: "short speech",
    error:
      "Rekaman bicara agen terlalu pendek untuk dinilai (minimal 5 detik).",
    // The reason is the user's to act on: a new call, not a retry.
    permanent: true,
    response: {
      status: 422,
      code: "AGENT_SPEECH_TOO_SHORT",
      message:
        "Rekaman bicara agen terlalu pendek untuk dinilai (minimal 5 detik).",
    },
  },
] as {
  name: string;
  text?: string;
  error: string;
  permanent?: boolean;
  response?: { status: number; code: string; message: string };
}[]) {
  test(`hearing failure: ${invalid.name} stops scoring and ${invalid.permanent ? "leaves" : "retains"} the retry queue`, async () => {
    hearingText = invalid.text;
    if (invalid.permanent) recording = agentSpeechWebm(3);
    const id = await createSession();
    const response = await score(id);
    const expected = invalid.response ?? {
      status: 500,
      code: "ANALYSIS_ERROR",
      message: "Gagal melakukan analisis suara.",
    };
    expect(response.status).toBe(expected.status);
    expect((await response.json()).error).toMatchObject({
      code: expected.code,
      message: expected.message,
    });
    // Too little speech is measured locally, before any paid call.
    expect(providerCalls.map((c) => c.kind)).toEqual(
      invalid.permanent ? [] : ["hearing"],
    );
    const stored = await readSession(id);
    expect(stored.voice_assessment).toBeNull();
    expect(stored.score).toBeNull();
    expect(stored.scoring_status).toBe("failed");
    expect(stored.scoring_last_error).toBe(invalid.error);
    // Manual failures have a null retry date: production treats null as due.
    // Prove actual queue eligibility rather than requiring worker-only backoff.
    // A permanent failure must leave the queue: retrying it cannot succeed.
    const service =
      await import("../../api/src/services/telefun-scoring-service");
    const queued = await fetchOwnedTelefunQueueJobs(
      env,
      agent.userId,
      [id],
      invalid.permanent ? [] : [id],
      service.fetchPendingJobs,
    );
    expect(queued.map((job) => job.sessionId)).toEqual(
      invalid.permanent ? [] : [id],
    );
    if (invalid.permanent) {
      // An explicit user retry still runs, and a later transient failure
      // re-enters the queue: the permanent marker does not outlive its claim.
      recording = speech;
      hearingText = "{rusak";
      const retried = await score(id);
      expect(retried.status).toBe(500);
      expect(providerCalls.map((call) => call.kind)).toEqual(["hearing"]);
      const requeued = await fetchOwnedTelefunQueueJobs(
        env,
        agent.userId,
        [id],
        [id],
        service.fetchPendingJobs,
      );
      expect(requeued.map((job) => job.sessionId)).toEqual([id]);
    }
    if (invalid.name === "malformed JSON") {
      const worker =
        await import("../../api/src/workers/telefun-scoring-worker");
      const result = await worker.processNextBatch(
        {
          ...service,
          fetchPendingJobs: (limit) =>
            fetchOwnedTelefunQueueJobs(
              env,
              agent.userId,
              [id],
              [id],
              service.fetchPendingJobs,
              limit,
            ),
        },
        { batchSize: 1 },
      );
      expect(result).toMatchObject({
        processed: 1,
        rescheduled: 1,
        completed: 0,
      });
      expect((await readSession(id)).scoring_next_attempt_at).not.toBeNull();
      expect(providerCalls.map((call) => call.kind)).toEqual([
        "hearing",
        "hearing",
      ]);
      // Advance only this fixture's due date, not the provider/backoff clock.
      const due = await createAdmin(env)
        .from("telefun_history")
        .update({
          scoring_next_attempt_at: new Date(Date.now() - 1000).toISOString(),
        })
        .eq("id", id)
        .eq("user_id", agent.userId);
      expect(due.error).toBeNull();
      const exhausted = await worker.processNextBatch(
        {
          ...service,
          fetchPendingJobs: (limit) =>
            fetchOwnedTelefunQueueJobs(
              env,
              agent.userId,
              [id],
              [id],
              service.fetchPendingJobs,
              limit,
            ),
        },
        { batchSize: 1 },
      );
      expect(exhausted).toMatchObject({
        processed: 1,
        failed: 1,
        rescheduled: 0,
      });
      const stopped = await worker.processNextBatch(
        {
          ...service,
          fetchPendingJobs: (limit) =>
            fetchOwnedTelefunQueueJobs(
              env,
              agent.userId,
              [id],
              [],
              service.fetchPendingJobs,
              limit,
            ),
        },
        { batchSize: 1 },
      );
      expect(stopped).toMatchObject({ processed: 0, completed: 0 });
      expect(providerCalls.map((call) => call.kind)).toEqual([
        "hearing",
        "hearing",
        "hearing",
      ]);
      // Explicit user retry remains available even when automatic retry stops.
      hearingText = undefined;
      const manualRetry = await score(id);
      expect(manualRetry.status).toBe(200);
      expect((await readSession(id)).scoring_status).toBe("completed");
    }
  });
}

test("rubric bands follow the measured rate and counted fillers, with hold normalization", async () => {
  for (const band of [
    { wpm: 110, fillers: 0, rateScore: 6, fillerScore: 9.9 },
    { wpm: 125, fillers: 1, rateScore: 8, fillerScore: 8 },
    { wpm: 125, fillers: 2, rateScore: 8, fillerScore: 8 },
    { wpm: 140, fillers: 3, rateScore: 9.9, fillerScore: 6 },
    { wpm: 140, fillers: 6, rateScore: 9.9, fillerScore: 6 },
    { wpm: 160, fillers: 7, rateScore: 8, fillerScore: 3 },
    { wpm: 175, fillers: 0, rateScore: 6, fillerScore: 9.9 },
  ]) {
    transcript = wordsFor(band.wpm);
    fillers = Array<string>(band.fillers).fill("eh");
    const id = await createSession({
      session_metrics: {
        hold: {
          intervals: [{ sequence: 1, startedAtMs: 1000, endedAtMs: 2000 }],
        },
      },
    });
    const response = await score(id);
    const body = await response.json();
    expect(response.status, JSON.stringify(band)).toBe(200);
    const assessment = body.data.assessment;
    expectWpm(assessment.speakingRate.wordsPerMinute, band.wpm);
    expect(assessment.speakingRate.score).toBe(band.rateScore);
    expect(assessment.fillerWords).toMatchObject({
      count: band.fillers,
      score: band.fillerScore,
      examples: band.fillers ? ["eh"] : [],
    });
    // Heard scores 6, 8 and 7, plus 10 for the hold.
    expect(assessment.overallScore).toBe(
      Math.round(((band.rateScore + band.fillerScore + 21 + 10) / 6) * 10) / 10,
    );
    await expect
      .poll(async () => (await usageLogs()).length)
      .toBe(providerCalls.length);
  }
});

test("fresh rerun replaces old transcript and clamps low provider scores upward", async () => {
  providerScores = { rate: 0, fillers: 0 };
  const id = await createSession({
    scoring_status: "completed",
    score: 8.3,
    voice_assessment: CACHED_ASSESSMENT,
  });
  const response = await tnaApiRequest(
    app,
    `http://localhost/api/v1/telefun/score/${id}/rerun`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${agent.token}` },
    },
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  expect(body.data.assessment).toMatchObject({
    transcript,
    speakingRate: { score: 9 },
    fillerWords: { count: 0, examples: [], score: 9 },
    overallScore: 7.8,
  });
  expect((await readSession(id)).voice_assessment).toEqual(
    body.data.assessment,
  );
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(providerCalls.map((call) => call.kind)).toEqual([
    "hearing",
    "report",
    "coaching",
  ]);
});

test("filler examples retain actual spellings but are capped at ten unique matches", async () => {
  const examples = [
    "eh",
    "eeh",
    "eeeh",
    "hm",
    "hmm",
    "hmmm",
    "em",
    "emm",
    "emmm",
    "anu",
    "gitu",
    "apa ya",
    "eee",
  ];
  fillers = [...examples, "eh"];
  const response = await score(await createSession());
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.assessment.fillerWords).toMatchObject({
    count: 14,
    examples: examples.slice(0, 10),
    score: 3,
  });
});

test("outside-range rate keeps severe scores but never falls between rubric bands", async () => {
  transcript = wordsFor(90);
  for (const [raw, expected] of [
    [2, 2],
    [3.5, 4],
  ]) {
    providerScores.rate = raw!;
    const response = await score(await createSession());
    expect(response.status).toBe(200);
    expect((await response.json()).data.assessment.speakingRate.score).toBe(
      expected,
    );
  }
});

test("worker abort while hearing does not admit the report or persist guessed results", async () => {
  const id = await createSession();
  const controller = new AbortController();
  abortAfterHearing = controller;
  const service =
    await import("../../api/src/services/telefun-scoring-service");
  const worker = await import("../../api/src/workers/telefun-scoring-worker");
  const result = await worker.processNextBatch(
    {
      ...service,
      fetchPendingJobs: (limit) =>
        fetchOwnedTelefunQueueJobs(
          env,
          agent.userId,
          [id],
          [id],
          service.fetchPendingJobs,
          limit,
        ),
    },
    { batchSize: 1, signal: controller.signal },
  );
  expect(result).toMatchObject({ processed: 1, rescheduled: 1, completed: 0 });
  expect(providerCalls.map((call) => call.kind)).toEqual(["hearing"]);
  expect((await readSession(id)).voice_assessment).toBeNull();
});

test("worker permanent failure leaves the retry queue without a paid call", async () => {
  recording = agentSpeechWebm(3);
  const id = await createSession();
  const service =
    await import("../../api/src/services/telefun-scoring-service");
  const worker = await import("../../api/src/workers/telefun-scoring-worker");
  const ownedQueue = (expected: string[]) => (limit: number) =>
    fetchOwnedTelefunQueueJobs(
      env,
      agent.userId,
      [id],
      expected,
      service.fetchPendingJobs,
      limit,
    );
  const first = await worker.processNextBatch(
    { ...service, fetchPendingJobs: ownedQueue([id]) },
    { batchSize: 1 },
  );
  expect(first).toMatchObject({ processed: 1, failed: 1, rescheduled: 0 });
  const stored = await readSession(id);
  expect(stored.scoring_status).toBe("failed");
  expect(stored.scoring_last_error).toBe(
    "Rekaman bicara agen terlalu pendek untuk dinilai (minimal 5 detik).",
  );
  // Attempt budget is not exhausted (1 of 3), so only the permanent marker
  // keeps the row out of the queue.
  const second = await worker.processNextBatch(
    { ...service, fetchPendingJobs: ownedQueue([]) },
    { batchSize: 1 },
  );
  expect(second).toMatchObject({ processed: 0, completed: 0 });
  expect(providerCalls).toEqual([]);
});

test("one scoring unit keeps its resolved model after policy changes while hearing", async () => {
  // Only one production model currently supports audio. Temporarily add audio
  // capability to the second model in this local provider fixture so a policy
  // change is genuinely eligible; restore the registry after this test.
  const { AI_MODELS } = await import("@trainers/types");
  const alternate = AI_MODELS.find(
    (model) => model.id === "gemini-3.5-flash-lite",
  )!;
  const originalAudioCapability = alternate.capabilities!.supportsAudioInput;
  alternate.capabilities!.supportsAudioInput = true;
  changePolicyAfterHearing = true;
  requestedModelUrls.length = 0;
  try {
    const id = await createSession();
    expect((await score(id)).status).toBe(200);
    await expect.poll(() => coachingWrites).toBe(1);
    expect(requestedModelUrls).toHaveLength(3);
    expect(
      requestedModelUrls.every((url) => url.includes("gemini-3.8-flash")),
    ).toBe(true);
  } finally {
    changePolicyAfterHearing = false;
    alternate.capabilities!.supportsAudioInput = originalAudioCapability;
    runSql(env, "DELETE FROM ai_model_policy WHERE task='telefun_assessment';");
    (
      await import("../../api/src/lib/ai-model-policy")
    ).invalidateAiModelPolicyCache();
  }
});
