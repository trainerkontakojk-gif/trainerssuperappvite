import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { tnaApiRequest } from "./helpers/tnaApi";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

/**
 * Riwayat tim per periode QA (plan `sidak-riwayat-tim.md`).
 *
 * Agen `moved` ada di folder leader A (Tim Call) pada Januari, lalu pindah ke
 * folder leader B (Tim Chat) mulai Februari. Agen `stay` tetap di A.
 * Temuan call: moved 2 di Januari dan 1 di Februari; stay 1 dan 1.
 * Real JWT/Hono/PostgREST, loopback saja.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;

let app: Hono;
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
let year = 0;
const periodIds: Record<1 | 2, string> = { 1: "", 2: "" };
let profilerYearId = "";
let profilerYearCreated = false;
const folders: Record<string, string> = {};
const name = (key: string) => `e2e-rotasi-${key}-${ns}`;
let movedId = "";
let stayId = "";
let leader: Awaited<ReturnType<typeof createUserWithJwt>>;

type Body = Record<string, any>;

async function call(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
): Promise<Body> {
  const response = await tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${trainer.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  expect(response.status, text).toBe(200);
  const parsed = JSON.parse(text);
  expect(parsed.success, text).toBe(true);
  return parsed.data;
}

function unusedPastYear(): number {
  return Number(
    sqlOne(
      env,
      `SELECT candidate
       FROM generate_series(2000, extract(year FROM clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::int - 1) candidate
       WHERE NOT EXISTS (
         SELECT 1 FROM qa_periods WHERE year IN (candidate, candidate - 1)
       )
       ORDER BY candidate DESC
       LIMIT 1;`,
    ),
  );
}

function addFolder(key: string, parent?: string) {
  folders[key] = sqlOne(
    env,
    `INSERT INTO profiler_folders (name, year_id, parent_id) VALUES (${quoted(name(key))}, ${quoted(profilerYearId)}, ${parent ? quoted(folders[parent]!) : "NULL"}) RETURNING id;`,
  );
}

function addAgent(label: string, folder: string, tim: string) {
  return sqlOne(
    env,
    `INSERT INTO profiler_peserta (batch_name, nama, tim, jabatan, nomor_urut)
     VALUES (${quoted(name(folder))}, ${quoted(`${label} ${ns}`)}, ${quoted(tim)}, 'cca', 1) RETURNING id;`,
  );
}

const dashboard = (params: Record<string, string>) =>
  call(
    "GET",
    `/sidak/dashboard?${new URLSearchParams({ service_type: "call", year: String(year), ...params })}`,
  );

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  year = unusedPastYear();
  trainer = await createUserWithJwt(env, "trainer", `rotasi-${ns}`);
  for (const month of [1, 2] as const)
    periodIds[month] = sqlOne(
      env,
      `INSERT INTO qa_periods (month, year) VALUES (${month}, ${year}) RETURNING id;`,
    );
  profilerYearId = runSql(
    env,
    `SELECT id FROM profiler_years WHERE year=${year};`,
  );
  if (!profilerYearId) {
    profilerYearId = sqlOne(
      env,
      `INSERT INTO profiler_years (year, label) VALUES (${year}, 'E2E ${year}') RETURNING id;`,
    );
    profilerYearCreated = true;
  }
  addFolder("call");
  addFolder("chat");
  addFolder("A", "call");
  addFolder("B", "chat");
  movedId = addAgent("Agen Pindah", "B", "Chat");
  stayId = addAgent("Agen Tetap", "A", "Call");

  const indicators = runSql(
    env,
    "SELECT id FROM qa_indicators WHERE service_type='call' AND is_active ORDER BY sort_order, name LIMIT 2;",
  )
    .split("\n")
    .map((value) => value.trim())
    .filter(Boolean);
  expect(indicators).toHaveLength(2);
  const row = (peserta: string, month: 1 | 2, indicator: number, ticket: string) =>
    `(${quoted(peserta)},${quoted(periodIds[month])},${quoted(indicators[indicator]!)},'call',${quoted(`E2E-ROT-${ns}-${ticket}`)},false,0,'rotasi',${year},60,'${year}-0${month}-10')`;
  runSql(
    env,
    `INSERT INTO qa_temuan (peserta_id, period_id, indicator_id, service_type, no_tiket, is_phantom_padding, nilai, ketidaksesuaian, tahun, durasi_detik, tanggal_layanan) VALUES ${[
      row(movedId, 1, 0, "M1"),
      row(movedId, 1, 1, "M1"),
      row(movedId, 2, 0, "M2"),
      row(stayId, 1, 0, "S1"),
      row(stayId, 2, 0, "S2"),
    ].join(",")};`,
  );

  // Leader A: access group on folder A.
  leader = await createUserWithJwt(env, "leader", `rotasi-${ns}`);
  const groupId = sqlOne(
    env,
    `INSERT INTO access_groups (name, scope_type, is_active) VALUES (${quoted(name("grup"))}, 'union', true) RETURNING id;`,
  );
  runSql(
    env,
    `INSERT INTO access_group_items (access_group_id, field_name, field_value, is_active) VALUES (${quoted(groupId)}, 'batch_name', ${quoted(name("A"))}, true);`,
  );
  const requestId = sqlOne(
    env,
    `INSERT INTO leader_access_requests (leader_user_id, module, status) VALUES (${quoted(leader.userId)}, 'sidak', 'approved') RETURNING id;`,
  );
  runSql(
    env,
    `INSERT INTO leader_access_request_groups (request_id, access_group_id) VALUES (${quoted(requestId)}, ${quoted(groupId)});`,
  );

  app = (await import("../../api/src/app")).default as unknown as Hono;
  await resetSidakReferenceCache();
});

test.afterAll(async () => {
  for (const id of [movedId, stayId].filter(Boolean))
    runSql(
      env,
      `DELETE FROM qa_temuan WHERE peserta_id=${quoted(id)};
       DELETE FROM profiler_peserta WHERE id=${quoted(id)};`,
    );
  if (leader)
    runSql(
      env,
      `DELETE FROM leader_access_requests WHERE leader_user_id=${quoted(leader.userId)};`,
    );
  runSql(
    env,
    `DELETE FROM access_groups WHERE name=${quoted(name("grup"))};
     DELETE FROM profiler_folders WHERE name LIKE 'e2e-rotasi-%-${ns}' AND parent_id IS NOT NULL;
     DELETE FROM profiler_folders WHERE name LIKE 'e2e-rotasi-%-${ns}';`,
  );
  if (profilerYearCreated)
    runSql(env, `DELETE FROM profiler_years WHERE id=${quoted(profilerYearId)};`);
  const ids = Object.values(periodIds).filter(Boolean);
  if (ids.length)
    runSql(
      env,
      `DELETE FROM qa_periods WHERE id IN (${ids.map(quoted).join(",")});`,
    );
  for (const user of [trainer, leader].filter(Boolean)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(user.userId);
    expect(error).toBeNull();
  }
});

test("tanpa riwayat, semua periode milik tim terbaru", async () => {
  expect((await dashboard({ folder_ids: folders.B! })).summary.totalDefects).toBe(3);
  expect((await dashboard({ folder_ids: folders.A! })).summary.totalDefects).toBe(2);
});

test("riwayat hanya bisa dibaca backend", () => {
  const grants = runSql(
    env,
    `SELECT grantee || ':' || privilege_type FROM information_schema.role_table_grants
     WHERE table_name='profiler_team_history' AND grantee IN ('anon','authenticated','service_role') ORDER BY 1;`,
  );
  expect(grants).toBe("service_role:SELECT");
});

test.describe("setelah pindah mulai Februari", () => {
  test.beforeAll(async () => {
    runSql(
      env,
      `INSERT INTO profiler_team_history (peserta_id, folder_id, tim, last_year, last_month)
       VALUES (${quoted(movedId)}, ${quoted(folders.A!)}, 'Call', ${year}, 1);`,
    );
    await resetSidakReferenceCache();
  });

  test("dashboard: folder leader dan tim induk memakai tim pada periodenya", async () => {
    const a = await dashboard({ folder_ids: folders.A! });
    expect(a.summary.totalDefects).toBe(4);
    expect(
      a.periodMetrics.map((m: Body) => [m.periodId, m.total]),
    ).toEqual([
      [periodIds[1], 3],
      [periodIds[2], 1],
    ]);
    expect((await dashboard({ folder_ids: folders.call! })).summary.totalDefects).toBe(4);
    expect((await dashboard({ folder_ids: folders.B! })).summary.totalDefects).toBe(1);
    expect((await dashboard({})).summary.totalDefects).toBe(5);
  });

  test("ranking dan heatmap ikut periode temuan", async () => {
    const ranking = await call(
      "GET",
      `/sidak/ranking?${new URLSearchParams({ period: "ytd", service_type: "call", year: String(year), folder: folders.A! })}`,
    );
    expect(
      Object.fromEntries(
        ranking.rankings.map((r: Body) => [r.agentId, [r.defects, r.batch]]),
      ),
    ).toEqual({ [movedId]: [2, name("A")], [stayId]: [2, name("A")] });

    for (const [folder, total] of [["A", 4], ["B", 1], ["chat", 1]] as const) {
      const query = new URLSearchParams({
        year: String(year),
        service_type: "call",
        folder_ids: folders[folder]!,
      });
      const heatmap = await call("GET", `/sidak/heatmap?${query}&mode=agent`);
      expect(heatmap.totalFindings).toBe(total);
      const profile = await call("GET", `/sidak/heatmap/time-profile?${query}`);
      expect(profile.durations.total).toBe(total);
    }
  });

  test("Laporan Manajemen: baris tim dan leader tidak ikut pindah", async () => {
    const data = await call("POST", "/sidak/reports/management", {
      serviceType: "call",
      year,
      startMonth: 1,
      endMonth: 2,
    });
    const teamRows = (batch: string) =>
      Object.fromEntries(
        data.teams
          .filter((r: Body) => r.batchName === batch)
          .map((r: Body) => [
            r.rowType === "month" ? r.month : r.rowType,
            r.findingsCount,
          ]),
      );
    expect(teamRows(name("A"))).toEqual({ 1: 3, 2: 1, quarter: 4, total: 4 });
    expect(teamRows(name("B"))).toEqual({ 1: null, 2: 1, quarter: 1, total: 1 });
    expect(
      data.agents.find((r: Body) => r.agentId === movedId),
    ).toMatchObject({ batchName: name("B"), team: "Chat", findingsCount: 3 });
    expect(
      data.coverage.agents.find((r: Body) => r.agentId === movedId).batchName,
    ).toBe(name("B"));

    const leaderRow = data.leaders.find(
      (r: Body) => r.leaderId === leader.userId,
    );
    expect(leaderRow.agentsInScope).toBe(1);
    expect(
      leaderRow.monthly
        .filter((r: Body) => r.rowType !== "quarter")
        .map((r: Body) => r.findingsCount),
    ).toEqual([3, 1, 4]);
  });

  test("forecast per agen memakai tim periode yang diproyeksikan, dengan riwayat utuh", async () => {
    const forecast = async (folder: string, endMonth: number) => {
      const data = await call("POST", "/sidak/forecast/agents", {
        year,
        serviceType: "call",
        folderIds: [folders[folder]!],
        startMonth: 1,
        endMonth,
      });
      return Object.fromEntries(
        [
          ...data.improvingAgents,
          ...data.decliningAgents,
          ...data.stableAgents,
          ...data.watchlistAgents,
        ].map((e: Body) => [e.agentId, [e.batchName, e.sourcePointCount]]),
      );
    };
    expect(await forecast("B", 2)).toEqual({ [movedId]: [name("B"), 2] });
    expect(await forecast("A", 2)).toEqual({ [stayId]: [name("A"), 2] });
  });

  test("perbandingan agen dan quickview memakai tim di akhir rentang", async () => {
    const detail = async (endMonth: number) =>
      (
        await call(
          "GET",
          `/sidak/agents/${stayId}?${new URLSearchParams({ year: String(year), service_type: "call", startMonth: "1", endMonth: String(endMonth) })}`,
        )
      ).comparisonTable;
    expect((await detail(1)).rows[0].teamAgentCount).toBe(2);
    expect((await detail(2)).rows[0].teamAgentCount).toBe(1);

    const quick = await call(
      "GET",
      `/sidak/agents/${movedId}/quickview?${new URLSearchParams({ year: String(year), service_type: "call" })}`,
    );
    expect(quick.forecast).not.toBeNull();
    expect(quick.leaderTeam).toMatchObject({ rank: expect.any(Number) });
  });

  test("leader tetap hanya melihat agennya sekarang", async () => {
    const response = await tnaApiRequest(
      app,
      `http://localhost/api/v1/sidak/dashboard?${new URLSearchParams({ service_type: "call", year: String(year) })}`,
      { headers: { Authorization: `Bearer ${leader.token}` } },
    );
    expect(response.status).toBe(200);
    expect((await response.json()).data.summary.totalDefects).toBe(2);
  });
});
