import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import type {
  DashboardData,
  EfekReport,
  HomeAttentionResponse,
  TnaPeriodOption,
} from "@trainers/types";
import { Hono } from "hono";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import { withShiftedClock } from "./helpers/shiftedClock";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * Periode QA berjalan di luar pemilih periode SIDAK: TNA kelas, EFEK, Perlu
 * perhatian di Beranda, dan Kesimpulan Dashboard SIDAK. Desember ditutup 15 Desember WIB, lalu Januari tahun
 * berikutnya berjalan (docs/glossary-qa.md). Backend nyata in-process dengan
 * Supabase tiruan di loopback; jamnya digeser per tes.
 */
const DEC_15 = "2026-12-15T16:30:00.000Z"; // 23.30 WIB, 15 Desember
const DEC_16 = "2026-12-15T17:00:00.000Z"; // 00.00 WIB, 16 Desember
const FEB_1 = "2027-01-31T17:00:00.000Z"; // 00.00 WIB, 1 Februari

const uuid = (group: number, n: number) =>
  `3000000${group}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const period = (n: number, year: number, month: number) => ({
  id: uuid(1, n),
  year,
  month,
  created_at: "2026-01-01T00:00:00Z",
});
const nov = period(1, 2026, 11);
const dec = period(2, 2026, 12);
const jan = period(3, 2027, 1);
const feb = period(4, 2027, 2);
let periods = [nov, dec, jan, feb];

const solusi = {
  id: "solusi",
  name: "Ketepatan Solusi",
  service_type: "chat",
  category: "critical",
  bobot: 1,
};
const agent = {
  id: uuid(2, 1),
  nama: "Alfa Contoh",
  tim: "Tim Chat",
  batch_name: "Batch A",
  jabatan: "Agent",
  foto_url: null,
  photo_frame: null,
};

/** Dua tiket fatal pada satu periode: skor jauh di bawah 95. */
const lowIn = (p: typeof nov) =>
  [1, 2].map((ticket) => ({
    id: uuid(3, p.year * 1000 + p.month * 10 + ticket),
    peserta_id: agent.id,
    period_id: p.id,
    tahun: p.year,
    service_type: "chat",
    indicator_id: solusi.id,
    rule_indicator_id: null,
    no_tiket: `T-${p.year}-${p.month}-${ticket}`,
    nilai: 0,
    created_at: `2026-11-01T00:00:0${ticket}Z`,
    tanggal_layanan: null,
    ketidaksesuaian: "Salah jawaban",
    is_countable: true,
    is_phantom_padding: false,
    profiler_peserta: agent,
  }));
let rows = [...lowIn(nov), ...lowIn(dec)];

const session = (n: number, title: string, date: string) => ({
  id: uuid(4, n),
  program_code: "ketik",
  title,
  service_type: "chat",
  start_date: date,
  end_date: date,
  tna_plans: null,
  efek_participants: [{ peserta_id: agent.id, profiler_peserta: agent }],
});
const sessions = [
  session(1, "Kelas 20 Desember", "2026-12-20"),
  session(2, "Kelas 10 November", "2026-11-10"),
];

let database: Server;
let app: Hono;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const matches = (key: string, value: string) =>
      url.searchParams.getAll(key).every((f) => {
        if (f.startsWith("eq.")) return value === f.slice(3);
        if (f.startsWith("gte.")) return value >= f.slice(4);
        if (f.startsWith("gt.")) return value > f.slice(3);
        if (f.startsWith("lt.")) return value < f.slice(3);
        if (f.startsWith("in.("))
          return f.slice(4, -1).replaceAll('"', "").split(",").includes(value);
        return true;
      });
    const tables: Record<string, () => unknown> = {
      // Skema TNA menolak kolom yang tidak diminta, jadi hormati `select`.
      qa_periods: () =>
        url.searchParams.get("select") === "id,month,year"
          ? periods.map(({ id, month, year }) => ({ id, month, year }))
          : periods,
      qa_indicators: () => [solusi],
      qa_temuan: () =>
        rows.filter(
          (r) =>
            matches("id", r.id) &&
            matches("tahun", String(r.tahun)) &&
            matches("period_id", r.period_id) &&
            matches("service_type", r.service_type),
        ),
      profiler_peserta: () => [agent],
      efek_sessions: () => sessions,
      efek_programs: () => [
        {
          code: "ketik",
          name: "KETIK",
          default_service_type: "chat",
          sort_order: 1,
        },
      ],
      "rpc/get_qa_temuan_year_version": () => 1,
    };
    const read = tables[url.pathname.replace("/rest/v1/", "")];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(read ? read() : []));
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
  const root = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  root.use("*", async (c, next) => {
    c.set("user", { id: uuid(9, 1) });
    c.set("profile", { role: "trainer", status: "active" });
    c.set("token", "e2e-only");
    await next();
  });
  const { tna } = await import("../../api/src/routes/tna");
  const { home } = await import("../../api/src/routes/home");
  const { sidakDashboard } = await import(
    "../../api/src/routes/sidak/dashboard"
  );
  root.route("/sidak", sidakDashboard as unknown as Hono);
  root.route("/tna", tna as unknown as Hono);
  root.route("/home", home as unknown as Hono);
  app = root as unknown as Hono;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

/** GET pada jam `at`, tanpa cache referensi dari tes sebelumnya. */
async function get<T>(at: string, path: string): Promise<T> {
  await resetSidakReferenceCache();
  return withShiftedClock(at, async () => {
    const response = await app.request(path);
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(200);
    return body.data as T;
  });
}

const attention = async (at: string, kind: string) =>
  (await get<HomeAttentionResponse>(at, "/home/attention")).items.find(
    (item) => item.kind === kind,
  );

test("TNA kelas: Desember selesai dan jadi bawaan sejak 16 Desember", async () => {
  const at = async (iso: string) => {
    const options = await get<TnaPeriodOption[]>(iso, "/tna/periods");
    return {
      status: Object.fromEntries(
        options.map((o) => [`${o.year}-${o.month}`, o.status]),
      ),
      default: options.find((o) => o.is_default)?.id,
    };
  };
  expect(await at(DEC_15)).toEqual({
    status: {
      "2026-11": "selesai",
      "2026-12": "berjalan",
      "2027-1": "berjalan",
      "2027-2": "berjalan",
    },
    default: nov.id,
  });
  expect(await at(DEC_16)).toEqual({
    status: {
      "2026-11": "selesai",
      "2026-12": "selesai",
      "2027-1": "berjalan",
      "2027-2": "berjalan",
    },
    default: dec.id,
  });
  expect((await at(FEB_1)).default).toBe(jan.id);
});

test("EFEK: Desember dihitung sejak 16 Desember, dan kelas 20 Desember masuk periode Januari", async () => {
  const report = (iso: string) =>
    get<EfekReport>(iso, "/tna/efek/report?window=3");
  const before = await report(DEC_15);
  expect(before.data_until).toEqual({ year: 2026, month: 11 });
  const find = (r: EfekReport, n: number) =>
    r.sessions.find((s) => s.id === sessions[n]!.id);
  expect(find(before, 1)).toMatchObject({ status: "menunggu" });

  const after = await report(DEC_16);
  expect(after.data_until).toEqual({ year: 2026, month: 12 });
  expect(find(after, 1)).toMatchObject({
    status: "sebagian",
    months_after_closed: 1,
    first_after: { year: 2026, month: 12 },
  });
  // Periode Januari memuat kelasnya, jadi hasilnya mulai diukur di Februari.
  expect(find(after, 0)).toMatchObject({
    status: "menunggu",
    first_after: { year: 2027, month: 2 },
  });
  expect(find(await report(FEB_1), 0)).toMatchObject({ status: "menunggu" });
});

test("Beranda: periode yang belum dibuat adalah Januari sejak 16 Desember", async () => {
  periods = [nov, dec];
  try {
    expect(await attention(DEC_15, "qa_period_missing")).toBeUndefined();
    expect(await attention(DEC_16, "qa_period_missing")).toMatchObject({
      period: { year: 2027, month: 1 },
    });
  } finally {
    periods = [nov, dec, jan, feb];
  }
});

test("Beranda: agen di bawah target memakai audit terbaru, juga di pergantian tahun", async () => {
  // Januari belum punya audit: tetap memakai Desember, juga setelah 1 Januari.
  for (const at of [DEC_16, "2027-01-04T03:00:00.000Z"])
    expect(await attention(at, "agents_below_target"), at).toMatchObject({
      count: 1,
      period: { year: 2026, month: 12 },
    });
  rows = [...rows, ...lowIn(jan)];
  expect(await attention(DEC_16, "agents_below_target")).toMatchObject({
    count: 1,
    period: { year: 2027, month: 1 },
  });
});

test("Dashboard SIDAK: Kesimpulan membandingkan periode yang sudah selesai", async () => {
  const oct = period(5, 2026, 10);
  const saved = { periods, rows };
  // Oktober 2 temuan, November 1, Desember 2.
  periods = [oct, nov, dec];
  rows = [...lowIn(oct), ...lowIn(nov).slice(0, 1), ...lowIn(dec)];
  const insights = async (at: string, extra = "") =>
    (
      await get<DashboardData>(
        at,
        `/sidak/dashboard?year=2026&service_type=chat${extra}`,
      )
    ).insights;
  try {
    // 15 Desember: Desember belum penuh, jadi tidak ikut dinilai.
    const running = await insights(DEC_15);
    expect(running).toMatchObject({
      latestLabel: "Nov 26",
      previousLabel: "Okt 26",
      what: { headline: "Temuan turun 50% dari Okt 26", tone: "good" },
      runningPeriod: { label: "Des 26", total: 2 },
      parameterChanges: [{ latestCount: 1, change: -1 }],
    });
    expect(running!.soWhat.text).toContain("di Nov 26");

    // 16 Desember: Desember selesai dan ikut dinilai.
    expect(await insights(DEC_16)).toMatchObject({
      latestLabel: "Des 26",
      previousLabel: "Nov 26",
      what: { headline: "Temuan naik 100% dari Nov 26", tone: "bad" },
      runningPeriod: null,
    });

    // Hanya periode berjalan yang dipilih: tidak ada yang bisa dinilai.
    expect(
      await insights(DEC_15, "&startMonth=12&endMonth=12"),
    ).toMatchObject({
      latestLabel: null,
      what: {
        headline: "Belum ada pembanding",
        text: "Perbandingan muncul setelah dua periode selesai.",
        tone: "neutral",
      },
      runningPeriod: { label: "Des 26", total: 2 },
    });
  } finally {
    ({ periods, rows } = saved);
  }
});
