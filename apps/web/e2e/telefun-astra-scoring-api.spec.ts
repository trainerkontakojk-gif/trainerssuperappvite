import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { eligibleModelsForTask } from "@trainers/types";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";
import {
  TELEFUN_HEARING as HEARING,
  TELEFUN_REPORT as REPORT,
  agentWebm as webm,
  geminiAudio,
  geminiCallKind,
  geminiPrompt,
  geminiReply,
  type GeminiPayload,
} from "./helpers/telefunScoringFixtures";

/**
 * Penilaian Telefun: rekaman didengar satu kali tanpa jeda sunyi, lalu satu
 * panggilan teks menulis penjelasannya. OpenAI memakai Astra lalu Terra, Gemini
 * memakai model yang dipilih untuk keduanya. Route, analisis, dan ffmpeg asli;
 * database, storage, dan penyedia AI ditiru di dalam worker ini.
 */
test.describe.configure({ mode: "serial" });

const ASTRA = "gpt-6.3-astra";
const TERRA = "gpt-6.1-terra";
const actorId = "10000000-0000-4000-8000-000000000078";
const sessionId = "20000000-0000-4000-8000-000000000078";
const AGENT_TEXT =
  "Baik Bu, saya periksa dulu tagihannya ya, mohon ditunggu sebentar. Data pelunasan Ibu sudah kami terima dan akan kami teruskan hari ini juga ke bagian terkait.";
const messages = [
  { speaker: "consumer", text: "Tagihan saya belum berubah.", startMs: 0 },
  { speaker: "agent", text: AGENT_TEXT, startMs: 1000 },
];
/** 26 kata dalam 12 detik bicara. */
const EXPECTED_WPM = 130;

const ANNOTATIONS = {
  annotations: [
    {
      timestamp_ms: 1200,
      category: "strength",
      moment: "technique_usage",
      text: "Meminta izin memeriksa.",
    },
  ],
  recommendations: [{ text: "Tambahkan kalimat empati.", priority: 4 }],
};
const COACHING = {
  recommendations: [{ text: "Latih variasi nada setiap hari.", priority: 5 }],
};

interface OpenAiBody {
  max_output_tokens?: number;
  model: string;
  instructions?: string;
  reasoning?: { effort: string };
  input: Array<{
    role: string;
    content:
      string | Array<{ type: string; text?: string; audio_url?: string }>;
  }>;
  text?: {
    format: {
      strict?: boolean;
      schema?: { properties: Record<string, unknown> };
    };
  };
}

let app: Hono;
let database: Server;
let guardedFetch: typeof fetch;
let invalidatePolicy: () => void;
let row: Record<string, unknown>;
let policyRows: Array<{ task: string; model_id: string }>;
let openAiCalls: OpenAiBody[];
let geminiCalls: Array<{ model: string; payload: GeminiPayload }>;
let failure: "incomplete" | "busy" | "unpriced" | undefined;
let failReport: boolean;
let storedRecommendations: unknown[] | undefined;
let summaryRow: Record<string, unknown> | undefined;
let storedAnnotations: unknown[] | undefined;
let usage: Record<string, unknown>[];
let recording: Buffer;
let speech: Buffer;

function audioOf(call: OpenAiBody): Buffer | null {
  for (const item of call.input) {
    if (typeof item.content === "string") continue;
    const url = item.content.find((p) => p.type === "input_audio")?.audio_url;
    if (url) {
      expect(url).toMatch(/^data:audio\/mpeg;base64,/);
      return Buffer.from(url.split(",")[1]!, "base64");
    }
  }
  return null;
}

function promptOf(call: OpenAiBody): string {
  return call.input
    .map((item) =>
      typeof item.content === "string"
        ? item.content
        : item.content.map((part) => part.text ?? "").join(" "),
    )
    .join("\n");
}

function mp3Seconds(audio: Buffer): number {
  const pcm = execFileSync(
    "ffmpeg",
    [
      ...["-loglevel", "error", "-i", "pipe:0"],
      ...["-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"],
    ],
    { input: audio, maxBuffer: 64 * 1024 * 1024 },
  );
  return pcm.length / 2 / 8000;
}

const hearingFor = (fields: Record<string, unknown>) => ({
  ...HEARING,
  ...("transcript" in fields ? { transcript: AGENT_TEXT } : {}),
});

function reset(overrides: Record<string, unknown> = {}) {
  policyRows = [
    { task: "telefun_assessment", model_id: ASTRA },
    { task: "telefun_coaching", model_id: TERRA },
  ];
  invalidatePolicy();
  openAiCalls = [];
  geminiCalls = [];
  failure = undefined;
  failReport = false;
  storedRecommendations = undefined;
  storedAnnotations = undefined;
  summaryRow = undefined;
  usage = [];
  recording = speech;
  row = {
    id: sessionId,
    user_id: actorId,
    status: "completed",
    scoring_status: "pending",
    scenario_title: "Tagihan uji",
    telefun_transport: "gemini-live",
    telefun_model_id: "openai-gpt-live-1.2",
    recording_status: "ready",
    recording_error: null,
    recording_path: `${actorId}/${sessionId}/full_call.webm`,
    agent_recording_path: `${actorId}/${sessionId}/agent_only.webm`,
    session_metrics: null,
    voice_assessment: null,
    messages,
    ...overrides,
  };
}

const post = (path: string) =>
  app.request(`http://localhost${path}/${sessionId}`, { method: "POST" });

test.beforeAll(async () => {
  // 30 detik: tiga kali 4 detik bersuara lalu 6 detik nyaris sunyi.
  speech = webm("if(lt(mod(t,10),4),0.5,0.0005)", 30);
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
    const single = req.headers.accept?.includes("vnd.pgrst.object");
    if (url.pathname.startsWith("/storage/v1/object/")) {
      res.writeHead(200, { "content-type": "audio/webm" });
      return res.end(recording);
    }
    switch (url.pathname) {
      case "/rest/v1/telefun_history":
        if (
          row.beforeTinyMigration &&
          url.searchParams.get("select")?.includes("tinyasr_enabled")
        ) {
          res.writeHead(400, { "content-type": "application/json" });
          return res.end(
            JSON.stringify({
              code: "42703",
              message: "missing tinyasr_enabled",
            }),
          );
        }
        return reply(single ? row : [row]);
      case "/rest/v1/rpc/claim_telefun_scoring":
        row.scoring_status = "processing";
        row.scoring_claim_token_hash = payload.p_claim_token_hash;
        return reply(true);
      case "/rest/v1/rpc/complete_telefun_scoring":
        if (row.lost) {
          row.scoring_status = "completed";
          return reply(false);
        }
        row.voice_assessment = payload.p_voice_assessment;
        row.scoring_status = "completed";
        return reply(true);
      case "/rest/v1/rpc/upsert_telefun_coaching_summary":
        summaryRow = {
          recommendations: payload.p_recommendations,
          ai_annotation_count: payload.p_ai_annotation_count,
          ai_annotation_checksum: payload.p_ai_annotation_checksum,
        };
        storedRecommendations = payload.p_recommendations;
        return reply(true);
      case "/rest/v1/telefun_coaching_summary":
        return reply(summaryRow ? [summaryRow] : []);
      case "/rest/v1/telefun_replay_annotations":
        if (req.method === "GET") return reply(storedAnnotations ?? []);
        if (req.method === "POST") storedAnnotations = payload;
        return reply(req.method === "POST" ? payload : []);
      case "/rest/v1/ai_model_policy":
        return reply(
          policyRows.map((policy) => ({
            ...policy,
            updated_by: null,
            updated_at: "2026-12-24T00:00:00Z",
          })),
        );
      case "/rest/v1/ai_pricing_settings":
        return reply(
          failure === "unpriced"
            ? []
            : [
                {
                  input_price_usd_per_million: 8,
                  output_price_usd_per_million: 40,
                },
              ],
        );
      case "/rest/v1/ai_usage_logs":
        usage.push(payload);
        return reply(null);
      default:
        // Kebijakan berpikir, harga, dan RPC status gagal: tabel kosong.
        return reply(url.pathname.includes("/rpc/") ? true : []);
    }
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
    GEMINI_PROXY_URL: "",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { hostname, pathname } = new URL(request.url);
    if (hostname === "generativelanguage.googleapis.com") {
      const payload = (await request.json()) as GeminiPayload;
      geminiCalls.push({
        model: pathname.split("/models/")[1]!.split(":")[0]!,
        payload,
      });
      const kind = geminiCallKind(payload);
      if (kind === "report" && failReport)
        return Response.json({ error: { message: "bad" } }, { status: 400 });
      return geminiReply(
        kind === "hearing"
          ? hearingFor(payload.generationConfig.responseSchema!.properties)
          : kind === "report"
            ? REPORT
            : COACHING,
      );
    }
    if (hostname !== "api.openai.com") return guardedFetch(request);
    const body = (await request.json()) as OpenAiBody;
    openAiCalls.push(body);
    if (failure === "busy") return new Response("{}", { status: 503 });
    if (failure === "incomplete")
      return Response.json({
        status: "incomplete",
        usage: { input_tokens: 900, output_tokens: 300, total_tokens: 1200 },
      });
    const fields = body.text?.format.schema?.properties ?? {};
    if ("highlights" in fields && failReport)
      return Response.json({ error: { message: "bad" } }, { status: 400 });
    const result =
      "fillers" in fields
        ? hearingFor(fields)
        : "highlights" in fields
          ? { ...REPORT, ...("recommendations" in fields ? COACHING : {}) }
          : "annotations" in fields
            ? ANNOTATIONS
            : COACHING;
    return Response.json({
      status: "completed",
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(result) }] },
      ],
      usage: { input_tokens: 900, output_tokens: 300, total_tokens: 1200 },
    });
  };
  ({ invalidateAiModelPolicyCache: invalidatePolicy } =
    await import("../../api/src/lib/ai-model-policy"));
  const { scoreRecording } =
    await import("../../api/src/routes/telefun/recording-scoring");
  const { telefunAnnotations } =
    await import("../../api/src/routes/telefun/annotations");
  app = new Hono();
  app.use("*", async (c, next) => {
    c.set("user" as never, { id: actorId } as never);
    c.set("profile" as never, { id: actorId, role: "admin" } as never);
    await next();
  });
  app.post("/score/:id", scoreRecording as never);
  app.route("/", telefunAnnotations as never);
});

test.afterAll(async () => {
  if (guardedFetch) globalThis.fetch = guardedFetch;
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

test("Astra bisa dipilih untuk penilaian Telefun, bukan untuk KETIK dan PDKT", () => {
  const ids = (task: Parameters<typeof eligibleModelsForTask>[0]) =>
    eligibleModelsForTask(task).map((model) => model.id);
  expect(ids("telefun_assessment")).toContain(ASTRA);
  expect(ids("telefun_assessment")).not.toContain(TERRA);
  expect(ids("telefun_coaching")).toEqual(
    expect.arrayContaining([TERRA, "openai-gpt-6-luna"]),
  );
  expect(ids("ketik_review")).not.toContain(ASTRA);
  expect(ids("pdkt_evaluation")).not.toContain(ASTRA);
});

test("Astra mendengar satu kali tanpa jeda sunyi dan Terra menulis penjelasannya", async () => {
  reset();
  const response = await post("/score");
  expect(response.status, await response.clone().text()).toBe(200);
  await expect
    .poll(() => storedRecommendations)
    .toEqual(COACHING.recommendations);

  expect(geminiCalls).toEqual([]);
  expect(openAiCalls.map((call) => call.model)).toEqual([ASTRA, TERRA]);
  const [hearing, report] = openAiCalls as [OpenAiBody, OpenAiBody];

  // 18 dari 30 detik rekaman adalah jeda; sisanya tidak dikirim.
  const seconds = mp3Seconds(audioOf(hearing)!);
  expect(seconds).toBeGreaterThan(11.5);
  expect(seconds).toBeLessThan(15);
  expect(hearing.reasoning).toEqual({ effort: "low" });
  expect(hearing.text?.format.strict).toBe(true);
  // Transkrip panggilan sudah ada, jadi Astra tidak dibayar menulis ulang.
  expect(hearing.text?.format.schema?.properties).not.toHaveProperty(
    "transcript",
  );
  expect(audioOf(report)).toBeNull();
  expect(promptOf(report)).toContain("Nada datar saat menyebut tagihan.");
  expect(promptOf(report).split(AGENT_TEXT)).toHaveLength(2);

  const assessment = row.voice_assessment as Record<string, any>;
  expect(assessment.intonation).toEqual({ score: 6, ...REPORT.intonation });
  expect(assessment.articulation.score).toBe(8);
  expect(assessment.emotionalTone).toMatchObject({
    score: 7,
    dominant: "tenang",
  });
  // Angka terukur menang atas skor Terra yang di luar rubrik.
  expect(
    Math.abs(assessment.speakingRate.wordsPerMinute - EXPECTED_WPM),
  ).toBeLessThanOrEqual(3);
  expect(assessment.speakingRate.score).toBeGreaterThanOrEqual(7);
  expect(assessment.fillerWords).toMatchObject({
    count: 3,
    examples: ["eh", "anu"],
    score: 6,
  });
  expect(assessment.transcript).toBe(AGENT_TEXT);
  expect(assessment.highlights).toEqual(REPORT.highlights);
  expect(assessment.contentReview.caseCore).toBe(REPORT.caseCore);
  expect(assessment.reviewTranscript).toBeNull();

  const { getUsageActionDefinition } =
    await import("../../api/src/lib/ai-usage-categories");
  const scoring = usage.filter((log) => log.action !== "coaching_summary");
  expect(scoring.map((log) => log.model_id)).toEqual([ASTRA, TERRA]);
  for (const log of scoring)
    expect(getUsageActionDefinition(log.action as string).itemKey).toBe(
      "telefun_assessment",
    );
});

test("tanpa transkrip panggilan, Astra ikut menulis transkrip", async () => {
  reset({ messages: [] });
  const response = await post("/score");
  expect(response.status, await response.clone().text()).toBe(200);
  expect(openAiCalls[0]!.text?.format.schema?.properties).toHaveProperty(
    "transcript",
  );
  const assessment = row.voice_assessment as Record<string, any>;
  expect(assessment.transcript).toBe(AGENT_TEXT);
  expect(assessment.contentReview).toBeNull();
  await expect.poll(() => storedRecommendations).toBeDefined();
});

test("bicara kurang dari 5 detik ditolak sebelum ada biaya AI", async () => {
  for (const volume of ["if(lt(t,3),0.5,0.0005)", "0"]) {
    reset();
    recording = webm(volume, 20);
    const response = await post("/score");
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("AGENT_SPEECH_TOO_SHORT");
    expect(openAiCalls).toEqual([]);
  }
});

test("mikrofon pelan dan ruangan berisik tetap diukur wajar", async () => {
  for (const volume of [
    "if(lt(mod(t,10),4),0.02,0.0001)",
    "if(lt(mod(t,10),4),0.5,0.03)",
  ]) {
    reset();
    recording = webm(volume, 30);
    const response = await post("/score");
    expect(response.status, await response.clone().text()).toBe(200);
    const { speakingRate } = row.voice_assessment as Record<string, any>;
    expect(
      Math.abs(speakingRate.wordsPerMinute - EXPECTED_WPM),
    ).toBeLessThanOrEqual(3);
    await expect.poll(() => storedRecommendations).toBeDefined();
  }
});

test("kegagalan OpenAI tidak pindah diam-diam ke Gemini dan tidak menyimpan hasil", async () => {
  reset();
  failReport = true;
  const response = await post("/score");
  expect(response.status).toBe(500);
  expect(openAiCalls.map((call) => call.model)).toEqual([ASTRA, TERRA]);
  expect(geminiCalls).toEqual([]);
  expect(row.voice_assessment).toBeNull();

  reset();
  recording = Buffer.from("bukan rekaman");
  expect((await post("/score")).status).toBe(500);
  expect(openAiCalls).toEqual([]);
  expect(geminiCalls).toEqual([]);
});

test("anotasi memakai rekaman utuh supaya waktu kejadiannya cocok", async () => {
  reset();
  const response = await post("/annotations/generate");
  expect(response.status, await response.clone().text()).toBe(200);
  expect(geminiCalls).toEqual([]);
  expect(openAiCalls).toHaveLength(1);
  expect(openAiCalls[0]!.model).toBe(ASTRA);
  expect(openAiCalls[0]!.reasoning).toEqual({ effort: "low" });
  expect(mp3Seconds(audioOf(openAiCalls[0]!)!)).toBeGreaterThan(29);
  expect(storedAnnotations).toMatchObject([{ timestamp_ms: 1200 }]);
});

const FLASH = "gemini-3.8-flash";
const NEON = "gemini-4-neon";
const geminiPolicy = (model_id: string) => [
  { task: "telefun_assessment", model_id },
  { task: "telefun_coaching", model_id: TERRA },
];

for (const model of [FLASH, NEON])
  test(`${model} mendengar satu kali tanpa jeda sunyi lalu menulis penjelasannya`, async () => {
    reset();
    policyRows = geminiPolicy(model);
    const response = await post("/score");
    expect(response.status, await response.clone().text()).toBe(200);
    await expect.poll(() => storedRecommendations).toBeDefined();

    expect(geminiCalls.map((call) => call.model)).toEqual([model, model]);
    const [hearing, report] = geminiCalls.map((call) => call.payload) as [
      GeminiPayload,
      GeminiPayload,
    ];
    const audio = geminiAudio(hearing)!;
    expect(audio.mimeType).toBe("audio/mpeg");
    const seconds = mp3Seconds(Buffer.from(audio.data, "base64"));
    expect(seconds).toBeGreaterThan(11.5);
    expect(seconds).toBeLessThan(15);
    // Transkrip panggilan sudah ada, jadi tidak dibayar untuk ditulis ulang.
    expect(
      hearing.generationConfig.responseSchema!.properties,
    ).not.toHaveProperty("transcript");
    expect(geminiAudio(report)).toBeUndefined();
    expect(geminiPrompt(report)).toContain("Nada datar saat menyebut tagihan.");
    expect(geminiPrompt(report)).toContain(AGENT_TEXT);
    for (const payload of [hearing, report])
      expect(payload.generationConfig.thinkingConfig).toEqual({
        thinkingLevel: "LOW",
      });

    const assessment = row.voice_assessment as Record<string, any>;
    expect(assessment.intonation).toEqual({ score: 6, ...REPORT.intonation });
    expect(
      Math.abs(assessment.speakingRate.wordsPerMinute - EXPECTED_WPM),
    ).toBeLessThanOrEqual(3);
    expect(assessment.fillerWords).toMatchObject({ count: 3, score: 6 });
    expect(assessment.transcript).toBe(AGENT_TEXT);
    expect(assessment.contentReview.caseCore).toBe(REPORT.caseCore);
    expect(assessment.reviewTranscript).toBeNull();
    expect(
      usage
        .filter((log) => log.action !== "coaching_summary")
        .map((log) => [log.action, log.model_id]),
    ).toEqual([
      ["voice_assessment", model],
      ["voice_assessment_report", model],
    ]);
  });

test("Gemini menulis transkrip hanya bila transkrip panggilan kosong", async () => {
  reset({ messages: [] });
  policyRows = geminiPolicy(FLASH);
  const response = await post("/score");
  expect(response.status, await response.clone().text()).toBe(200);
  await expect.poll(() => storedRecommendations).toBeDefined();
  expect(
    geminiCalls[0]!.payload.generationConfig.responseSchema!.properties,
  ).toHaveProperty("transcript");
  expect((row.voice_assessment as Record<string, any>).transcript).toBe(
    AGENT_TEXT,
  );
});

test("Gemini: bicara terlalu pendek tanpa biaya, kegagalan tidak pindah ke OpenAI", async () => {
  reset();
  policyRows = geminiPolicy(FLASH);
  recording = webm("if(lt(t,3),0.5,0.0005)", 20);
  expect((await post("/score")).status).toBe(422);
  expect(geminiCalls).toEqual([]);

  reset();
  policyRows = geminiPolicy(FLASH);
  failReport = true;
  expect((await post("/score")).status).toBe(500);
  expect(openAiCalls).toEqual([]);
  expect(row.voice_assessment).toBeNull();
});

test("bawaan OpenAI memulihkan transkrip parsial, dua permintaan dibatasi", async () => {
  reset({
    messages: [messages[0], { ...messages[1], text: "Baik Bu saya periksa" }],
  });
  policyRows = [];
  expect((await post("/score")).status).toBe(200);
  await expect
    .poll(() => storedRecommendations)
    .toEqual(COACHING.recommendations);
  expect(openAiCalls.map((c) => c.model)).toEqual([ASTRA, TERRA]);
  expect(openAiCalls[0]!.text?.format.schema?.properties).toHaveProperty(
    "transcript",
  );
  expect(row.voice_assessment).toMatchObject({ transcript: AGENT_TEXT });
  for (const call of openAiCalls)
    expect(call.max_output_tokens).toBeGreaterThan(0);
});
test("respons tidak lengkap tetap tercatat sesuai penggunaan", async () => {
  reset();
  failure = "incomplete";
  expect((await post("/score")).status).toBe(500);
  expect(usage[0]).toMatchObject({
    status: "failed",
    input_tokens: 900,
    output_tokens: 300,
    total_tokens: 1200,
    estimated_cost_usd: 0.0192,
  });
  expect(row.voice_assessment).toBeNull();
});
test("tanpa harga tidak ada panggilan, gangguan hanya diulang sekali", async () => {
  reset();
  failure = "unpriced";
  const response = await post("/score");
  expect(response.status).toBe(503);
  expect((await response.json()).error.code).toBe("MODEL_NO_PRICING");
  expect(openAiCalls).toHaveLength(0);
  reset();
  failure = "busy";
  expect((await post("/score")).ok).toBe(false);
  expect(openAiCalls).toHaveLength(2);
});

test("anotasi tersimpan utuh tidak mengirim ulang audio, checksum berubah dibuat ulang", async () => {
  reset();
  expect((await post("/annotations/generate")).ok).toBe(true);
  const again = await post("/annotations/generate");
  expect((await again.json()).data.annotations).toEqual(storedAnnotations);
  expect(openAiCalls).toHaveLength(1);
  summaryRow!.ai_annotation_checksum = "invalid";
  expect((await post("/annotations/generate")).ok).toBe(true);
  expect(openAiCalls).toHaveLength(2);
});

test("worker menyimpan coaching gabungan hanya jika klaimnya menang", async () => {
  const { processScoringJob } =
    await import("../../api/src/services/telefun-scoring-service");
  const claimTokenHash = "a".repeat(64);
  for (const lost of [false, true]) {
    reset({
      scoring_status: "processing",
      scoring_claim_token_hash: claimTokenHash,
      lost,
    });
    const result = await processScoringJob({
      sessionId,
      userId: actorId,
      claimTokenHash,
    });
    expect(result.status).toBe("completed");
    expect(storedRecommendations).toEqual(
      lost ? undefined : COACHING.recommendations,
    );
    expect(openAiCalls.map((call) => call.model)).toEqual([ASTRA, TERRA]);
  }
});

test("sebelum migrasi TinyASR penilaian tetap tersedia", async () => {
  reset({ beforeTinyMigration: true });
  expect((await post("/score")).status).toBe(200);
  expect(openAiCalls.map((call) => call.model)).toEqual([ASTRA, TERRA]);
});

test("TinyASR gagal tanpa mengubah hasil penilaian", async () => {
  reset({ tinyasr_enabled: true });
  const previous = process.env.TELEFUN_TINYASR_BIN;
  const warn = console.warn;
  let failed = false;
  try {
    process.env.TELEFUN_TINYASR_BIN = "/nonexistent/telefun-tinyasr";
    console.warn = (...args) => {
      if (args[0] === "[telefun-tinyasr] unavailable") failed = true;
      else warn(...args);
    };
    expect((await post("/score")).status).toBe(200);
    await expect.poll(() => failed).toBe(true);
    expect(openAiCalls.map((call) => call.model)).toEqual([ASTRA, TERRA]);
  } finally {
    console.warn = warn;
    if (previous === undefined) delete process.env.TELEFUN_TINYASR_BIN;
    else process.env.TELEFUN_TINYASR_BIN = previous;
  }
});

test("TinyASR membandingkan audio agen tanpa menulis ulang transkrip", async () => {
  reset({ tinyasr_enabled: true });
  const previous = process.env.TELEFUN_TINYASR_BIN;
  const bin = test.info().outputPath("decoder");
  writeFileSync(
    bin,
    `#!/bin/sh
test "$(wc -c)" -gt 0 || exit 1
echo '[{"text":"OJK157"},{"text":"jangan"},{"text":"anu"}]'
`,
    { mode: 0o700 },
  );
  const log = console.info;
  const comparisons: unknown[] = [];
  try {
    process.env.TELEFUN_TINYASR_BIN = bin;
    console.info = (...args) => {
      if (args[0] === "[telefun-tinyasr] comparison") comparisons.push(args[1]);
      else log(...args);
    };
    expect((await post("/score")).status).toBe(200);
    await expect
      .poll(() => comparisons)
      .toEqual([
        expect.objectContaining({
          tinyasr: { words: 4, ojk: 1, negations: 1, fillers: 1 },
        }),
      ]);
    expect(JSON.stringify(row.voice_assessment)).not.toContain("OJK157");
  } finally {
    console.info = log;
    if (previous === undefined) delete process.env.TELEFUN_TINYASR_BIN;
    else process.env.TELEFUN_TINYASR_BIN = previous;
  }
});
