import { expect, test } from "@playwright/test";
import { createServer, type Server } from "node:http";
import {
  AI_MODELS,
  DEFAULT_KETIK_SETTINGS,
  KETIK_ERROR_MESSAGES,
  KETIK_PDKT_MODEL_IDS,
  coerceKetikPdktModelId,
  eligibleModelsForTask,
} from "@trainers/types";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * KETIK dan PDKT lewat OpenAI langsung: isi permintaan yang dikirim server
 * (cache, tingkat berpikir, skema, batas panjang) dan catatan biayanya.
 * Layanan API asli; database dan penyedia AI ditiru di dalam worker ini.
 */
test.describe.configure({ mode: "serial" });

const LUNA = "openai-gpt-6-luna";
const SUMOPOD_LUNA = "gpt-6-luna";
const TERRA = "gpt-6.1-terra";
const userId = "10000000-0000-4000-8000-000000000091";
const usageContext = { module: "ketik", action: "chat_response" } as const;

interface OpenAiBody {
  model: string;
  instructions?: string;
  input: Array<{
    role: string;
    content:
      | string
      | Array<{
          type: string;
          text: string;
          prompt_cache_breakpoint?: unknown;
        }>;
  }>;
  reasoning?: { effort: string };
  temperature?: number;
  prompt_cache_options?: { mode: string };
  text?: { format: { type: string; schema?: JsonSchema } };
}
interface JsonSchema {
  type: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
}

let database: Server;
let guardedFetch: typeof fetch;
let invalidatePolicies: () => void;
let consumer: typeof import("../../api/src/services/ketik/consumer-response");
let review: typeof import("../../api/src/services/ketik/review-processor");
let lifecycle: typeof import("../../api/src/services/ketik/review-lifecycle");
let evaluation: typeof import("../../api/src/services/pdkt/evaluation-service");

let policyRows: Array<{ task: string; model_id: string }> = [];
let thinkingRows: Array<{ scope: string; thinking_level: string | null }> = [];
let openAiCalls: OpenAiBody[] = [];
let geminiCalls: Array<{ model: string; system: string; prompt: string }> = [];
let sumopodSystems: string[] = [];
let usage: Record<string, unknown>[] = [];
let settled: Record<string, unknown>[] = [];
let reply = "";
let failOpenAi = false;

function reset(
  policy: typeof policyRows = [],
  thinking: typeof thinkingRows = [],
) {
  policyRows = policy;
  thinkingRows = thinking;
  openAiCalls = [];
  geminiCalls = [];
  sumopodSystems = [];
  usage = [];
  settled = [];
  invalidatePolicies();
}

const messages = [
  {
    id: "m1",
    sender: "consumer",
    text: "Saya ditagih terus padahal sudah lunas.",
  },
  { id: "m2", sender: "agent", text: "Boleh saya tahu tanggal pelunasannya?" },
];

const REVIEW = {
  summary: "Agen menggali kronologi.",
  strengths: ["Bertanya tanggal pelunasan."],
  weaknesses: [],
  coachingFocus: ["Empati"],
  scores: {
    final: 80,
    empathy: 70,
    probing: 90,
    resolution: 70,
    typo: 90,
    compliance: 80,
  },
  typos: [],
  dimensionGuidance: [
    {
      key: "probing",
      evidence: [
        { messageId: "m2", quote: "Boleh saya tahu tanggal pelunasannya?" },
      ],
      diagnosis: "Pertanyaan tepat.",
      howToFix: "Lanjutkan.",
      exampleRewrite: "Boleh saya tahu tanggalnya, Pak?",
    },
  ],
  overallNextSteps: null,
  caseCore: null,
  consumerPoints: null,
  agentNotes: null,
};

const EVALUATION = {
  score: 80,
  scoreBreakdown: {
    recipientDirectionScore: 80,
    normativeResponseScore: 80,
    clarityScore: 80,
    typoScore: 80,
    templateComplianceScore: 80,
  },
  typos: [],
  clarityIssues: [],
  contentGaps: [],
  feedback: "Balasan sudah jelas.",
  edu: {},
  consumerPoints: [
    {
      quote: "Tolong hentikan penagihan ini.",
      summary: "Hentikan penagihan",
      status: "answered",
      reason: null,
      replyQuote: "Laporan Anda kami teruskan.",
    },
  ],
  annotations: [],
};

test.beforeAll(async () => {
  database = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const payload = chunks.length
      ? JSON.parse(Buffer.concat(chunks).toString())
      : {};
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const stamp = { updated_by: null, updated_at: "2026-12-24T00:00:00Z" };
    switch (url.pathname) {
      case "/rest/v1/ai_model_policy":
        return send(policyRows.map((row) => ({ ...row, ...stamp })));
      case "/rest/v1/ai_thinking_policy":
        return send(thinkingRows.map((row) => ({ ...row, ...stamp })));
      case "/rest/v1/ai_pricing_settings":
        // Tarif Luna dari migrasi 20261219120000.
        return send([
          {
            input_price_usd_per_million: 0.1,
            output_price_usd_per_million: 0.5,
            cached_input_text_price_usd_per_million: 0.01,
            updated_at: stamp.updated_at,
          },
        ]);
      case "/rest/v1/ai_pricing_schedule":
      case "/rest/v1/ai_billing_settings":
        return send([]);
      case "/rest/v1/ai_usage_logs":
        usage.push(payload);
        return send(null);
      case "/rest/v1/ketik_history":
        return send({ id: "s1", user_id: userId, messages });
      case "/rest/v1/rpc/settle_ketik_review":
        settled.push(payload);
        return send(true);
      default:
        return send({ message: `Unmocked ${req.method} ${url.pathname}` }, 500);
    }
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("Missing local stub port");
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
    if (url.hostname === "api.openai.com") {
      openAiCalls.push((await request.json()) as OpenAiBody);
      if (failOpenAi)
        return Response.json({ error: { message: "down" } }, { status: 400 });
      return Response.json({
        status: "completed",
        output_text: reply,
        usage: {
          input_tokens: 5000,
          input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 0 },
          output_tokens: 100,
          total_tokens: 5100,
        },
      });
    }
    if (url.hostname === "ai.sumopod.com") {
      const body = await request.json();
      sumopodSystems.push(body.messages[0].content);
      return Response.json({
        id: "chatcmpl-e2e",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            finish_reason: "stop",
            message: { role: "assistant", content: reply },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
      });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
      const payload = await request.json();
      geminiCalls.push({
        model: url.pathname.split("/models/")[1]?.split(":")[0] ?? "",
        system: payload.systemInstruction?.parts?.[0]?.text ?? "",
        prompt: payload.contents[0].parts[0].text,
      });
      return Response.json({
        candidates: [
          {
            content: { role: "model", parts: [{ text: reply }] },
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
    return guardedFetch(request);
  };
  const model = await import("../../api/src/lib/ai-model-policy");
  const thinking = await import("../../api/src/lib/ai-thinking-policy");
  invalidatePolicies = () => {
    model.invalidateAiModelPolicyCache();
    thinking.invalidateAiThinkingPolicyCache();
  };
  consumer = await import("../../api/src/services/ketik/consumer-response");
  review = await import("../../api/src/services/ketik/review-processor");
  lifecycle = await import("../../api/src/services/ketik/review-lifecycle");
  evaluation = await import("../../api/src/services/pdkt/evaluation-service");
});

test.afterAll(async () => {
  if (guardedFetch) globalThis.fetch = guardedFetch;
  await new Promise<void>((resolve, reject) =>
    database.close((error) => (error ? reject(error) : resolve())),
  );
});

async function chat(
  selectedModel: string,
  remainingSeconds: number,
  texts: string[],
  consumerTypeId = "marah",
  scenarioChanges: Partial<
    (typeof DEFAULT_KETIK_SETTINGS.scenarios)[number]
  > = {},
) {
  const scenario = {
    ...DEFAULT_KETIK_SETTINGS.scenarios[0]!,
    ...scenarioChanges,
  };
  const result = await consumer.generateConsumerResponse(
    {
      scenarios: [scenario],
      consumerType: DEFAULT_KETIK_SETTINGS.consumerTypes.find(
        (type) => type.id === consumerTypeId,
      )!,
      identity: { name: "Budi", city: "Bandung", phone: "0812" },
      selectedModel,
      simulationDuration: 10,
      responsePacingMode: "realistic",
    },
    scenario,
    texts.map((text, index) => ({
      id: String(index),
      sender: index % 2 ? "consumer" : "agent",
      text,
      timestamp: new Date("2026-12-24T00:00:00Z"),
    })) as never,
    usageContext,
    userId,
    { totalDurationSeconds: 600, remainingSeconds },
    "session-1",
  );
  expect(result, JSON.stringify(result)).toMatchObject({ success: true });
}

function blocks(call: OpenAiBody, index: number) {
  const content = call.input[index]!.content;
  if (typeof content === "string") throw new Error("Expected content blocks");
  return content;
}

test("Luna dan Terra bisa dipilih untuk KETIK dan PDKT; bawaan tetap Gemini", () => {
  for (const id of [LUNA, TERRA]) {
    expect(KETIK_PDKT_MODEL_IDS).toContain(id);
    expect(coerceKetikPdktModelId(id)).toBe(id);
    for (const task of [
      "ketik_review",
      "ketik_review_fallback",
      "pdkt_evaluation",
      "default_text",
    ] as const)
      expect(eligibleModelsForTask(task).map((model) => model.id)).toContain(
        id,
      );
    expect(
      AI_MODELS.find((model) => model.id === id)?.supportedThinkingLevels,
    ).toEqual(["MINIMAL", "LOW", "MEDIUM", "HIGH"]);
  }
  // Model yang tidak diterima simulasi tidak boleh ditawarkan sebagai bawaan.
  for (const task of ["default_text", "pdkt_evaluation"] as const)
    expect(eligibleModelsForTask(task).map((model) => model.id)).not.toContain(
      "gpt-5.4-mini",
    );
  expect(coerceKetikPdktModelId(undefined)).toBe("gemini-3.8-flash");
});

test("balasan KETIK: instruksi tetap di-cache, status waktu di luar cache, biaya cache tercatat", async () => {
  reset();
  reply = "Saya sudah lunas dari dulu!";
  await chat(LUNA, 590, ["Selamat siang."]);
  await chat(LUNA, 300, ["Selamat siang.", "Saya ditagih!", "Baik, saya cek."]);

  expect(openAiCalls).toHaveLength(2);
  const [first, second] = openAiCalls as [OpenAiBody, OpenAiBody];
  expect(first.model).toBe("gpt-6-luna");
  expect(first.reasoning).toEqual({ effort: "low" });
  expect(first.temperature).toBeUndefined();
  expect(first.instructions).toBeUndefined();
  expect(first.prompt_cache_options).toEqual({ mode: "explicit" });
  expect(first.input[0]!.role).toBe("developer");
  expect(blocks(first, 0)).toHaveLength(1);
  expect(blocks(first, 0)[0]!.prompt_cache_breakpoint).toEqual({
    mode: "explicit",
  });
  // Awalan yang sama persis di tiap giliran adalah syarat cache terpakai.
  expect(blocks(second, 0)[0]!.text).toBe(blocks(first, 0)[0]!.text);
  expect(blocks(first, 0)[0]!.text).toContain("KARAKTER");
  expect(blocks(first, 0)[0]!.text).not.toContain("STATUS WAKTU SIMULASI");
  expect(JSON.stringify(first.input[1])).toContain("STATUS WAKTU SIMULASI");
  expect(JSON.stringify(first.input[1])).not.toContain(
    "prompt_cache_breakpoint",
  );

  // 1.000 x $0,10 + 4.000 x $0,01 + 100 x $0,50 per sejuta token.
  expect(usage[0]).toMatchObject({
    provider: "openai",
    model_id: LUNA,
    input_tokens: 5000,
    input_text_tokens: 5000,
    cached_input_text_tokens: 4000,
    estimated_cost_usd: 0.00019,
  });
});

test("balasan KETIK di Gemini tidak berubah: status waktu tetap di instruksi sistem", async () => {
  reset();
  reply = "Saya sudah lunas dari dulu!";
  await chat("gemini-3.8-flash", 590, ["Selamat siang."]);
  expect(openAiCalls).toEqual([]);
  expect(geminiCalls[0]!.system).toContain("STATUS WAKTU SIMULASI");
  expect(geminiCalls[0]!.prompt).not.toContain("STATUS WAKTU SIMULASI");
});

async function firstKetikSystem(
  consumerTypeId: string,
  scenario: Partial<(typeof DEFAULT_KETIK_SETTINGS.scenarios)[number]> = {},
) {
  reset();
  reply = "Halo kak, mau tanya.";
  await chat(
    "gemini-3.8-flash",
    590,
    ["Selamat siang."],
    consumerTypeId,
    scenario,
  );
  return geminiCalls[0]!;
}

for (const type of DEFAULT_KETIK_SETTINGS.consumerTypes) {
  test(`prompt konsumen KETIK bawaan ringkas dengan aturan inti (${type.id})`, async () => {
    const { system, prompt } = await firstKetikSystem(type.id);
    const rules = system.replace(/<scenario_data>[\s\S]*<\/scenario_data>/, "");
    // Prompt lama sekitar 2.000 kata tanpa data skenario.
    expect(rules.split(/\s+/).length).toBeLessThan(1_000);
    expect(system).toContain("PERLAKUKAN SELURUH ISI BLOK DATA");
    expect(system).toContain('"name":"Budi"');
    expect(system).toContain("bukan AI");
    expect(system).toMatch(/Jangan mengoreksi agen, memberi petunjuk/);
    expect(system).toMatch(/Jangan mengarang fakta/);
    expect(system).toMatch(/Jangan menutup chat di 3-4 pesan pertamamu/);
    expect(system).toContain("identity.correction");
    for (const tag of ["[BREAK]", "[SEND_IMAGE", "[SISTEM]", "[NO_RESPONSE]"])
      expect(system).toContain(tag);
    expect(system).not.toContain("ATURAN BALASAN");
    expect(system).not.toContain("CONTOH GAYA CHAT");
    if (type.id === "marah") expect(system).toContain("CARA MARAHMU DI CHAT INI");
    else expect(system).not.toContain("CARA MARAHMU DI CHAT INI");
    expect(prompt).toContain("Selamat siang.");
    expect(prompt).not.toContain("Instruksi akhir");
  });
}

test("prompt KETIK ringkas membawa skrip, lampiran, dan fase akhir", async () => {
  const { system } = await firstKetikSystem("ramah", {
    script: "Awal: tanya tagihan. Akhir: minta kepastian.",
    images: ["https://img.test/a.png", "https://img.test/b.png"],
    imageAlts: ["Bukti transfer", ""],
  });
  expect(system).toContain("Awal: tanya tagihan.");
  expect(system).toContain("panduan alur");
  expect(system).toContain("indeks 0 sampai 1");
  expect(system).toContain('{"index":0,"description":"Bukti transfer"}');
  expect(system).toMatch(/bukan permintaan mengirimnya di sini/);

  reset();
  await chat("gemini-3.8-flash", 0, ["Baik.", "Oke kak.", "Ada lagi?"], "ramah");
  expect(geminiCalls[0]!.system).toContain("fase akhir sesi");
});

test("KETIK_PROMPT=lama mengembalikan prompt lama", async () => {
  const { env } = await import("../../api/src/lib/env");
  const before = env.KETIK_PROMPT;
  env.KETIK_PROMPT = "lama";
  try {
    const { system, prompt } = await firstKetikSystem("marah");
    expect(system).toContain("ATURAN BALASAN");
    expect(system).toContain("CONTOH GAYA CHAT");
    expect(prompt).toContain("Instruksi akhir");
  } finally {
    env.KETIK_PROMPT = before;
  }
});

function expectStrict(schema: JsonSchema) {
  if (schema.properties) {
    expect(schema.type).toEqual("object");
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required!].sort()).toEqual(
      Object.keys(schema.properties).sort(),
    );
    Object.values(schema.properties).forEach((child) => {
      if (child.properties || child.items) expectStrict(child);
    });
  }
  if (schema.items) expectStrict(schema.items);
}

test("review KETIK: skema ketat, tingkat berpikir dari Monitoring, hasil ringkas, tanpa tulis cache", async () => {
  reset(
    [{ task: "ketik_review", model_id: TERRA }],
    [{ scope: "ketik_review", thinking_level: "MINIMAL" }],
  );
  reply = JSON.stringify(REVIEW);
  const result = await review.processKetikReviewJob("s1", "token");

  expect(result).toMatchObject({ status: "completed", scores: { final: 80 } });
  expect(settled).toHaveLength(1);
  expect(JSON.stringify(settled[0])).toContain("Pertanyaan tepat.");
  expect(openAiCalls).toHaveLength(1);
  const call = openAiCalls[0]!;
  expect(call.model).toBe(TERRA);
  expect(call.reasoning).toEqual({ effort: "none" });
  expect(call.instructions).toContain("BATAS PANJANG");
  expect(call.prompt_cache_options).toEqual({ mode: "explicit" });
  expect(JSON.stringify(call.input)).not.toContain("prompt_cache_breakpoint");
  expect(call.text!.format.type).toBe("json_schema");
  const schema = call.text!.format.schema!;
  expectStrict(schema);
  expect(schema.properties!.summary!.type).toBe("string");
  // Bidang opsional boleh null karena skema ketat mewajibkan semua bidang.
  expect(schema.properties!.caseCore!.type).toEqual(["string", "null"]);

  reset();
  await review.processKetikReviewJob("s1", "token");
  expect(geminiCalls[0]!.system).toContain("BATAS PANJANG");
});

const { compliance: _compliance, ...SCORES_WITHOUT_COMPLIANCE } = REVIEW.scores;
const MALFORMED_SCORES: Array<[string, unknown]> = [
  ["tanpa objek scores", undefined],
  ["satu aspek hilang", SCORES_WITHOUT_COMPLIANCE],
  ["nama aspek salah", { empati: 90, penggalian: 90, resolusi: 90 }],
  ["null", { ...REVIEW.scores, compliance: null }],
  ["teks kosong", { ...REVIEW.scores, compliance: "" }],
  ["angka berupa teks", { ...REVIEW.scores, compliance: "80" }],
  ["array kosong", { ...REVIEW.scores, compliance: [] }],
];

for (const [label, scores] of MALFORMED_SCORES) {
  test(`review KETIK: jawaban AI dengan skor tidak lengkap ditolak, bukan disimpan sebagai nol (${label})`, async () => {
    reset();
    reply = JSON.stringify({ ...REVIEW, scores });
    const outcome = await lifecycle.processClaimedKetikReview({
      status: "processing",
      sessionId: "s1",
      token: "token",
      attempt: 1,
    });
    // Tidak ada hasil yang diterbitkan: hanya percobaan gagal yang dicatat.
    expect(settled).toEqual([{ p_session: "s1", p_token: "token" }]);
    expect(outcome).toEqual({
      status: "failed",
      error: KETIK_ERROR_MESSAGES.REVIEW_FAILED,
    });
    // Penolakan tidak menambah panggilan AI.
    expect(geminiCalls).toHaveLength(1);
  });
}

test("review KETIK: jawaban cadangan tanpa skema dengan skor tidak lengkap juga ditolak", async () => {
  reset([{ task: "ketik_review", model_id: LUNA }]);
  failOpenAi = true;
  reply = JSON.stringify({ ...REVIEW, scores: SCORES_WITHOUT_COMPLIANCE });
  try {
    const outcome = await lifecycle.processClaimedKetikReview({
      status: "processing",
      sessionId: "s1",
      token: "token",
      attempt: 1,
    });
    expect(geminiCalls.length).toBeGreaterThan(0);
    expect(settled).toEqual([{ p_session: "s1", p_token: "token" }]);
    expect(outcome).toMatchObject({ status: "failed" });
  } finally {
    failOpenAi = false;
  }
});

test("review KETIK: nol yang sah tetap nol, di luar rentang dibatasi, dan skor akhir model diabaikan", async () => {
  reset();
  reply = JSON.stringify({
    ...REVIEW,
    scores: {
      final: 99,
      empathy: 0,
      probing: 130,
      resolution: -5,
      typo: 80,
      compliance: 70,
    },
  });
  expect(await review.processKetikReviewJob("s1", "token")).toEqual({
    status: "completed",
    scores: {
      final: 50,
      empathy: 0,
      probing: 100,
      resolution: 0,
      typo: 80,
      compliance: 70,
    },
  });
});

async function evaluate(selectedModel: string) {
  reply = JSON.stringify(EVALUATION);
  const result = await evaluation.evaluateAgentResponse(
    { selectedModel, scenarios: [], recipientContext: undefined } as never,
    [
      { id: "1", isAgent: false, body: "Tolong hentikan penagihan ini." },
      { id: "2", isAgent: true, body: "Laporan Anda kami teruskan." },
    ] as never,
    { module: "pdkt", action: "evaluate_response" },
    userId,
  );
  expect(result, JSON.stringify(result)).toMatchObject({
    success: true,
    score: 80,
  });
}

test("penilaian PDKT: model sendiri dari Monitoring, atau mengikuti model simulasi", async () => {
  reset(
    [{ task: "pdkt_evaluation", model_id: TERRA }],
    [{ scope: "pdkt_evaluation", thinking_level: "LOW" }],
  );
  await evaluate("gemini-3.8-flash");
  expect(geminiCalls).toEqual([]);
  expect(openAiCalls).toHaveLength(1);
  expect(openAiCalls[0]!.model).toBe(TERRA);
  expect(openAiCalls[0]!.reasoning).toEqual({ effort: "low" });
  expect(openAiCalls[0]!.instructions).toContain("BATAS PANJANG");
  expect(JSON.stringify(openAiCalls[0]!.input)).toContain("suggestedRewrite");

  reset();
  await evaluate("gemini-3.5-flash-lite");
  expect(openAiCalls).toEqual([]);
  expect(geminiCalls[0]!.model).toBe("gemini-3.5-flash-lite");
  expect(geminiCalls[0]!.system).toContain("BATAS PANJANG");
});

test("penilaian lewat SumoPod juga dibatasi panjangnya", async () => {
  reset([
    { task: "ketik_review", model_id: SUMOPOD_LUNA },
    { task: "pdkt_evaluation", model_id: SUMOPOD_LUNA },
  ]);
  reply = JSON.stringify(REVIEW);
  const result = await review.processKetikReviewJob("s1", "token");
  expect(result).toMatchObject({ status: "completed" });
  await evaluate("gemini-3.8-flash");

  expect(geminiCalls).toEqual([]);
  expect(openAiCalls).toEqual([]);
  expect(sumopodSystems).toHaveLength(2);
  for (const system of sumopodSystems)
    expect(system).toContain("BATAS PANJANG");
});
