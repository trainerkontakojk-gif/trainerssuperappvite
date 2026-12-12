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

/**
 * Telefun — `POST /telefun/score/:id` pada backend lokal sungguhan.
 *
 * JWT, Hono, PostgREST/RPC dan logging sungguhan; audio/provider adalah fixture
 * fail-closed. Transkripsi harus mendahului assessment; coaching tetap terpisah.
 */

const env = readLoopbackEnv();
const ns = `telefun-score-${randomUUID().slice(0, 8)}`;
let agent: Awaited<ReturnType<typeof createUserWithJwt>>;
let adminUser: Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let guardedFetch: typeof fetch;
const providerCalls: { kind: string; prompt: string; payload: any }[] = [];
const sessionIds: string[] = [];
const claimTimeouts: number[] = [];
let segments: { startSec: number; endSec: number; text: string }[];
let transcriptionText: string | undefined;
let releaseCoaching: (() => void) | undefined;
let holdCoaching = false;
let coachingWrites = 0;
let providerScores = { rate: 9.9, fillers: 9.9 };
let assessmentExtra: Record<string, unknown> = {};
let changePolicyAfterTranscription = false;
const requestedModelUrls: string[] = [];
let abortAfterTranscription: AbortController | undefined;
const TRANSCRIPT_SEGMENTS = [
  {
    startSec: 1,
    endSec: 6,
    text: "Eh, selamat siang, saya hm dari OJK, anu saya cek gitu.",
  },
  {
    startSec: 20,
    endSec: 25,
    text: "Apa ya, eee, begitu hmm, emmm, eeeh, eh. [tidak jelas]",
  },
];

function providerResponse(text: string) {
  return Response.json({
    candidates: [
      { content: { role: "model", parts: [{ text }] }, finishReason: "STOP" },
    ],
    usageMetadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 5,
      totalTokenCount: 15,
    },
  });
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
    "telefun_transcription",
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
      const payload = await request.json();
      const parts = payload.contents[0].parts;
      const prompt = parts.find((p: { text?: string }) => p.text)?.text ?? "";
      const kind = prompt.includes("TUGAS: TRANSKRIPSI VERBATIM AGEN")
        ? "transcription"
        : parts.some((p: { inlineData?: unknown }) => p.inlineData)
          ? "assessment"
          : "coaching";
      providerCalls.push({ kind, prompt, payload });
      if (kind === "transcription") {
        if (changePolicyAfterTranscription) {
          runSql(
            env,
            "INSERT INTO ai_model_policy(task,model_id) VALUES ('telefun_assessment','gemini-3.5-flash-lite') ON CONFLICT(task) DO UPDATE SET model_id=EXCLUDED.model_id;",
          );
          (
            await import("../../api/src/lib/ai-model-policy")
          ).invalidateAiModelPolicyCache();
        }
        abortAfterTranscription?.abort();
        return providerResponse(
          transcriptionText ?? JSON.stringify({ segments }),
        );
      }
      if (kind === "coaching") {
        if (holdCoaching)
          await new Promise<void>((resolve) => {
            releaseCoaching = resolve;
          });
        return providerResponse(
          JSON.stringify({
            recommendations: [
              {
                text: "Jelaskan langkah pemeriksaan secara runtut.",
                priority: 3,
              },
            ],
          }),
        );
      }
      return providerResponse(
        JSON.stringify({
          ...CACHED_ASSESSMENT,
          overallScore: 9.9,
          speakingRate: {
            ...ASPECT,
            score: providerScores.rate,
            wordsPerMinute: 999,
          },
          fillerWords: {
            ...ASPECT,
            score: providerScores.fillers,
            count: 99,
            examples: ["salah"],
          },
          transcript: "Transkrip model penilaian yang salah.",
          ...assessmentExtra,
        }),
      );
    }
    if (
      url.origin === new URL(env.apiUrl).origin &&
      url.pathname.startsWith("/storage/v1/object/") &&
      request.method === "GET"
    ) {
      return new Response(Buffer.from("synthetic-agent-audio"), {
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
  segments = structuredClone(TRANSCRIPT_SEGMENTS);
  transcriptionText = undefined;
  holdCoaching = false;
  coachingWrites = 0;
  providerScores = { rate: 9.9, fillers: 9.9 };
  assessmentExtra = {};
  abortAfterTranscription = undefined;
  releaseCoaching = undefined;
  changePolicyAfterTranscription = false;
  await resetTelefunAssessmentModel();
  await clearThinkingPoliciesIfAvailable();
  const deleted = await createAdmin(env)
    .from("ai_usage_logs")
    .delete()
    .eq("user_id", agent.userId);
  expect(deleted.error).toBeNull();
});

test.afterEach(async () => {
  const expectedCoaching =
    providerCalls.filter((call) => call.kind === "assessment").length +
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

test("new scoring transcribes first and persists computed speech facts and clamped scores", async () => {
  const id = await createSession();
  const response = await score(id);
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3); // transcription, assessment, async coaching
  expect(providerCalls.map((c) => c.kind)).toEqual([
    "transcription",
    "assessment",
    "coaching",
  ]);
  // Two serial 180s provider budgets must fit inside the actual RPC claim lease.
  expect(claimTimeouts[0]).toBeGreaterThan(360);
  for (const call of providerCalls.slice(0, 2)) {
    expect(
      call.payload.contents[0].parts.some(
        (p: { inlineData?: unknown }) => p.inlineData,
      ),
    ).toBe(true);
    expect(call.payload.generationConfig).not.toHaveProperty("temperature");
  }
  expect(
    providerCalls[0]!.payload.generationConfig.thinkingConfig.thinkingLevel,
  ).toBe("LOW");
  const transcript = TRANSCRIPT_SEGMENTS.map((s) => s.text).join(" ");
  const assessmentCall = providerCalls[1]!;
  expect(assessmentCall.prompt).toContain(transcript);
  expect(assessmentCall.prompt).toContain('"wordsPerMinute":114');
  expect(assessmentCall.prompt).toContain('"fillerCount":10');
  expect(assessmentCall.prompt).toContain('"speakingSeconds":10');
  expect(assessmentCall.prompt).not.toContain(
    "TRANSKRIP VERBATIM LENGKAP 100%",
  );
  const stored = await readSession(id);
  expect(stored.scoring_status).toBe("completed");
  expect(stored.voice_assessment).toEqual(body.data.assessment);
  expect(stored.voice_assessment).toMatchObject({
    transcript,
    speakingRate: { wordsPerMinute: 114, score: 6 },
    fillerWords: {
      count: 10,
      score: 3,
      examples: [
        "Eh",
        "hm",
        "anu",
        "gitu",
        "Apa ya",
        "eee",
        "hmm",
        "emmm",
        "eeeh",
        "eh",
      ],
    },
    overallScore: 6.8,
  });
  const metrics = stored.voice_assessment.communicationProfile.metrics;
  expect(
    metrics.find((m: { key: string }) => m.key === "speakingRate"),
  ).toMatchObject({ rawValue: 114, score: 6 });
  expect(
    metrics.find((m: { key: string }) => m.key === "fillers"),
  ).toMatchObject({ rawValue: 10, score: 3 });
  const logs = await usageLogs();
  expect(
    logs
      .filter((l) => l.action !== "coaching_summary")
      .map((l) => l.action)
      .sort(),
  ).toEqual(["voice_assessment", "voice_transcription"]);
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
  expect(getUsageActionDefinition("voice_transcription")).toMatchObject({
    category: "review",
    itemKey: "telefun_assessment",
  });
});

test("configured thinking levels are sent per Telefun scope; model default is omitted", async () => {
  const transcriptionPolicy = await setThinkingPolicy(
    "telefun_transcription",
    "MEDIUM",
  );
  expect(transcriptionPolicy.status).toBe(200);
  const assessmentPolicy = await setThinkingPolicy("telefun_assessment", null);
  expect(assessmentPolicy.status).toBe(200);
  const coachingPolicy = await setThinkingPolicy("telefun_coaching", "HIGH");
  expect(coachingPolicy.status).toBe(200);

  const id = await createSession();
  const response = await score(id);
  expect(response.status).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(
    providerCalls[0]!.payload.generationConfig.thinkingConfig.thinkingLevel,
  ).toBe("MEDIUM");
  expect(providerCalls[1]!.payload.generationConfig).not.toHaveProperty(
    "thinkingConfig",
  );
  expect(
    providerCalls[2]!.payload.generationConfig.thinkingConfig.thinkingLevel,
  ).toBe("HIGH");
});

test("unsupported level is omitted for the effective Gemini model", async () => {
  const policy = await setThinkingPolicy("telefun_assessment", "MINIMAL");
  expect(policy.status).toBe(200);

  const id = await createSession();
  const response = await score(id);
  expect(response.status).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(requestedModelUrls[1]).toContain("gemini-3.8-flash");
  expect(providerCalls[1]!.payload.generationConfig).not.toHaveProperty(
    "thinkingConfig",
  );
});

test("Hydrogen sends its supported levels and omits MINIMAL", async () => {
  const modelPolicy = await setTelefunAssessmentModel("gemini-4-hydrogen");
  expect(modelPolicy.status).toBe(200);
  const transcriptionPolicy = await setThinkingPolicy(
    "telefun_transcription",
    "HIGH",
  );
  expect(transcriptionPolicy.status).toBe(200);
  // Gemini 4 models do not support MINIMAL.
  const assessmentPolicy = await setThinkingPolicy(
    "telefun_assessment",
    "MINIMAL",
  );
  expect(assessmentPolicy.status).toBe(200);

  try {
    const id = await createSession();
    expect((await score(id)).status).toBe(200);
    await expect.poll(() => providerCalls.length).toBe(3);
    expect(requestedModelUrls).toHaveLength(3);
    // Transcription and assessment follow telefun_assessment; coaching has
    // its own telefun_coaching policy (code default gemini-3.8-flash).
    expect(requestedModelUrls[0]).toContain("gemini-4-hydrogen");
    expect(requestedModelUrls[1]).toContain("gemini-4-hydrogen");
    expect(requestedModelUrls[2]).toContain("gemini-3.8-flash");
    expect(
      providerCalls[0]!.payload.generationConfig.thinkingConfig.thinkingLevel,
    ).toBe("HIGH");
    expect(providerCalls[1]!.payload.generationConfig).not.toHaveProperty(
      "thinkingConfig",
    );
    // telefun_coaching keeps its MEDIUM code default.
    expect(
      providerCalls[2]!.payload.generationConfig.thinkingConfig.thinkingLevel,
    ).toBe("MEDIUM");
  } finally {
    await resetTelefunAssessmentModel();
  }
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
    error: "Transkrip rekaman agen gagal dibuat.",
  },
  {
    name: "empty segments",
    text: JSON.stringify({ segments: [] }),
    error: "Transkrip rekaman agen gagal dibuat.",
  },
  {
    name: "reversed interval",
    text: JSON.stringify({
      segments: [{ startSec: 10, endSec: 2, text: "eh" }],
    }),
    error: "Transkrip rekaman agen gagal dibuat.",
  },
  {
    name: "overlapping intervals",
    text: JSON.stringify({
      segments: [
        { startSec: 0, endSec: 10, text: "halo" },
        { startSec: 9, endSec: 12, text: "eh" },
      ],
    }),
    error: "Transkrip rekaman agen gagal dibuat.",
  },
  {
    name: "short speech",
    text: JSON.stringify({
      segments: [{ startSec: 0, endSec: 4, text: "eh halo" }],
    }),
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
  text: string;
  error: string;
  permanent?: boolean;
  response?: { status: number; code: string; message: string };
}[]) {
  test(`transcription failure: ${invalid.name} stops assessment and ${invalid.permanent ? "leaves" : "retains"} the retry queue`, async () => {
    transcriptionText = invalid.text;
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
    expect(providerCalls.map((c) => c.kind)).toEqual(["transcription"]);
    const stored = await readSession(id);
    expect(stored.voice_assessment).toBeNull();
    expect(stored.score).toBeNull();
    expect(stored.scoring_status).toBe("failed");
    expect(stored.scoring_last_error).toBe(invalid.error);
    // Manual failures have a null retry date: production treats null as due.
    // Prove actual queue eligibility rather than requiring worker-only backoff.
    // A permanent failure must leave the queue: retrying it repeats a paid
    // transcription that cannot succeed.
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
      transcriptionText = "{rusak";
      const retried = await score(id);
      expect(retried.status).toBe(500);
      expect(providerCalls.map((call) => call.kind)).toEqual([
        "transcription",
        "transcription",
      ]);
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
        "transcription",
        "transcription",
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
        "transcription",
        "transcription",
        "transcription",
      ]);
      // Explicit user retry remains available even when automatic retry stops.
      transcriptionText = undefined;
      const manualRetry = await score(id);
      expect(manualRetry.status).toBe(200);
      expect((await readSession(id)).scoring_status).toBe("completed");
    }
  });
}

test("rubric boundaries use counted words and fillers, including exactly six and hold normalization", async () => {
  for (const boundary of [
    { wpm: 119, fillers: 0, rateScore: 6, fillerScore: 9.9 },
    { wpm: 120, fillers: 1, rateScore: 8, fillerScore: 8 },
    { wpm: 129, fillers: 2, rateScore: 8, fillerScore: 8 },
    { wpm: 130, fillers: 3, rateScore: 9.9, fillerScore: 6 },
    { wpm: 150, fillers: 6, rateScore: 9.9, fillerScore: 6 },
    { wpm: 151, fillers: 7, rateScore: 8, fillerScore: 3 },
    { wpm: 165, fillers: 0, rateScore: 8, fillerScore: 9.9 },
    { wpm: 166, fillers: 0, rateScore: 6, fillerScore: 9.9 },
  ]) {
    // 60 seconds of agent speech; the 300-second call duration is irrelevant.
    segments = [
      {
        startSec: 0,
        endSec: 60,
        text: [
          ...Array<string>(boundary.fillers).fill("eh"),
          ...Array<string>(boundary.wpm - boundary.fillers).fill("layanan"),
        ].join(" "),
      },
    ];
    const id = await createSession({
      session_metrics: {
        hold: {
          intervals: [{ sequence: 1, startedAtMs: 1000, endedAtMs: 2000 }],
        },
      },
    });
    const response = await score(id);
    const body = await response.json();
    expect(response.status, JSON.stringify(boundary)).toBe(200);
    const assessment = body.data.assessment;
    expect(assessment.speakingRate).toMatchObject({
      wordsPerMinute: boundary.wpm,
      score: boundary.rateScore,
    });
    expect(assessment.fillerWords).toMatchObject({
      count: boundary.fillers,
      score: boundary.fillerScore,
      examples: boundary.fillers ? ["eh"] : [],
    });
    const expected =
      Math.round(
        ((boundary.rateScore + boundary.fillerScore + 8.3 * 3 + 10) / 6) * 10,
      ) / 10;
    expect(assessment.overallScore).toBe(expected);
    await expect
      .poll(async () => (await usageLogs()).length)
      .toBe(providerCalls.length);
  }
});

test("fresh rerun replaces old transcript and clamps low provider scores upward", async () => {
  providerScores = { rate: 0, fillers: 0 };
  segments = [
    {
      startSec: 0,
      endSec: 6,
      text: Array<string>(14).fill("layanan").join(" "),
    },
  ];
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
    transcript: segments[0]!.text,
    speakingRate: { wordsPerMinute: 140, score: 9 },
    fillerWords: { count: 0, examples: [], score: 9 },
    overallScore: 8.6,
  });
  expect((await readSession(id)).voice_assessment).toEqual(
    body.data.assessment,
  );
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(providerCalls.map((call) => call.kind)).toEqual([
    "transcription",
    "assessment",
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
  segments = [{ startSec: 0, endSec: 10, text: examples.join(", ") + ", eh." }];
  const response = await score(await createSession());
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.assessment.fillerWords).toMatchObject({
    count: 14,
    examples: examples.slice(0, 10),
    score: 3,
  });
});

/** Live mishears key terms; the agent recording hears them correctly. */
const MISHEARD_LIVE_MESSAGES = [
  {
    speaker: "consumer",
    text: "Halo, saya mau lapor pinjol yang menagih kasar.",
    startMs: 2000,
  },
  {
    speaker: "agent",
    text: "Selamat siang, dengan Kontak Gojek 157, ada yang bisa dibantu?",
    startMs: 5000,
  },
  {
    speaker: "consumer",
    text: "Iya, debt collectornya kasar sekali.",
    startMs: 12000,
  },
  {
    speaker: "agent",
    text: "Silakan lapor ke YSC melalui iasj ojk go id ya Pak.",
    startMs: 18000,
  },
];
const RECORDING_SEGMENTS = [
  {
    startSec: 0,
    endSec: 4,
    text: "Selamat siang, dengan Kontak OJK 157, ada yang bisa dibantu?",
  },
  {
    startSec: 12,
    endSec: 17,
    text: "Ee silakan lapor ke IASC melalui iasc.ojk.go.id ya Pak.",
  },
];

test("content review reads agent turns from the recording and stores the merged transcript", async () => {
  segments = structuredClone(RECORDING_SEGMENTS);
  assessmentExtra = {
    caseCore: "Konsumen melaporkan penagihan pinjol yang kasar.",
    consumerPoints: [],
    agentNotes: [
      {
        line: 4,
        quote: "lapor ke IASC melalui iasc.ojk.go.id",
        category: "accuracy",
        verdict: "good",
        note: "Kanal pengaduan disebut lengkap.",
        example: null,
        relatedLine: null,
        relatedQuote: null,
      },
    ],
  };
  const id = await createSession({ messages: MISHEARD_LIVE_MESSAGES });
  const response = await score(id);
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(
    200,
  );
  await expect.poll(() => providerCalls.length).toBe(3);
  const prompt = providerCalls[1]!.prompt;
  expect(prompt).toContain(
    "[1] Konsumen: Halo, saya mau lapor pinjol yang menagih kasar.",
  );
  expect(prompt).toContain(
    "[2] Agen: Selamat siang, dengan Kontak OJK 157, ada yang bisa dibantu?",
  );
  expect(prompt).toContain(
    "[3] Konsumen: Iya, debt collectornya kasar sekali.",
  );
  expect(prompt).toContain(
    "[4] Agen: Ee silakan lapor ke IASC melalui iasc.ojk.go.id ya Pak.",
  );
  expect(prompt).not.toContain("Gojek");
  expect(prompt).not.toContain("YSC");

  const stored = (await readSession(id)).voice_assessment;
  expect(stored.reviewTranscript).toEqual([
    MISHEARD_LIVE_MESSAGES[0],
    { ...MISHEARD_LIVE_MESSAGES[1], text: RECORDING_SEGMENTS[0]!.text },
    MISHEARD_LIVE_MESSAGES[2],
    { ...MISHEARD_LIVE_MESSAGES[3], text: RECORDING_SEGMENTS[1]!.text },
  ]);
  // Quotes are checked against the merged lines, so this one survives.
  expect(stored.contentReview.agentNotes).toEqual([
    expect.objectContaining({
      startMs: 18000,
      quote: "lapor ke IASC melalui iasc.ojk.go.id",
    }),
  ]);
  // The coaching prompt gets assessment facts, not a second transcript copy.
  expect(providerCalls[2]!.prompt).not.toContain("reviewTranscript");
});

test("a recording that does not match Live keeps the Live transcript for review", async () => {
  const messages = [
    {
      speaker: "consumer",
      text: "Saya mau tanya soal asuransi.",
      startMs: 1000,
    },
    {
      speaker: "agent",
      text: "Terima kasih sudah menunggu, data Bapak sudah dicatat.",
      startMs: 4000,
    },
  ];
  const id = await createSession({ messages });
  const response = await score(id);
  expect(response.status).toBe(200);
  await expect.poll(() => providerCalls.length).toBe(3);
  expect(providerCalls[1]!.prompt).toContain(
    "[2] Agen: Terima kasih sudah menunggu, data Bapak sudah dicatat.",
  );
  expect((await readSession(id)).voice_assessment.reviewTranscript).toBeNull();
});

test("a standalone ee counts as a filler word", async () => {
  segments = [
    {
      startSec: 0,
      endSec: 10,
      text: "Ee, baik Pak, ee saya cek dulu ya, kemudian saya jelaskan.",
    },
  ];
  const response = await score(await createSession());
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.assessment.fillerWords).toMatchObject({
    count: 2,
    examples: ["Ee", "ee"],
  });
});

test("outside-range rate keeps severe scores but never falls between rubric bands", async () => {
  segments = [
    {
      startSec: 0,
      endSec: 60,
      text: Array<string>(90).fill("layanan").join(" "),
    },
  ];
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

test("worker abort during transcription does not admit assessment or persist guessed results", async () => {
  const id = await createSession();
  const controller = new AbortController();
  abortAfterTranscription = controller;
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
  expect(providerCalls.map((call) => call.kind)).toEqual(["transcription"]);
  expect((await readSession(id)).voice_assessment).toBeNull();
});

test("worker permanent failure leaves the retry queue after one paid transcription", async () => {
  transcriptionText = JSON.stringify({
    segments: [{ startSec: 0, endSec: 4, text: "eh halo" }],
  });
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
  expect(providerCalls.map((call) => call.kind)).toEqual(["transcription"]);
});

test("one scoring unit keeps its resolved model after policy changes during transcription", async () => {
  // Only one production model currently supports audio. Temporarily add audio
  // capability to the second model in this local provider fixture so a policy
  // change is genuinely eligible; restore the registry after this test.
  const { AI_MODELS } = await import("@trainers/types");
  const alternate = AI_MODELS.find(
    (model) => model.id === "gemini-3.5-flash-lite",
  )!;
  const originalAudioCapability = alternate.capabilities!.supportsAudioInput;
  alternate.capabilities!.supportsAudioInput = true;
  changePolicyAfterTranscription = true;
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
    changePolicyAfterTranscription = false;
    alternate.capabilities!.supportsAudioInput = originalAudioCapability;
    runSql(env, "DELETE FROM ai_model_policy WHERE task='telefun_assessment';");
    (
      await import("../../api/src/lib/ai-model-policy")
    ).invalidateAiModelPolicyCache();
  }
});
