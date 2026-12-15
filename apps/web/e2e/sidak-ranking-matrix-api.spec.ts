import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * `GET /sidak/ranking` — data matriks agen (plans/markdown/sidak-matriks-agen.md).
 *
 * Backend nyata in-process dengan Supabase tiruan di loopback (tanpa database).
 * Tiap agen membawa jumlah sesi audit dan temuan per parameter; respons
 * membawa daftar parameter yang punya temuan, terbanyak dulu.
 */

const year = 2026;
const actorId = "20000000-0000-4000-8000-000000000001";
const agentA = {
  id: "20000000-0000-4000-8000-00000000000a",
  nama: "Agen Alfa",
  tim: "Tim Call",
  jabatan: "Agent",
};
const agentB = {
  id: "20000000-0000-4000-8000-00000000000b",
  nama: "Agen Beta",
  tim: "Tim Call",
  jabatan: "Agent",
};
// Staf QA yang pernah diaudit di layanan ini: bukan agen CCA/CCAS/CSO.
const staffQa = {
  id: "20000000-0000-4000-8000-00000000000c",
  nama: "Staf QA",
  tim: "QA",
  batch_name: "Tim QA",
  jabatan: "qa",
};
const verifikasi = {
  id: "verif",
  name: "Verifikasi data",
  service_type: "call",
  category: "critical",
  bobot: 1,
};
const salam = {
  id: "salam",
  name: "Salam",
  service_type: "call",
  category: "non_critical",
  bobot: 1,
};
const period = {
  id: "p-2026-3",
  year,
  month: 3,
  created_at: "2026-03-01T00:00:00Z",
};

let seq = 0;
const row = (
  agent: typeof agentA | typeof staffQa,
  indicatorId: string,
  noTiket: string,
  nilai: number,
) => ({
  id: `20000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  peserta_id: agent.id,
  period_id: period.id,
  tahun: year,
  service_type: "call",
  indicator_id: indicatorId,
  no_tiket: noTiket,
  nilai,
  is_countable: nilai < 3,
  is_phantom_padding: false,
  profiler_peserta: agent,
});
const rows = [
  // Alfa: 3 sesi (T1, T2, T3), 3 temuan: Verifikasi 1, Salam 2.
  row(agentA, verifikasi.id, "T1", 0),
  row(agentA, salam.id, "T1", 0),
  row(agentA, salam.id, "T2", 0),
  row(agentA, salam.id, "T3", 3), // sesuai: sesi dihitung, bukan temuan
  // Beta: 1 sesi, 1 temuan Salam.
  row(agentB, salam.id, "T9", 0),
  // Staf QA: 1 sesi, 1 temuan Verifikasi — tidak ikut ranking.
  row(staffQa, verifikasi.id, "T5", 0),
];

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
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let data: unknown;
    switch (url.pathname) {
      case "/rest/v1/qa_periods":
        data = [period];
        break;
      case "/rest/v1/qa_indicators":
        data = [verifikasi, salam];
        break;
      case "/rest/v1/qa_temuan": {
        const fromId =
          url.searchParams
            .getAll("id")
            .find((v) => v.startsWith("gte."))
            ?.slice(4) ?? "";
        const beforeId =
          url.searchParams
            .getAll("id")
            .find((v) => v.startsWith("lt."))
            ?.slice(3) ?? "z";
        const offset = Number(
          req.headers["range"]?.toString().split("-")[0] ?? 0,
        );
        const matched = rows.filter((r) => r.id >= fromId && r.id < beforeId);
        data = offset > 0 ? [] : matched;
        break;
      }
      case "/rest/v1/profiler_peserta":
        data = url.searchParams.has("deleted_at") ? [] : [agentA, agentB, staffQa];
        break;
      case "/rest/v1/rpc/get_qa_temuan_year_version":
        data = 1;
        break;
      case "/rest/v1/qa_service_rule_versions":
      case "/rest/v1/qa_service_weights":
      // Tanpa baris pengaturan: pemilihan sesi SIDAK memakai bawaan.
      case "/rest/v1/sidak_scoring_policy":
      case "/rest/v1/profiler_folders":
      case "/rest/v1/profiler_years":
        data = [];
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

test("ranking membawa sesi audit dan temuan per parameter tiap agen", async () => {
  const response = await app.request(
    `/sidak/ranking?period=range&startMonth=1&endMonth=12&service_type=call&year=${year}&folder=ALL`,
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);

  const byId = new Map(
    body.data.rankings.map((agent: { agentId: string }) => [
      agent.agentId,
      agent,
    ]),
  );
  expect(byId.get(agentA.id)).toMatchObject({
    defects: 3,
    sessions: 3,
    parameterFindings: { "Verifikasi data": 1, Salam: 2 },
  });
  expect(byId.get(agentB.id)).toMatchObject({
    defects: 1,
    sessions: 1,
    parameterFindings: { Salam: 1 },
  });
  expect(body.data.parameters).toEqual([
    { name: "Salam", category: "non_critical" },
    { name: "Verifikasi data", category: "critical" },
  ]);
});

test("ranking dan matriks hanya memuat agen, bukan staf yang pernah diaudit", async () => {
  const response = await app.request(
    `/sidak/ranking?period=range&startMonth=1&endMonth=12&service_type=call&year=${year}&folder=ALL`,
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);

  const ids = body.data.rankings.map((agent: { agentId: string }) => agent.agentId);
  expect(ids).toHaveLength(2);
  expect(ids).toEqual(expect.arrayContaining([agentA.id, agentB.id]));
  expect(ids).not.toContain(staffQa.id);
});
