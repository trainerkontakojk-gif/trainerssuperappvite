import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import {
  getSidakOpenPeriod,
  type TnaAgentPriority,
  type TnaAgentPriorityDetail,
  type TnaAgentPriorityList,
  type TnaCoachingChanges,
} from "@trainers/types";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * `GET /tna/agents*` (plans/markdown/tna-prioritas-agen.md). Backend nyata
 * in-process dengan Supabase tiruan di loopback, tanpa database. Periode
 * dihitung mundur dari periode SIDAK yang sedang berjalan, jadi hasilnya tidak
 * bergantung pada tanggal tes dijalankan.
 */

const open = getSidakOpenPeriod();
const openIndex = open.year * 12 + open.month - 1;
const monthAt = (back: number) => {
  const index = openIndex - back;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};
const uuid = (group: number, n: number) =>
  `2000000${group}-0000-4000-8000-${String(n).padStart(12, "0")}`;
// back 0 = periode berjalan, 1 = periode terakhir yang ditutup.
const periods = Array.from({ length: 20 }, (_, back) => ({
  id: uuid(1, back + 1),
  ...monthAt(back),
  created_at: "2025-01-01T00:00:00Z",
}));

const indicator = (
  id: string,
  name: string,
  service_type: string,
  category: string,
) => ({ id, name, service_type, category, bobot: 1 });
const solusi = indicator("solusi", "Ketepatan Solusi", "chat", "critical");
const proper = indicator("proper", "Proper Input: Kategori", "chat", "critical");
const tulis = indicator("tulis", "Ketelitian Menulis", "chat", "non_critical");
const email = indicator("email", "Nama Konsumen", "email", "critical");

const names = [
  "Alfa Contoh",
  "Beta Contoh",
  "Gama Contoh",
  "Delta Contoh",
  "Eka Contoh",
  "Fani Contoh",
  "Gita Contoh",
  "Hadi Contoh",
  "Indra Contoh",
  "Joni Contoh",
  "Kiki Contoh",
];
const agents = names.map((nama, i) => ({
  id: uuid(2, i + 1),
  nama,
  tim: "Tim Chat",
  batch_name: "Batch A",
  jabatan: "Agent",
  foto_url: null as string | null,
  photo_frame: null,
}));
const [alfa, beta, gama, delta, eka, fani, gita, hadi, indra, joni, kiki] = agents;
// Foto disimpan sebagai alamat bucket: proyek lama, proyek sekarang (diisi di
// beforeAll setelah port diketahui), dan file yang sudah tidak ada.
const LEGACY_ORIGIN = "https://kkeiiwyyefaofljippnj.supabase.co";
const PUBLIC_PHOTOS = "/storage/v1/object/public/profiler-foto";
const SIGNED_PHOTOS = "/storage/v1/object/sign/profiler-foto";
alfa!.foto_url = `${LEGACY_ORIGIN}${PUBLIC_PHOTOS}/alfa/foto.jpg`;
let origin = "";
const staff = {
  ...agents[0]!,
  id: uuid(2, 99),
  nama: "Staf QA",
  tim: "QA",
  batch_name: "Tim QA",
  jabatan: "qa",
};

let seq = 0;
const row = (
  agent: { id: string } | undefined,
  back: number,
  ind: { id: string; service_type: string },
  nilai: number,
  ticket: number,
) => ({
  id: uuid(3, ++seq),
  peserta_id: agent!.id,
  period_id: periods[back]!.id,
  tahun: periods[back]!.year,
  service_type: ind.service_type,
  indicator_id: ind.id,
  rule_indicator_id: null,
  no_tiket: `T-${agent!.id.slice(-2)}-${back}-${ticket}`,
  nilai,
  created_at: `2025-01-01T00:00:0${ticket}Z`,
  tanggal_layanan: null,
  jam_layanan: ticket === 1 ? "10:42:00" : null,
  ketidaksesuaian: nilai < 3 ? "Salah jawaban tentang iDeb" : null,
  sebaiknya: nilai < 3 ? "Periksa ketentuan lebih dulu" : null,
  is_countable: nilai < 3,
  is_phantom_padding: false,
});
type Agent = { id: string } | undefined;
/** Dua tiket fatal: 3 sesi bersih + 2 sesi rendah, jadi skor bulan < 95. */
const low = (a: Agent, back: number, ind = solusi) => [
  row(a, back, ind, 0, 1),
  row(a, back, ind, 0, 2),
];
const good = (a: Agent, back: number, ind = solusi) => [row(a, back, ind, 3, 1)];
/** Satu temuan ringan: skor tetap di atas 95. */
const small = (a: Agent, back: number) => [row(a, back, tulis, 2, 1)];
const span = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const rows = [
  // Alfa: rendah di semua periode, termasuk yang berjalan (diabaikan).
  ...span(0, 16).flatMap((b) => low(alfa, b)),
  // Beta: hanya Proper Input yang menurunkan skor; dulu selalu baik.
  ...span(1, 3).flatMap((b) => low(beta, b, proper)),
  ...span(1, 3).flatMap((b) => small(beta, b)),
  ...span(4, 15).flatMap((b) => good(beta, b)),
  // Gama: satu dari tiga bulan rendah.
  ...low(gama, 2),
  ...[1, 3, 4, 5, 6].flatMap((b) => good(gama, b)),
  // Delta: skor aman, parameter yang sama salah tiga bulan berturut-turut.
  ...span(1, 8).flatMap((b) => small(delta, b)),
  // Eka: Proper Input berulang saja bukan alasan perbaikan.
  ...span(1, 8).flatMap((b) => [row(eka, b, { ...proper }, 2, 1)]),
  // Fani: baru dua bulan.
  ...span(1, 2).flatMap((b) => low(fani, b)),
  // Gita: Coaching pada periode sebelumnya, sekarang tinggal satu bulan rendah.
  ...span(3, 6).flatMap((b) => low(gita, b)),
  ...span(1, 2).flatMap((b) => good(gita, b)),
  // Hadi: Coaching di Chat, lalu pindah ke Email.
  ...span(2, 6).flatMap((b) => low(hadi, b)),
  ...good(hadi, 1, email),
  // Kiki: bulan rendah keduanya baru di periode terakhir.
  ...span(1, 2).flatMap((b) => low(kiki, b)),
  ...span(3, 8).flatMap((b) => good(kiki, b)),
  // Indra: resign. Joni: tidak diaudit di periode terakhir.
  ...span(1, 6).flatMap((b) => low(indra, b)),
  ...span(2, 6).flatMap((b) => low(joni, b)),
  ...span(1, 6).flatMap((b) => low(staff, b)),
];

let database: Server;
let app: Hono;
let role = "trainer";

const json = async <T>(path: string) => {
  const response = await app.request(path);
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body.data as T;
};

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "POST" && url.pathname === SIGNED_PHOTOS) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { paths } = JSON.parse(body) as { paths: string[] };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify(
          paths.map((path) =>
            path.startsWith("hilang/")
              ? { path, error: "Object not found", signedURL: null }
              : {
                  path,
                  error: null,
                  signedURL: `/object/sign/profiler-foto/${path}?token=e2e`,
                },
          ),
        ),
      );
      return;
    }
    const param = (key: string) => url.searchParams.getAll(key);
    const matches = (value: string, filters: string[]) =>
      filters.every((f) => {
        if (f.startsWith("eq.")) return value === f.slice(3);
        if (f.startsWith("gte.")) return value >= f.slice(4);
        if (f.startsWith("gt.")) return value > f.slice(3);
        if (f.startsWith("lt.")) return value < f.slice(3);
        if (f.startsWith("in.("))
          return f.slice(4, -1).replaceAll('"', "").split(",").includes(value);
        return true;
      });
    let data: unknown;
    switch (url.pathname) {
      case "/rest/v1/qa_periods":
        data = periods;
        break;
      case "/rest/v1/qa_indicators":
        data = [solusi, proper, tulis, email];
        break;
      case "/rest/v1/qa_temuan":
        data = rows.filter(
          (r) =>
            matches(r.id, param("id")) &&
            matches(String(r.tahun), param("tahun")) &&
            matches(r.peserta_id, param("peserta_id")) &&
            matches(r.period_id, param("period_id")) &&
            matches(r.service_type, param("service_type")),
        );
        break;
      case "/rest/v1/profiler_peserta":
        data = param("id").length
          ? [{ akun_id: null }]
          : [...agents, staff];
        if (req.headers.accept?.includes("vnd.pgrst.object"))
          data = { akun_id: null };
        break;
      case "/rest/v1/profiler_resignations":
        data = [
          {
            peserta_id: indra!.id,
            last_working_date: `${periods[1]!.year}-${String(periods[1]!.month).padStart(2, "0")}-05`,
          },
        ];
        break;
      case "/rest/v1/efek_participants":
        data = [
          {
            efek_sessions: {
              id: uuid(4, 1),
              program_code: "ketik",
              title: "Level Up",
              start_date: `${periods[4]!.year}-${String(periods[4]!.month).padStart(2, "0")}-10`,
              end_date: `${periods[4]!.year}-${String(periods[4]!.month).padStart(2, "0")}-11`,
              efek_programs: { name: "KETIK" },
            },
          },
        ];
        break;
      case "/rest/v1/rpc/get_qa_temuan_year_version":
        data = 1;
        break;
      case "/rest/v1/qa_service_rule_versions":
      case "/rest/v1/qa_service_weights":
      case "/rest/v1/sidak_scoring_policy":
        data = [];
        break;
      default:
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: `Unexpected: ${url.pathname}` }));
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
  origin = `http://127.0.0.1:${address.port}`;
  beta!.foto_url = `${origin}${PUBLIC_PHOTOS}/beta/foto.jpg`;
  gama!.foto_url = `${origin}${PUBLIC_PHOTOS}/hilang/foto.jpg`;
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: origin,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  const { tna } = await import("../../api/src/routes/tna");
  const root = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  root.use("*", async (c, next) => {
    c.set("user", { id: uuid(9, 1) });
    c.set("profile", { role, status: "active" });
    c.set("token", "e2e-only");
    await next();
  });
  root.route("/tna", tna as unknown as Hono);
  const { home } = await import("../../api/src/routes/home");
  root.route("/home", home as unknown as Hono);
  app = root as unknown as Hono;
});

test.beforeEach(() => {
  role = "trainer";
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

test("daftar menempatkan tiap agen di kategori pertama yang cocok", async () => {
  const list = await json<TnaAgentPriorityList>("/tna/agents");
  expect(list.period).toEqual(monthAt(1));
  expect(list.target).toBe(95);
  const by = new Map(list.agents.map((a) => [a.peserta_id, a]));
  const of = (a: Agent) => by.get(a!.id) as TnaAgentPriority;

  expect(of(alfa)).toMatchObject({
    category: "coaching",
    pattern: "berulang",
    proper_input_driven: false,
    history_months: 12,
    history_low_months: 12,
    focus: { name: "Ketepatan Solusi", months: 3, findings: 6 },
  });
  expect(of(alfa).months.map(({ year, month }) => ({ year, month }))).toEqual([
    monthAt(3),
    monthAt(2),
    monthAt(1),
  ]);
  // Proper Input menurunkan skor, tetapi fokusnya parameter lain.
  expect(of(beta)).toMatchObject({
    category: "coaching",
    pattern: "baru_turun",
    proper_input_driven: true,
    focus: { name: "Ketelitian Menulis", months: 3, findings: 3 },
  });
  expect(of(gama).category).toBe("pantau");
  expect(of(delta)).toMatchObject({
    category: "perbaiki",
    focus: { name: "Ketelitian Menulis", months: 3 },
  });
  expect(of(eka).category).toBe("pertahankan");
  expect(of(fani)).toMatchObject({ category: "data_kurang", mean: null });
  expect(of(gita)).toMatchObject({
    category: "pantau",
    recently_improved: true,
  });
  expect(of(hadi)).toMatchObject({
    category: "data_kurang",
    service_type: "email",
  });
  // Resign, tidak diaudit di periode terakhir, dan staf tidak ikut.
  for (const absent of [indra, joni, staff]) expect(of(absent)).toBeUndefined();
  // Yang bukan karena Proper Input didahulukan.
  expect(list.agents.slice(0, 3).map((a) => a.peserta_id)).toEqual([
    alfa!.id,
    kiki!.id,
    beta!.id,
  ]);
});

test("foto agen dikirim sebagai link sementara dari bucket privat", async () => {
  const response = await app.request("/tna/agents");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const { data } = (await response.json()) as { data: TnaAgentPriorityList };
  const photo = new Map(data.agents.map((a) => [a.peserta_id, a.foto_url]));
  const signed = (path: string) => `${origin}${SIGNED_PHOTOS}/${path}?token=e2e`;
  expect(photo.get(alfa!.id)).toBe(signed("alfa/foto.jpg"));
  expect(photo.get(beta!.id)).toBe(signed("beta/foto.jpg"));
  // File hilang atau tanpa foto: inisial, bukan link yang pasti gagal.
  expect(photo.get(gama!.id)).toBeNull();
  expect(photo.get(delta!.id)).toBeNull();

  const detail = await app.request(`/tna/agents/${beta!.id}`);
  expect(detail.headers.get("cache-control")).toBe("private, no-store");
  const body = (await detail.json()) as { data: TnaAgentPriorityDetail };
  expect(body.data.agent.foto_url).toBe(signed("beta/foto.jpg"));
});

test("detail memuat riwayat, tanda perubahan, parameter, dan tiket", async () => {
  const d = await json<TnaAgentPriorityDetail>(`/tna/agents/${beta!.id}`);
  expect(d.agent.category).toBe("coaching");
  expect(d.history.at(-1)).toMatchObject(monthAt(1));
  expect(d.coaching_since).toEqual(monthAt(2));
  expect(d.parameters).toEqual([
    { name: "Ketelitian Menulis", proper_input: false, findings: [1, 1, 1] },
    { name: "Proper Input: Kategori", proper_input: true, findings: [2, 2, 2] },
  ]);
  expect(d.tickets).toHaveLength(9);
  expect(d.tickets[0]).toMatchObject({
    ...monthAt(1),
    cluster_id: "salah_jawaban",
    ketidaksesuaian: "Salah jawaban tentang iDeb",
    sebaiknya: "Periksa ketentuan lebih dulu",
  });
  expect(d.patterns).toEqual([
    expect.objectContaining({ cluster_id: "salah_jawaban", findings: 9 }),
  ]);
  expect(d.trainings).toEqual([
    expect.objectContaining({ program_name: "KETIK", score_before: 100 }),
  ]);
  expect(d.trainings[0]!.score_after).toBeLessThan(95);
  expect(d.account_linked).toBe(false);
});

test("perubahan daftar coaching menyebut siapa masuk, keluar, dan alasannya", async () => {
  const c = await json<TnaCoachingChanges>("/tna/agents/coaching-changes");
  expect(c.period).toEqual(monthAt(1));
  expect(c.previous).toEqual(monthAt(2));
  expect(c.history).toHaveLength(6);
  expect(c.history.at(-1)).toEqual({ ...monthAt(1), count: 3 });
  // Sebelumnya: Alfa, Beta, Gita, Hadi, Indra, Joni.
  expect(c.history.at(-2)).toEqual({ ...monthAt(2), count: 6 });
  expect(c.entered).toEqual([
    expect.objectContaining({ nama: "Kiki Contoh", low_months: 2 }),
  ]);
  expect(
    Object.fromEntries(c.left.map((x) => [x.nama, [x.reason, x.category]])),
  ).toEqual({
    "Gita Contoh": ["membaik", "pantau"],
    "Hadi Contoh": ["pindah_layanan", "data_kurang"],
    "Indra Contoh": ["resign", null],
    "Joni Contoh": ["tidak_diaudit", null],
  });
});

test("dashboard utama memberi tahu perubahan daftar coaching, kecuali ke leader", async () => {
  type Home = { items: { kind: string }[] };
  const find = (d: Home) => d.items.find((i) => i.kind === "coaching_changes");
  expect(find(await json<Home>("/home/attention"))).toEqual({
    kind: "coaching_changes",
    count: 5,
    scope: "all",
    period: monthAt(1),
    coaching: {
      total: 3,
      previousTotal: 6,
      entered: { count: 1, names: ["Kiki Contoh"] },
      left: {
        count: 4,
        names: ["Gita Contoh", "Hadi Contoh", "Indra Contoh"],
      },
    },
  });
  role = "leader";
  expect(find(await json<Home>("/home/attention"))).toBeUndefined();
});

test("agen di luar daftar 404, id salah 400, dan leader ditolak", async () => {
  expect((await app.request(`/tna/agents/${joni!.id}`)).status).toBe(404);
  expect((await app.request("/tna/agents/bukan-id")).status).toBe(400);
  role = "leader";
  for (const path of [
    "/tna/agents",
    "/tna/agents/coaching-changes",
    `/tna/agents/${alfa!.id}`,
  ])
    expect((await app.request(path)).status, path).toBe(403);
});
