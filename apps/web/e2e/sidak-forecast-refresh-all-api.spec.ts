import { createServer, type IncomingMessage, type Server } from "node:http";
import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Forecast SIDAK: angka proyeksi selalu dikirim lookup, dan satu Perbarui
// mengisi narasi AI untuk setiap layanan × tim yang punya data.
// Kontrak: plans/markdown/sidak-forecast-refresh-all.md.
const year = 2026;
const actorId = "20000000-0000-4000-8000-000000000001";
const months = [8, 9, 10, 11];
const periods = months.map((month) => ({
  id: `${year}-${month}`,
  year,
  month,
  created_at: `${year}-${String(month).padStart(2, "0")}-01T00:00:00Z`,
}));
const indicators = ["call", "email"].map((service) => ({
  id: `ind-${service}`,
  name: `Parameter ${service}`,
  service_type: service,
  category: "non_critical",
  bobot: 1,
}));

const folder = (index: number, name: string, parent_id: string | null) => ({
  id: `40000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  name,
  parent_id,
});
const timCall = folder(1, "Tim Call", null);
const timCallA = folder(2, "Tim Call A", timCall.id);
const timEmail = folder(3, "Tim Email", null);
const timKosong = folder(4, "Tim Kosong", null);
const folders = [timCall, timCallA, timEmail, timKosong];

function agent(index: number, batch: string) {
  return {
    id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    nama: `Agen ${index}`,
    tim: batch,
    batch_name: batch,
    jabatan: "Agent",
    foto_url: null,
  };
}
const series = [
  { who: agent(11, "Tim Call A"), service: "call", counts: [6, 5, 4, 3] },
  { who: agent(12, "Tim Email"), service: "email", counts: [2, 3, 4, 5] },
];
const agents = series.map((entry) => entry.who);

let rowIndex = 0;
const rows = series.flatMap(({ who, service, counts }) =>
  counts.flatMap((count, monthIndex) =>
    Array.from({ length: count }, (_, ticket) => ({
      id: `30000000-0000-4000-8000-${String(rowIndex++).padStart(12, "0")}`,
      peserta_id: who.id,
      period_id: periods[monthIndex].id,
      tahun: year,
      service_type: service,
      indicator_id: `ind-${service}`,
      no_tiket: `${who.id.slice(-2)}-${monthIndex}-${ticket}`,
      nilai: 1,
      is_countable: true,
      is_phantom_padding: false,
      profiler_peserta: who,
    })),
  ),
);

type Snapshot = {
  filter_key: string;
  data_fingerprint: string;
  horizon_months: number;
  updated_at: string;
  payload: unknown;
};
let snapshots: Snapshot[] = [];
let geminiCalls = 0;
let policyRows: Array<{ task: string; model_id: string }> = [];
let compatibleCalls: Array<{ host: string; model: string }> = [];

/** PostgREST filter subset used by the forecast services. */
function matches(row: Record<string, any>, params: URLSearchParams): boolean {
  const reserved = new Set([
    "select",
    "order",
    "limit",
    "offset",
    "on_conflict",
    "columns",
  ]);
  for (const [key, raw] of params) {
    if (reserved.has(key)) continue;
    const value = key
      .split(".")
      .reduce<any>((current, part) => current?.[part], row);
    const [op, ...rest] = raw.split(".");
    const operand = rest.join(".");
    const text = value === null || value === undefined ? null : String(value);
    switch (op) {
      case "eq":
        if (text !== operand) return false;
        break;
      case "in": {
        const list = operand
          .replace(/^\(|\)$/g, "")
          .split(",")
          .map((item) => item.replace(/^"|"$/g, ""));
        if (text === null || !list.includes(text)) return false;
        break;
      }
      case "gte":
        if (text === null || text < operand) return false;
        break;
      case "lt":
        if (text === null || text >= operand) return false;
        break;
      case "is":
        if (operand === "null" ? text !== null : true) return false;
        break;
      default:
        throw new Error(`Unsupported fixture filter ${key}=${raw}`);
    }
  }
  return true;
}

async function readBody(req: IncomingMessage): Promise<any> {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : null;
}

type TestEnv = {
  Variables: {
    user: { id: string };
    profile: { role: string; status: string };
  };
};

let database: Server;
let app: Hono<TestEnv>;
let guardedFetch: typeof fetch;
let invalidateAiModelPolicyCache: () => void;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const params = url.searchParams;
    let data: unknown;
    try {
      switch (url.pathname) {
        case "/rest/v1/qa_periods":
          data = periods;
          break;
        case "/rest/v1/qa_indicators": {
          const service = params.get("service_type")?.slice(3);
          data = indicators.filter(
            (indicator) => !service || indicator.service_type === service,
          );
          break;
        }
        case "/rest/v1/qa_temuan":
          data = rows.filter((row) => matches(row, params));
          break;
        case "/rest/v1/profiler_peserta":
          data = params.has("deleted_at")
            ? []
            : agents.filter((row) => matches(row, params));
          break;
        case "/rest/v1/profiler_team_history":
          data = [];
          break;
        case "/rest/v1/profiler_folders":
          data = folders.filter((row) => matches(row, params));
          break;
        case "/rest/v1/rpc/get_qa_temuan_year_version":
          data = 1;
          break;
        case "/rest/v1/qa_service_rule_versions":
        case "/rest/v1/qa_service_weights":
        case "/rest/v1/ai_model_policy":
          data = policyRows;
          break;
        case "/rest/v1/sidak_scoring_policy":
        case "/rest/v1/ai_usage_logs":
        case "/rest/v1/ai_thinking_policy":
          data = [];
          break;
        case "/rest/v1/sidak_dashboard_forecast_snapshots": {
          if (req.method === "POST") {
            const body = await readBody(req);
            for (const row of Array.isArray(body) ? body : [body]) {
              snapshots = snapshots.filter(
                (stored) =>
                  stored.filter_key !== row.filter_key ||
                  stored.data_fingerprint !== row.data_fingerprint ||
                  stored.horizon_months !== row.horizon_months,
              );
              snapshots.push(row);
            }
            res.writeHead(201, { "content-type": "application/json" });
            res.end("null");
            return;
          }
          const found = snapshots.filter((row) => matches(row, params));
          if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
            if (found.length === 0) {
              res.writeHead(406, { "content-type": "application/json" });
              res.end(JSON.stringify({ code: "PGRST116", message: "0 rows" }));
              return;
            }
            data = found[0];
          } else {
            data = found;
          }
          break;
        }
        default:
          throw new Error(`Unexpected fixture request: ${url.pathname}`);
      }
    } catch (error) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: (error as Error).message }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("Missing loopback fixture port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    GEMINI_PROXY_URL: "",
    OPENAI_API_KEY: "e2e-only",
    SUMOPOD_API_KEY: "e2e-only",
  });
  const { sidak } = await import("../../api/src/routes/sidak");
  ({ invalidateAiModelPolicyCache } =
    await import("../../api/src/lib/ai-model-policy"));
  app = new Hono<TestEnv>();
  app.use("*", async (context, next) => {
    context.set("user", { id: actorId });
    context.set("profile", { role: "trainer", status: "active" });
    await next();
  });
  app.route("/sidak", sidak);

  guardedFetch = globalThis.fetch;
  // The provider is stubbed in-process; only the number of calls is under test.
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const host = new URL(request.url).hostname;
    if (host === "ai.sumopod.com" || host === "api.openai.com") {
      compatibleCalls.push({ host, model: (await request.json()).model });
      return host === "ai.sumopod.com"
        ? Response.json({
            choices: [
              {
                message: { role: "assistant", content: "Narasi SumoPod." },
                finish_reason: "stop",
              },
            ],
          })
        : Response.json({
            status: "completed",
            output_text: "Narasi OpenAI.",
          });
    }
    if (host !== "generativelanguage.googleapis.com")
      return guardedFetch(request);
    geminiCalls += 1;
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: "Narasi uji." }] },
          finishReason: "STOP",
        },
      ],
    });
  };
});

test.afterAll(async () => {
  globalThis.fetch = guardedFetch;
  delete process.env.GEMINI_API_KEY;
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

test.beforeEach(() => {
  snapshots = [];
  geminiCalls = 0;
  policyRows = [];
  compatibleCalls = [];
  invalidateAiModelPolicyCache();
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T00:00:00Z") });
});

test.afterEach(() => mock.timers.reset());

async function post(path: string, body: object) {
  const response = await app.request(`/sidak/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(200);
  return result.data;
}

test("lookup tanpa snapshot tetap mengirim angka proyeksi tanpa memanggil AI", async () => {
  const lookup = await post("dashboard/forecast", {
    filters: { year, serviceType: "call", folderIds: [timCallA.id] },
    horizonMonths: 3,
    cacheOnly: true,
  });

  expect(lookup.status).toBe("missing");
  expect(lookup.snapshot).toBeNull();
  expect(
    lookup.series.total.historical.map(
      (point: { value: number }) => point.value,
    ),
  ).toEqual([6, 5, 4, 3]);
  expect(lookup.series.total.forecast).toHaveLength(3);
  expect(Object.keys(lookup.series.parameters)).toEqual(["Parameter call"]);
  expect(geminiCalls).toBe(0);
});

test("satu Perbarui mengisi narasi untuk setiap layanan × tim yang punya data", async () => {
  const body = {
    filters: { year, serviceType: "call", folderIds: [timCallA.id] },
    horizonMonths: 3,
  };
  const first = await post("dashboard/forecast/refresh-all", body);

  expect(first.current.status).toBe("fresh");
  expect(first.current.snapshot.cache.status).toBe("refreshed");
  expect(first.current.series.total.historical).toHaveLength(4);
  // call: semua tim, Tim Call, Tim Call A. email: semua tim, Tim Email.
  expect(first.summary).toEqual({
    targets: 5,
    generated: 5,
    reused: 0,
    failed: 0,
  });
  expect(geminiCalls).toBe(5);
  expect(new Set(snapshots.map((row) => row.filter_key)).size).toBe(5);

  // Pindah ke Email / Tim Email: narasi sudah ada tanpa Perbarui.
  const email = await post("dashboard/forecast", {
    filters: { year, serviceType: "email", folderIds: [timEmail.id] },
    horizonMonths: 3,
    cacheOnly: true,
  });
  expect(email.status).toBe("fresh");
  expect(email.snapshot.insight.status).toBe("generated");
  expect(geminiCalls).toBe(5);

  // Perbarui lagi: hanya filter yang dipilih dibuat ulang, sisanya dipakai ulang.
  const second = await post("dashboard/forecast/refresh-all", body);
  expect(second.summary).toEqual({
    targets: 5,
    generated: 1,
    reused: 4,
    failed: 0,
  });
  expect(geminiCalls).toBe(6);
});

// `wireModel` is the name the vendor receives; the direct OpenAI Luna entry
// has its own registry id because SumoPod already owns "gpt-6-luna".
for (const { modelId, host, text, wireModel = modelId } of [
  { modelId: "gpt-6-luna", host: "ai.sumopod.com", text: "Narasi SumoPod." },
  {
    modelId: "openai-gpt-6-luna",
    wireModel: "gpt-6-luna",
    host: "api.openai.com",
    text: "Narasi OpenAI.",
  },
  { modelId: "gpt-6.1-terra", host: "api.openai.com", text: "Narasi OpenAI." },
]) {
  test(`narasi prediksi memakai ${modelId} dari kebijakan Monitoring → Model`, async () => {
    policyRows = [{ task: "sidak_forecast", model_id: modelId }];

    const result = await post("dashboard/forecast", {
      filters: { year, serviceType: "call", folderIds: [timCallA.id] },
      horizonMonths: 3,
    });

    expect(result.snapshot.insight).toEqual({
      text: expect.stringContaining(text),
      status: "generated",
    });
    expect(compatibleCalls).toEqual([{ host, model: wireModel }]);
    expect(geminiCalls).toBe(0);
  });
}
