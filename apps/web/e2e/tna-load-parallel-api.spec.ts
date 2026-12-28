import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import {
  getSidakOpenPeriod,
  type EfekReport,
  type TnaAgentPriorityList,
  type TnaParametersResponse,
  type TnaPeriodOption,
} from "@trainers/types";
import { Hono } from "hono";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * Halaman TNA membaca aturan skor dan temuan bersamaan, bukan satu per satu
 * (plans/markdown/tna-muat-cepat.md). Backend nyata in-process; Supabase tiruan
 * menahan setiap jawaban sebentar dan mencatat berapa bacaan yang berjalan
 * bersamaan, jadi tes tidak bergantung pada kecepatan mesin.
 */

const HOLD_MS = 40;
const open = getSidakOpenPeriod();
const openIndex = open.year * 12 + open.month - 1;
const uuid = (group: number, n: number) =>
  `5000000${group}-0000-4000-8000-${String(n).padStart(12, "0")}`;
// back 0 = periode berjalan, 1 = periode terakhir yang ditutup.
const periods = Array.from({ length: 8 }, (_, back) => ({
  id: uuid(1, back + 1),
  year: Math.floor((openIndex - back) / 12),
  month: ((openIndex - back) % 12) + 1,
}));
const services = ["call", "chat", "email", "cso"];
const versions = services.flatMap((service_type, s) =>
  [6, 3].map((back, v) => ({
    id: uuid(5, s * 2 + v + 1),
    service_type,
    effective_period_id: periods[back]!.id,
    critical_weight: 0.5,
    non_critical_weight: 0.5,
    scoring_mode: "weighted",
    version_number: v + 1,
    created_at: "2025-01-01T00:00:00Z",
    status: "published",
    qa_periods: periods[back]!,
  })),
);
const people = Array.from({ length: 3 }, (_, i) => ({
  id: uuid(2, i + 1),
  nama: `Agen ${i + 1}`,
  tim: "Tim A",
  batch_name: "Batch A",
  jabatan: "Agent",
  foto_url: null,
  photo_frame: null,
}));
const indicatorOf = (service: string) => uuid(6, services.indexOf(service) + 1);

// Periode 3 tidak punya audit di layanan mana pun: pembanding melewatinya.
let seq = 0;
const rows = services.flatMap((service_type) =>
  [1, 2, 4, 5, 6].flatMap((back) =>
    people.map((person) => ({
      id: uuid(3, ++seq),
      peserta_id: person.id,
      period_id: periods[back]!.id,
      tahun: periods[back]!.year,
      service_type,
      indicator_id: indicatorOf(service_type),
      rule_indicator_id:
        service_type === "chat" ? uuid(7, 2 * services.indexOf("chat") + 1) : null,
      rule_version_id: null,
      no_tiket: `T-${seq}`,
      nilai: 0,
      created_at: "2025-01-01T00:00:00Z",
      tanggal_layanan: null,
      ketidaksesuaian: "Salah jawaban",
      sebaiknya: null,
      is_countable: true,
      is_phantom_padding: false,
      profiler_peserta: person,
    })),
  ),
);
const day = (back: number) =>
  `${periods[back]!.year}-${String(periods[back]!.month).padStart(2, "0")}-05`;
const sessions = services.map((service_type, i) => ({
  id: uuid(4, i + 1),
  program_code: "ketik",
  title: `Kelas ${service_type}`,
  service_type,
  start_date: day(4),
  end_date: day(4),
  tna_plans: null,
  efek_participants: [
    { peserta_id: people[0]!.id, profiler_peserta: people[0]! },
  ],
}));

let database: Server;
let app: Hono;
/** Bacaan terbanyak yang berjalan bersamaan per tabel. */
const running = new Map<string, number>();
const peak = new Map<string, number>();
const reads = new Map<string, number>();
/** Nama parameter dibaca dari dua tabel; puncak gabungan keduanya. */
const metadataTables = ["qa_indicators", "qa_service_rule_indicators"];
let metadataPeak = 0;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const table = url.pathname.replace("/rest/v1/", "");
    const now = (running.get(table) ?? 0) + 1;
    running.set(table, now);
    peak.set(table, Math.max(peak.get(table) ?? 0, now));
    reads.set(table, (reads.get(table) ?? 0) + 1);
    metadataPeak = Math.max(
      metadataPeak,
      metadataTables.reduce((sum, t) => sum + (running.get(t) ?? 0), 0),
    );
    await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    running.set(table, running.get(table)! - 1);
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
      qa_periods: () => periods,
      qa_indicators: () =>
        services.map((service_type) => ({
          id: indicatorOf(service_type),
          name: `Parameter ${service_type}`,
          service_type,
          category: "critical",
          bobot: 1,
        })),
      qa_temuan: () =>
        rows.filter((r) =>
          (["id", "tahun", "period_id", "service_type"] as const).every((key) =>
            matches(key, String(r[key])),
          ),
        ),
      qa_service_rule_versions: () =>
        versions.filter((v) => matches("service_type", v.service_type)),
      qa_service_rule_indicators: () =>
        versions
          .filter((v) => matches("rule_version_id", v.id))
          .map((v) => ({
            id: v.id.replace(/^5/, "7"),
            legacy_indicator_id: indicatorOf(v.service_type),
            service_type: v.service_type,
            name: `Parameter ${v.service_type}`,
            category: "critical",
            bobot: 1,
          })),
      profiler_peserta: () => people,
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
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(tables[table]?.() ?? []));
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
  const { tna } = await import("../../api/src/routes/tna");
  const root = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  root.use("*", async (c, next) => {
    c.set("user", { id: uuid(9, 1) });
    c.set("profile", { role: "trainer", status: "active" });
    c.set("token", "e2e-only");
    await next();
  });
  root.route("/tna", tna as unknown as Hono);
  app = root as unknown as Hono;
});

test.beforeEach(async () => {
  await resetSidakReferenceCache();
  peak.clear();
  reads.clear();
  metadataPeak = 0;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

const json = async <T>(path: string) => {
  const response = await app.request(path);
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body.data as T;
};

test("Prioritas agen membaca aturan skor semua layanan bersamaan", async () => {
  const list = await json<TnaAgentPriorityList>("/tna/agents");
  expect(list.agents).toHaveLength(people.length);
  expect(peak.get("qa_service_rule_versions")).toBe(services.length);
  expect(peak.get("qa_service_rule_indicators")).toBe(versions.length);
});

test("EFEK membaca temuan dan aturan skor semua layanan bersamaan", async () => {
  const report = await json<EfekReport>("/tna/efek/report?window=2");
  expect(report.sessions).toHaveLength(services.length);
  expect(report.sessions.every((s) => s.evaluated === 1)).toBe(true);
  expect(peak.get("qa_temuan")).toBe(services.length);
  expect(peak.get("qa_service_rule_versions")).toBe(services.length);
});

test("Kebutuhan pelatihan membaca periode terpilih dan pembanding bersamaan", async () => {
  const load = (back: number) =>
    json<TnaParametersResponse>(
      `/tna/parameters?service_type=chat&period_id=${periods[back]!.id}&compare_count=2&scope=all`,
    );
  // Periode 3 kosong, jadi pembandingnya tetap periode 2 lalu 4.
  const latest = await load(1);
  expect(latest.compare_period_ids).toEqual([periods[2]!.id, periods[4]!.id]);
  expect(latest.items[0]).toMatchObject({ findings: 3 });
  expect(peak.get("qa_temuan")).toBe(3);

  // Riwayat habis sebelum jumlah pembanding terpenuhi.
  const oldest = await load(5);
  expect(oldest.compare_period_ids).toEqual([periods[6]!.id]);
});

test("Kebutuhan pelatihan memakai ulang daftar periode dan membaca nama parameter bersamaan", async () => {
  const options = await json<TnaPeriodOption[]>("/tna/periods");
  expect(options.map((p) => p.id)).toEqual(periods.map((p) => p.id));
  expect(options.find((p) => p.is_default)?.id).toBe(periods[1]!.id);
  await json<TnaParametersResponse>(
    `/tna/parameters?service_type=chat&period_id=${periods[1]!.id}&compare_count=2&scope=all`,
  );
  expect(reads.get("qa_periods")).toBe(1);
  expect(reads.get("qa_indicators")).toBe(1);
  expect(reads.get("qa_service_rule_indicators")).toBe(1);
  expect(metadataPeak).toBe(2);
});
