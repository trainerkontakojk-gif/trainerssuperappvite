import { createServer, type Server } from "node:http";
import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { SIDAK_FORECAST_MODEL } from "../../api/src/lib/ai-models";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Forecast SIDAK memakai simple exponential smoothing (alpha 0,4). Arah layanan
// muncul bila level sekarang bergeser dari rata-rata periode sebelum tiga
// periode terakhir lebih jauh daripada galat backtest satu langkah. Arah agen
// memakai uji laju Poisson: rata-rata tiga periode terakhir dibanding periode
// sebelumnya, |z| >= 1,28.
const year = 2026;
const actorId = "20000000-0000-4000-8000-000000000001";
const months = [3, 4, 5, 6, 7, 8, 9, 10, 11];
const periods = months.map((month) => ({
  id: `${year}-${month}`,
  year,
  month,
  created_at: `${year}-${String(month).padStart(2, "0")}-01T00:00:00Z`,
}));
const indicators = [
  {
    id: "verify",
    name: "Verifikasi",
    service_type: "call",
    category: "non_critical",
    bobot: 1,
  },
  {
    id: "reply",
    name: "Balasan",
    service_type: "email",
    category: "non_critical",
    bobot: 1,
  },
  {
    id: "greet",
    name: "Salam",
    service_type: "chat",
    category: "non_critical",
    bobot: 1,
  },
];

function agent(index: number, nama: string) {
  return {
    id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    nama,
    tim: "Tim Contoh",
    batch_name: "Tim Contoh",
    jabatan: "Agent",
    foto_url: null,
  };
}

// Temuan per bulan, Maret sampai November.
const series = [
  {
    who: agent(11, "Agen Naik"),
    service: "call",
    counts: [2, 2, 2, 2, 2, 6, 8, 10, 12],
  },
  {
    who: agent(12, "Agen Lonjakan"),
    service: "call",
    counts: [4, 4, 4, 4, 4, 4, 14, 4, 4],
  },
  {
    who: agent(13, "Agen Turun"),
    service: "call",
    counts: [12, 12, 11, 10, 8, 6, 5, 4, 3],
  },
  {
    who: agent(14, "Agen Baru"),
    service: "call",
    counts: [0, 0, 0, 0, 0, 0, 0, 5, 7],
  },
  {
    who: agent(15, "Agen Email"),
    service: "email",
    counts: [20, 20, 20, 20, 20, 60, 20, 20, 20],
  },
  {
    who: agent(16, "Agen Lonjakan Lama"),
    service: "chat",
    counts: [4, 4, 14, 4, 4, 4, 4, 4, 4],
  },
  {
    who: agent(17, "Agen Sedikit"),
    service: "chat",
    counts: [1, 2, 1, 2, 1, 1, 2, 3, 2],
  },
  {
    // Bulan tanpa temuan tidak punya baris, jadi seri ini hanya empat bulan.
    who: agent(18, "Agen Data Pendek"),
    service: "chat",
    counts: [2, 8, 9, 10, 0, 0, 0, 0, 0],
  },
];
const indicatorFor: Record<string, string> = {
  call: "verify",
  email: "reply",
  chat: "greet",
};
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
      indicator_id: indicatorFor[service],
      no_tiket: `${who.id.slice(-2)}-${monthIndex}-${ticket}`,
      nilai: 1,
      is_countable: true,
      is_phantom_padding: false,
      profiler_peserta: who,
    })),
  ),
);

function matchesYear(filter: string | null, rowYear: number) {
  if (filter === `eq.${rowYear}`) return true;
  const list = filter?.match(/^in\.\((.*)\)$/)?.[1];
  return list ? list.split(",").includes(String(rowYear)) : false;
}

type TestEnv = {
  Variables: {
    user: { id: string };
    profile: { role: string; status: string };
  };
};

let database: Server;
let app: Hono<TestEnv>;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let data: unknown;
    switch (url.pathname) {
      case "/rest/v1/qa_periods":
        data = periods;
        break;
      case "/rest/v1/qa_indicators": {
        const service = url.searchParams.get("service_type")?.slice(3);
        data = indicators.filter(
          (indicator) => !service || indicator.service_type === service,
        );
        break;
      }
      case "/rest/v1/qa_temuan": {
        const idFilters = url.searchParams.getAll("id");
        const fromId =
          idFilters.find((entry) => entry.startsWith("gte."))?.slice(4) ?? "";
        const beforeId =
          idFilters.find((entry) => entry.startsWith("lt."))?.slice(3) ?? "z";
        const service = url.searchParams.get("service_type");
        data = rows.filter(
          (row) =>
            matchesYear(url.searchParams.get("tahun"), row.tahun) &&
            (!service || service === `eq.${row.service_type}`) &&
            row.id >= fromId &&
            row.id < beforeId,
        );
        break;
      }
      case "/rest/v1/profiler_peserta":
        data = url.searchParams.has("deleted_at") ? [] : agents;
        break;
      case "/rest/v1/rpc/get_qa_temuan_year_version":
        data = 1;
        break;
      case "/rest/v1/qa_service_rule_versions":
      case "/rest/v1/qa_service_weights":
      // Tanpa baris pengaturan: pemilihan sesi SIDAK memakai bawaan.
      case "/rest/v1/sidak_scoring_policy":
      case "/rest/v1/profiler_folders":
      case "/rest/v1/ai_model_policy":
      case "/rest/v1/ai_thinking_policy":
        data = [];
        break;
      case "/rest/v1/sidak_dashboard_forecast_snapshots":
        data = req.method === "POST" ? null : [];
        break;
      default:
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            message: `Unexpected fixture request: ${url.pathname}`,
          }),
        );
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
    OPENAI_API_KEY: "e2e-only",
  });
  const { sidak } = await import("../../api/src/routes/sidak");
  delete process.env.GEMINI_API_KEY;
  app = new Hono<TestEnv>();
  app.use("*", async (context, next) => {
    context.set("user", { id: actorId });
    context.set("profile", { role: "trainer", status: "active" });
    await next();
  });
  app.route("/sidak", sidak);
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

test.beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T00:00:00Z") });
});

test.afterEach(() => mock.timers.reset());

async function forecast(path: string, body: object) {
  const response = await app.request(`/sidak/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(200);
  return result.data;
}

test("proyeksi layanan memakai level eksponensial dan galat backtest, lonjakan sekali tetap stabil", async () => {
  const { snapshot } = await forecast("dashboard/forecast", {
    filters: { year, serviceType: "email" },
    horizonMonths: 3,
    forceRefresh: true,
  });
  const total = snapshot.series.total;
  expect(
    total.historical.map((point: { value: number }) => point.value),
  ).toEqual([20, 20, 20, 20, 20, 60, 20, 20, 20]);
  expect(total.forecast).toEqual([
    // Desember hanya 1-15 Desember, jadi setengah dari level bulan penuh.
    expect.objectContaining({
      label: "Des 26",
      value: 11.7,
      expectedError: 5.1,
    }),
    expect.objectContaining({
      label: "Jan 27",
      value: 23.5,
      expectedError: 10.9,
    }),
    expect.objectContaining({
      label: "Feb 27",
      value: 23.5,
      expectedError: 11.2,
    }),
  ]);
  expect(total.summary).toMatchObject({
    method: "exponential-smoothing",
    direction: "stable",
    expectedError: 5.1,
    sourcePointCount: 9,
    confidence: "medium",
  });
});

test("kenaikan layanan yang bertahan diberi arah naik dengan perubahan bertanda sama", async () => {
  const { snapshot } = await forecast("dashboard/forecast", {
    filters: { year, serviceType: "call" },
    horizonMonths: 3,
    forceRefresh: true,
  });
  const total = snapshot.series.total;
  expect(
    total.historical.map((point: { value: number }) => point.value),
  ).toEqual([18, 18, 17, 16, 14, 16, 27, 23, 26]);
  expect(
    total.forecast.map((point: { value: number; expectedError: number }) => [
      point.value,
      point.expectedError,
    ]),
  ).toEqual([
    [11.6, 1.7],
    [23.2, 5.1],
    [23.2, 6.6],
  ]);
  expect(total.summary).toMatchObject({
    direction: "up",
    // Ringkasan memakai satuan bulan berikutnya (Desember, setengah bulan).
    projectedChange: 3.4,
    projectedChangePercent: 40.8,
    expectedError: 1.7,
    confidence: "high",
  });
});

test("arah agen mengikuti uji laju Poisson tiga bulan terakhir", async () => {
  const result = await forecast("forecast/agents", {
    year,
    serviceType: "call",
    horizonMonths: 3,
  });
  const names = (entries: Array<{ nama: string }>) =>
    entries.map((entry) => entry.nama);

  // Lonjakan 14 di dalam tiga bulan terakhir menaikkan laju (z 1,89).
  expect(names(result.decliningAgents)).toEqual(["Agen Naik", "Agen Lonjakan"]);
  expect(names(result.improvingAgents)).toEqual(["Agen Turun"]);
  expect(result.stableAgents).toEqual([]);
  expect(result.watchlistAgents).toEqual([
    expect.objectContaining({ nama: "Agen Baru", sourcePointCount: 2 }),
  ]);
  // Proyeksi tetap SES, untuk Desember setengah bulan; findingsTrend = rata-rata
  // 3 bulan terakhir − sebelumnya.
  expect(result.decliningAgents[0]).toMatchObject({
    projectedFindings: 4.56,
    findingsTrend: 7.33,
    sourcePointCount: 9,
  });
  expect(result.decliningAgents[1]).toMatchObject({
    projectedFindings: 2.72,
    findingsTrend: 3.33,
  });
  expect(result.improvingAgents[0]).toMatchObject({
    projectedFindings: 2.33,
    findingsTrend: -5.83,
  });
});

test("lonjakan lama, angka kecil yang wajar, dan data empat bulan tetap stabil", async () => {
  const result = await forecast("forecast/agents", {
    year,
    serviceType: "chat",
    horizonMonths: 3,
  });

  expect(result.decliningAgents).toEqual([]);
  expect(result.improvingAgents).toEqual([]);
  expect(result.watchlistAgents).toEqual([]);
  expect(
    result.stableAgents.map(
      (entry: { nama: string; findingsTrend: number; sourcePointCount: number }) => [
        entry.nama,
        entry.findingsTrend,
        entry.sourcePointCount,
      ],
    ),
  ).toEqual([
    ["Agen Sedikit", 1, 9],
    ["Agen Lonjakan Lama", -1.67, 9],
    // Naik tajam, tetapi baru satu bulan sebelum jendela tiga bulan.
    ["Agen Data Pendek", 7, 4],
  ]);
});

test("penjelasan AI dibuat sekali per snapshot dengan parameter dikelompokkan menurut arah", async () => {
  const requests: Array<{ path: string; body: any }> = [];
  const guardedFetch = globalThis.fetch;
  // The provider is stubbed in-process; only its reply text is under test here.
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname !== "generativelanguage.googleapis.com")
      return guardedFetch(request);
    requests.push({ path: url.pathname, body: await request.json() });
    return Response.json({
      candidates: [
        {
          content: {
            role: "model",
            parts: [
              {
                text: "### **Ringkasan Eksekutif**\nTemuan naik.\n\n### **Analisis Parameter**\nStabil\n\n### **Tindakan yang Dapat Dilakukan**\n1. **Coaching**: Fokus verifikasi.\n\n### **Disclaimer**\nEstimasi.",
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
    });
  };
  Object.assign(process.env, {
    GEMINI_API_KEY: "e2e-only",
    GEMINI_PROXY_URL: "",
  });
  try {
    const { snapshot } = await forecast("dashboard/forecast", {
      filters: { year, serviceType: "call" },
      horizonMonths: 3,
      forceRefresh: true,
    });

    expect(requests).toHaveLength(1);
    const [{ path, body }] = requests;
    expect(path).toContain(`/models/${SIDAK_FORECAST_MODEL}:`);
    expect(body.generationConfig?.temperature).toBeUndefined();
    expect(JSON.stringify(body.systemInstruction)).toContain(
      "Susun parameter dalam tiga blok: Perbaikan Terbesar, Risiko Terbesar, dan Stabil",
    );
    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain("Total Temuan: arah up, delta +3,4 (40.8%).");
    expect(prompt).toContain(
      "**Risiko Terbesar:**\n- Verifikasi (+3,4): berisiko",
    );
    expect(prompt).toContain(
      "**Perbaikan Terbesar:**\n- Tidak ada parameter membaik.",
    );
    expect(snapshot.insight.status).toBe("generated");
    // The model's own parameter section is replaced by the computed blocks.
    expect(snapshot.insight.text).toContain(
      "### **Analisis Parameter**\n**Perbaikan Terbesar:**",
    );
    expect(snapshot.insight.text).toContain("- Verifikasi (+3,4): berisiko");
  } finally {
    globalThis.fetch = guardedFetch;
    delete process.env.GEMINI_API_KEY;
  }
});
