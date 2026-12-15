import { createServer, type Server } from "node:http";
import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

const year = 2026;
const actorId = "10000000-0000-4000-8000-000000000001";
const agent = {
  id: actorId,
  nama: "Agen Contoh",
  tim: "Tim QA Call",
  jabatan: "Agent",
};
const indicator = {
  id: "verify",
  name: "Verifikasi",
  service_type: "call",
  category: "non_critical",
  bobot: 1,
};
const periods = [
  [year, 10],
  [year, 11],
  [year, 12],
  [year + 1, 1],
].map(([y, month]) => ({
  id: `${y}-${month}`,
  year: y,
  month,
  created_at: "2026-10-01T00:00:00Z",
}));
const rows = periods.flatMap((period, index) =>
  Array.from({ length: [10, 12, 2, 1][index] }, (_, ticket) => ({
    id: `10000000-0000-4000-8000-${String(index * 20 + ticket).padStart(12, "0")}`,
    peserta_id: agent.id,
    period_id: period.id,
    tahun: period.year,
    service_type: "call",
    indicator_id: indicator.id,
    no_tiket: String(ticket),
    nilai: 1,
    is_countable: true,
    is_phantom_padding: false,
    profiler_peserta: agent,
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
const snapshots = new Map<string, unknown>();

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let data: unknown;
    switch (url.pathname) {
      case "/rest/v1/qa_periods":
        data = periods;
        break;
      case "/rest/v1/qa_indicators":
        data = [indicator];
        break;
      case "/rest/v1/qa_temuan": {
        const idFilters = url.searchParams.getAll("id");
        const fromId =
          idFilters.find((entry) => entry.startsWith("gte."))?.slice(4) ?? "";
        const beforeId =
          idFilters.find((entry) => entry.startsWith("lt."))?.slice(3) ?? "z";
        data = rows.filter(
          (row) =>
            matchesYear(url.searchParams.get("tahun"), row.tahun) &&
            row.id >= fromId &&
            row.id < beforeId,
        );
        break;
      }
      case "/rest/v1/profiler_peserta":
        data = url.searchParams.has("deleted_at") ? [] : [agent];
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
        if (req.method === "POST") {
          let body = "";
          for await (const chunk of req) body += chunk;
          const snapshot = JSON.parse(body);
          snapshots.set(snapshot.data_fingerprint, snapshot.payload);
          data = null;
        } else if (url.searchParams.get("select") === "data_fingerprint") {
          data = Array.from(snapshots.keys(), (data_fingerprint) => ({
            data_fingerprint,
          }));
        } else {
          const payload = snapshots.get(
            url.searchParams.get("data_fingerprint")?.slice(3) ?? "",
          );
          data = payload ? [{ payload }] : [];
        }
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

test("forecast layanan mengabaikan Desember sampai tanggal 15 selesai dan menandai cache lama", async () => {
  mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-12-15T16:59:59.999Z"),
  });
  const filters = { year, serviceType: "call" };
  const before = await forecast("dashboard/forecast", {
    filters,
    forceRefresh: true,
  });
  expect(
    before.snapshot.series.total.historical.map(
      (point: { value: number }) => point.value,
    ),
  ).toEqual([10, 12]);
  expect(before.snapshot.series.total.forecast[0]).toMatchObject({
    label: "Des 26",
    // Desember hanya 1-15 Desember: setengah dari level 10,8.
    value: 5.4,
  });
  expect(Object.values(before.snapshot.series.parameters)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        summary: expect.objectContaining({ sourcePointCount: 2 }),
      }),
    ]),
  );
  expect(
    await forecast("dashboard/forecast", { filters, cacheOnly: true }),
  ).toMatchObject({ status: "fresh" });

  mock.timers.setTime(Date.parse("2026-12-15T17:00:00.000Z"));
  // The stored narration is stale, but the live projection already counts
  // December.
  const stale = await forecast("dashboard/forecast", {
    filters,
    cacheOnly: true,
  });
  expect(stale).toMatchObject({ status: "stale", snapshot: null });
  expect(stale.series.total.summary.sourcePointCount).toBe(3);
  const after = await forecast("dashboard/forecast", {
    filters,
    forceRefresh: true,
  });
  expect(after.snapshot.series.total.summary.sourcePointCount).toBe(3);
  expect(after.snapshot.series.total.forecast[0].label).toBe("Jan 27");
});

test("forecast agen memakai periode selesai dan menunggu Januari sampai akhir bulan", async () => {
  mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-12-15T16:59:59.999Z"),
  });
  const before = await forecast("forecast/agents", {
    year,
    serviceType: "call",
    horizonMonths: 1,
  });
  expect(before.watchlistAgents[0]).toMatchObject({
    sourcePointCount: 2,
    latestPeriodLabel: "Nov 26",
    projectedFindings: 5.4,
  });

  mock.timers.setTime(Date.parse("2026-12-15T17:00:00.000Z"));
  const after = await forecast("forecast/agents", {
    year,
    serviceType: "call",
  });
  expect(after.stableAgents[0]).toMatchObject({
    sourcePointCount: 3,
    latestPeriodLabel: "Des 26",
  });

  mock.timers.setTime(Date.parse("2027-01-31T16:59:59.999Z"));
  const january = await forecast("forecast/agents", {
    year: 2027,
    serviceType: "call",
  });
  // Januari belum selesai; riwayat 2026 tetap dibaca.
  expect(january.stableAgents[0]).toMatchObject({
    sourcePointCount: 3,
    latestPeriodLabel: "Des 26",
  });
  mock.timers.setTime(Date.parse("2027-01-31T17:00:00.000Z"));
  const february = await forecast("forecast/agents", {
    year: 2027,
    serviceType: "call",
  });
  expect(february.stableAgents[0]).toMatchObject({
    sourcePointCount: 4,
    latestPeriodLabel: "Jan 27",
  });
});
