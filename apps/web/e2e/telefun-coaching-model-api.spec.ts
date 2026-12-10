import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";
import { voiceAssessment } from "./helpers/telefunFixtures";

// Real score route, analysis, model policy and provider clients. Only the
// database/storage and provider HTTP transports are local fixtures.
const actorId = "10000000-0000-4000-8000-000000000077";
const sessionId = "20000000-0000-4000-8000-000000000077";
const messages = [
  { speaker: "consumer", text: "Tagihan saya belum berubah.", startMs: 0 },
  { speaker: "agent", text: "Baik, saya periksa dulu ya Bu.", startMs: 1000 },
];
const RECOMMENDATIONS = [
  {
    text: "Kurangi kata pengisi dengan jeda senyap satu detik agar penjelasan terdengar lebih yakin bagi konsumen.",
    priority: 5,
  },
  {
    text: "Turunkan kecepatan bicara ke 130 sampai 150 kata per menit supaya konsumen mudah mengikuti langkah pemeriksaan.",
    priority: 4,
  },
  {
    text: "Pertahankan nada empatik di awal panggilan karena konsumen merasa didengar sebelum masalahnya dibahas.",
    priority: 2,
  },
];

let app: Hono;
let database: Server;
let guardedFetch: typeof fetch;
let invalidatePolicy: () => void;
let generateCoachingSummary: typeof import("../../api/src/lib/telefun-analysis").generateCoachingSummary;
let row: Record<string, unknown>;
let policyRows: Array<{ task: string; model_id: string }>;
let coachingReply: string;
let storedRecommendations: unknown[] | undefined;
let geminiCalls: Array<{ model: string; kind: string; schema?: unknown }>;
let sumopodCalls: Array<{ model: string; body: Record<string, unknown> }>;
let usage: Record<string, unknown>[];
let unknownRequests: string[];

function reset(policy: Array<{ task: string; model_id: string }>) {
  policyRows = policy;
  invalidatePolicy();
  coachingReply = JSON.stringify({ recommendations: RECOMMENDATIONS });
  storedRecommendations = undefined;
  geminiCalls = [];
  sumopodCalls = [];
  usage = [];
  unknownRequests = [];
  row = {
    id: sessionId,
    user_id: actorId,
    status: "completed",
    scoring_status: "pending",
    scenario_title: "Tagihan uji",
    telefun_transport: "gemini-live",
    telefun_model_id: "gemini-3.8-live",
    recording_status: "ready",
    recording_error: null,
    recording_path: `${actorId}/${sessionId}/full_call.webm`,
    agent_recording_path: `${actorId}/${sessionId}/agent_only.webm`,
    session_metrics: null,
    voice_assessment: null,
    messages,
  };
}

async function score() {
  const response = await app.request(`http://localhost/score/${sessionId}`, {
    method: "POST",
  });
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  // Coaching runs after the response; the stored summary is its end state.
  await expect.poll(() => storedRecommendations).toBeDefined();
  expect(unknownRequests).toEqual([]);
}

test.beforeAll(async () => {
  database = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const payload = chunks.length
      ? JSON.parse(Buffer.concat(chunks).toString())
      : {};
    const reply = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.method === "GET" && url.pathname === "/rest/v1/telefun_history")
      return reply([row]);
    if (
      req.method === "GET" &&
      url.pathname.startsWith("/storage/v1/object/")
    ) {
      res.writeHead(200, { "content-type": "audio/webm" });
      res.end(Buffer.from("local-audio-fixture"));
      return;
    }
    if (url.pathname === "/rest/v1/rpc/claim_telefun_scoring") {
      row.scoring_status = "processing";
      row.scoring_claim_token_hash = payload.p_claim_token_hash;
      return reply(true);
    }
    if (url.pathname === "/rest/v1/rpc/complete_telefun_scoring") {
      row.voice_assessment = payload.p_voice_assessment;
      row.scoring_status = "completed";
      return reply(true);
    }
    if (url.pathname === "/rest/v1/rpc/upsert_telefun_coaching_summary") {
      storedRecommendations = payload.p_recommendations;
      return reply(true);
    }
    if (req.method === "GET" && url.pathname === "/rest/v1/ai_model_policy")
      return reply(
        policyRows.map((policy) => ({
          ...policy,
          updated_by: null,
          updated_at: "2026-12-10T00:00:00Z",
        })),
      );
    if (
      req.method === "GET" &&
      [
        "/rest/v1/ai_thinking_policy",
        "/rest/v1/ai_pricing_settings",
        "/rest/v1/ai_pricing_schedule",
        "/rest/v1/ai_billing_settings",
      ].includes(url.pathname)
    )
      return reply([]);
    if (req.method === "POST" && url.pathname === "/rest/v1/ai_usage_logs") {
      usage.push(payload);
      return reply(null);
    }
    unknownRequests.push(`${req.method} ${url.pathname}`);
    res.writeHead(500);
    res.end("Unmocked local boundary");
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("No local fixture port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    SUMOPOD_API_KEY: "e2e-only",
    GEMINI_PROXY_URL: "",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "ai.sumopod.com") {
      const body = await request.json();
      sumopodCalls.push({ model: body.model, body });
      return Response.json({
        id: "chatcmpl-e2e",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            finish_reason: "stop",
            message: { role: "assistant", content: coachingReply },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
      });
    }
    if (url.hostname !== "generativelanguage.googleapis.com")
      return guardedFetch(request);
    const payload = await request.json();
    const model = url.pathname.split("/models/")[1]?.split(":")[0] ?? "";
    const text =
      payload.contents[0].parts.find((p: { text?: string }) => p.text)?.text ??
      "";
    const hasAudio = payload.contents[0].parts.some(
      (p: { inlineData?: unknown }) => p.inlineData,
    );
    let result: unknown;
    if (text.includes("TUGAS: TRANSKRIPSI VERBATIM AGEN")) {
      geminiCalls.push({ model, kind: "transcription" });
      result = {
        segments: [{ startSec: 0, endSec: 10, text: messages[1]!.text }],
      };
    } else if (hasAudio) {
      geminiCalls.push({ model, kind: "assessment" });
      result = {
        ...voiceAssessment(),
        caseCore: "Tagihan belum berubah.",
        consumerPoints: [],
        agentNotes: [],
      };
    } else {
      geminiCalls.push({
        model,
        kind: "coaching",
        schema: payload.generationConfig?.responseSchema,
      });
      return Response.json({
        candidates: [
          {
            content: { role: "model", parts: [{ text: coachingReply }] },
            finishReason: "STOP",
          },
        ],
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 5,
          totalTokenCount: 15,
        },
      });
    }
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: JSON.stringify(result) }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 10,
        candidatesTokenCount: 5,
        totalTokenCount: 15,
      },
    });
  };
  ({ invalidateAiModelPolicyCache: invalidatePolicy } =
    await import("../../api/src/lib/ai-model-policy"));
  ({ generateCoachingSummary } =
    await import("../../api/src/lib/telefun-analysis"));
  const { scoreRecording } =
    await import("../../api/src/routes/telefun/recording-scoring");
  const mounted = new Hono();
  mounted.use("*", async (c, next) => {
    c.set("user" as never, { id: actorId } as never);
    await next();
  });
  mounted.post("/score/:id", scoreRecording as never);
  app = mounted;
});

test.afterAll(async () => {
  globalThis.fetch = guardedFetch;
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

test("coaching follows its own model policy while assessment stays on Gemini", async () => {
  reset([
    { task: "telefun_assessment", model_id: "gemini-3.8-flash" },
    { task: "telefun_coaching", model_id: "gpt-6-luna" },
  ]);
  await score();

  expect(geminiCalls.map((call) => call.kind)).toEqual([
    "transcription",
    "assessment",
  ]);
  expect(sumopodCalls).toHaveLength(1);
  expect(sumopodCalls[0]!.model).toBe("gpt-6-luna");
  expect(sumopodCalls[0]!.body.response_format).toEqual({
    type: "json_object",
  });
  expect(storedRecommendations).toEqual(RECOMMENDATIONS);
  const coachingLog = usage.find((log) => log.action === "coaching_summary");
  expect(coachingLog).toMatchObject({
    user_id: actorId,
    provider: "sumopod",
    model_id: "gpt-6-luna",
  });
});

test("without a coaching policy the summary uses the Gemini code default", async () => {
  // The assessment policy no longer decides the coaching model.
  reset([{ task: "telefun_assessment", model_id: "gemini-4-hydrogen" }]);
  await score();

  expect(sumopodCalls).toEqual([]);
  const coaching = geminiCalls.filter((call) => call.kind === "coaching");
  expect(coaching).toHaveLength(1);
  expect(coaching[0]!.model).toBe("gemini-3.8-flash");
  expect(JSON.stringify(coaching[0]!.schema)).toContain("recommendations");
  expect(storedRecommendations).toEqual(RECOMMENDATIONS);
});

test("a coaching reply that is not a recommendation list stores nothing", async () => {
  reset([{ task: "telefun_coaching", model_id: "gpt-6-luna" }]);
  for (const reply of [
    "[]",
    JSON.stringify({ recommendations: [] }),
    JSON.stringify({ recommendations: [{ text: "", priority: 3 }] }),
    JSON.stringify({ advice: "Bicara lebih pelan." }),
  ]) {
    coachingReply = reply;
    const result = await generateCoachingSummary(sessionId, actorId);
    expect(result.success, reply).toBe(false);
    expect(result.error).toBe("Gagal membuat ringkasan coaching.");
  }
  expect(sumopodCalls).toHaveLength(4);
  expect(storedRecommendations).toBeUndefined();
  expect(unknownRequests).toEqual([]);
});
