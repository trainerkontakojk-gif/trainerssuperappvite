import { createServer, type Server } from "node:http";
import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Forecast SIDAK membaca riwayat tahun sebelumnya bila jendela bulan dimulai
// dari Januari, dan menghitung periode Desember (1-15 Desember) sebagai
// setengah bulan: hitungan Desember dibagi 0,5 sebelum dihaluskan dan
// proyeksi bulan Desember dikali 0,5.
const year = 2026;
const actorId = "20000000-0000-4000-8000-000000000001";
const periods = [2025, 2026].flatMap((periodYear) =>
  Array.from({ length: 12 }, (_, index) => ({
    id: `${periodYear}-${index + 1}`,
    year: periodYear,
    month: index + 1,
    created_at: `${periodYear}-${String(index + 1).padStart(2, "0")}-01T00:00:00Z`,
  })),
);
const indicators = [
  {
    id: "verify",
    name: "Verifikasi",
    service_type: "call",
    category: "non_critical",
    bobot: 1,
  },
];
const agents = [
  {
    id: "20000000-0000-4000-8000-000000000011",
    nama: "Agen Rata",
    tim: "Tim Contoh",
    batch_name: "Tim Contoh",
    jabatan: "Agent",
    foto_url: null,
    // Posisi foto dari Profiler: hanya dikirim bila kolomnya dipilih.
    photo_frame: { x: 40, y: 20, zoom: 1.5 },
  },
];

// 40 temuan setiap bulan; Desember (setengah bulan) 20.
let rowIndex = 0;
const rows = periods.flatMap((period) =>
  Array.from({ length: period.month === 12 ? 20 : 40 }, (_, ticket) => ({
    id: `30000000-0000-4000-8000-${String(rowIndex++).padStart(12, "0")}`,
    peserta_id: agents[0].id,
    period_id: period.id,
    tahun: period.year,
    service_type: "call",
    indicator_id: "verify",
    no_tiket: `${period.id}-${ticket}`,
    nilai: 1,
    is_countable: true,
    is_phantom_padding: false,
    profiler_peserta: agents[0],
  })),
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
        // Seperti PostgREST: kolom peserta yang tidak dipilih tidak ikut.
        const withFrame = (url.searchParams.get("select") ?? "").includes(
          "photo_frame",
        );
        data = rows
          .filter(
            (row) =>
              matchesYear(url.searchParams.get("tahun"), row.tahun) &&
              (!service || service === `eq.${row.service_type}`) &&
              row.id >= fromId &&
              row.id < beforeId,
          )
          .map((row) => {
            if (withFrame) return row;
            const { photo_frame: _omit, ...peserta } = row.profiler_peserta;
            return { ...row, profiler_peserta: peserta };
          });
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

test.afterEach(() => mock.timers.reset());

test.afterEach(() => mock.timers.reset());

function at(now: string) {
  mock.timers.enable({ apis: ["Date"], now: new Date(now) });
}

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

const values = (points: Array<{ value: number }>) =>
  points.map((point) => point.value);

test("proyeksi layanan membaca tahun lalu dan menghitung Desember sebagai setengah bulan", async () => {
  at("2026-12-01T00:00:00Z");
  const { series } = await forecast("dashboard/forecast", {
    filters: { year, serviceType: "call" },
    horizonMonths: 3,
    cacheOnly: true,
  });
  const total = series.total;
  expect(total.historical).toHaveLength(23);
  expect(total.historical[0]).toMatchObject({ label: "Jan 25", value: 40 });
  expect(total.historical[11]).toMatchObject({ label: "Des 25", value: 20 });
  expect(total.forecast).toEqual([
    expect.objectContaining({ label: "Des 26", value: 20, expectedError: 0 }),
    expect.objectContaining({ label: "Jan 27", value: 40, expectedError: 0 }),
    expect.objectContaining({ label: "Feb 27", value: 40, expectedError: 0 }),
  ]);
  expect(total.summary).toMatchObject({
    direction: "stable",
    projectedChange: 0,
    expectedError: 0,
    sourcePointCount: 23,
  });
});

test("Desember yang sudah selesai tidak membuat layanan tampak turun", async () => {
  at("2026-12-20T00:00:00Z");
  const { series } = await forecast("dashboard/forecast", {
    filters: { year, serviceType: "call" },
    horizonMonths: 1,
    cacheOnly: true,
  });
  expect(series.total.historical.at(-1)).toMatchObject({
    label: "Des 26",
    value: 20,
  });
  expect(series.total.forecast).toEqual([
    expect.objectContaining({ label: "Jan 27", value: 40, expectedError: 0 }),
  ]);
  expect(series.total.summary).toMatchObject({
    direction: "stable",
    projectedChange: 0,
    sourcePointCount: 24,
  });
});

test("jendela bulan yang dimulai setelah Januari hanya membaca tahun terpilih", async () => {
  at("2026-12-01T00:00:00Z");
  const { series } = await forecast("dashboard/forecast", {
    filters: { year, serviceType: "call", startMonth: 3 },
    horizonMonths: 1,
    cacheOnly: true,
  });
  expect(values(series.total.historical)).toEqual(Array(9).fill(40));
  expect(series.total.forecast).toEqual([
    expect.objectContaining({ label: "Des 26", value: 20 }),
  ]);
});

test("proyeksi agen membaca tahun lalu dan memproyeksikan Desember setengah bulan", async () => {
  at("2026-12-01T00:00:00Z");
  const result = await forecast("forecast/agents", {
    year,
    serviceType: "call",
    horizonMonths: 3,
  });
  expect(result.stableAgents).toEqual([
    expect.objectContaining({
      nama: "Agen Rata",
      sourcePointCount: 23,
      projectedFindings: 20,
      findingsTrend: 0,
    }),
  ]);
});

test("Desember yang sudah selesai tidak membuat agen tampak membaik", async () => {
  at("2026-12-20T00:00:00Z");
  const result = await forecast("forecast/agents", {
    year,
    serviceType: "call",
    horizonMonths: 3,
  });
  expect(result.improvingAgents).toEqual([]);
  expect(result.stableAgents).toEqual([
    expect.objectContaining({
      nama: "Agen Rata",
      sourcePointCount: 24,
      latestFindingsCount: 20,
      projectedFindings: 40,
      findingsTrend: 0,
    }),
  ]);
});

test("proyeksi agen mengirim posisi foto dari Profiler", async () => {
  at("2026-12-01T00:00:00Z");
  const result = await forecast("forecast/agents", {
    year,
    serviceType: "call",
    horizonMonths: 3,
  });
  expect(result.stableAgents).toEqual([
    expect.objectContaining({
      nama: "Agen Rata",
      photo_frame: { x: 40, y: 20, zoom: 1.5 },
    }),
  ]);
});
