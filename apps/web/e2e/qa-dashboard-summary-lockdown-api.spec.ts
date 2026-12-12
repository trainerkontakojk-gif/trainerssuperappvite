import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Guard cache ringkasan dashboard SIDAK
 * (plans/markdown/qa-dashboard-summary-lockdown.md). Supabase lokal disposable
 * + app API produksi.
 *
 * Prod sempat punya policy dan grant di luar migration yang membuat setiap
 * user login bisa membaca dan menghapus seluruh cache `qa_dashboard_*`, dan
 * fungsi SECURITY DEFINER `refresh_qa_dashboard_summary_for_period` bisa
 * dipanggil anon. Satu-satunya jalur sah adalah backend (service_role) dan
 * skrip operator dengan koneksi DB langsung.
 *
 * Kontrak:
 * - setiap tabel `public.qa_dashboard_*` tanpa privilege `anon` dan
 *   `authenticated`, RLS aktif, dan tanpa policy; fungsi refresh hanya bisa
 *   dieksekusi service_role;
 * - anon, agent, trainer, dan admin ditolak `42501` untuk SELECT, INSERT,
 *   UPDATE, DELETE, dan RPC refresh, dan baris cache tidak berubah;
 * - `POST /sidak/dashboard/refresh-summary` tetap menulis cache untuk trainer
 *   dan admin, dan agent ditolak 403.
 */

const env = readLoopbackEnv();
const ns = `qa-dash-lock-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ROLES = ["agent", "trainer", "admin"] as const;
const CALL_INDICATOR = "11000000-0000-0000-0000-000000000001";
const SEEDED_TOTAL_AGENTS = 42;
const SEEDED_FINAL_SCORE = 77;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
const seeded = {
  folderId: "",
  pesertaId: "",
  periodId: "",
  periodRowId: "",
  agentRowId: "",
};
let app: Hono;

function asUser(token: string | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}

async function api(
  who: Identity,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${who.token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
}

function seededCacheState() {
  return runSql(
    env,
    `SELECT 'period:' || coalesce((SELECT total_agents::text FROM qa_dashboard_period_summary WHERE id=${quoted(seeded.periodRowId)}), 'missing')
      || ' agent:' || coalesce((SELECT final_score::text FROM qa_dashboard_agent_period_summary WHERE id=${quoted(seeded.agentRowId)}), 'missing')
      || ' rows:' || (SELECT count(*) FROM qa_dashboard_period_summary WHERE period_id=${quoted(seeded.periodId)})
      || '/' || (SELECT count(*) FROM qa_dashboard_agent_period_summary WHERE period_id=${quoted(seeded.periodId)});`,
  );
}

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_URL: env.apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  for (const role of ROLES)
    people[role] = await createUserWithJwt(env, role, ns);
  seeded.folderId = sqlOne(
    env,
    `INSERT INTO profiler_folders(name) VALUES (${quoted(`E2E ${ns}`)}) RETURNING id;`,
  );
  seeded.pesertaId = sqlOne(
    env,
    `INSERT INTO profiler_peserta(batch_name, nama, tim, jabatan)
     VALUES (${quoted(`E2E ${ns}`)}, ${quoted(`Agent ${ns}`)}, 'Call', 'Agent')
     RETURNING id;`,
  );
  // A (month, year) no other fixture holds, so the cache rows are run-owned.
  seeded.periodId = sqlOne(
    env,
    `INSERT INTO qa_periods(month, year)
     SELECT m, y FROM generate_series(2050, 2100) y, generate_series(1, 12) m
     WHERE NOT EXISTS (SELECT 1 FROM qa_periods p WHERE p.month = m AND p.year = y)
     ORDER BY random() LIMIT 1
     RETURNING id;`,
  );
  runSql(
    env,
    `INSERT INTO qa_temuan(peserta_id, period_id, indicator_id, service_type, no_tiket, nilai)
     VALUES (${quoted(seeded.pesertaId)}, ${quoted(seeded.periodId)}, ${quoted(CALL_INDICATOR)}, 'call', ${quoted(`T-${ns}`)}, 3);`,
  );
  seeded.periodRowId = sqlOne(
    env,
    `INSERT INTO qa_dashboard_period_summary(period_id, service_type, total_agents)
     VALUES (${quoted(seeded.periodId)}, 'call', ${SEEDED_TOTAL_AGENTS}) RETURNING id;`,
  );
  seeded.agentRowId = sqlOne(
    env,
    `INSERT INTO qa_dashboard_agent_period_summary(agent_id, period_id, service_type, final_score)
     VALUES (${quoted(seeded.pesertaId)}, ${quoted(seeded.periodId)}, 'call', ${SEEDED_FINAL_SCORE}) RETURNING id;`,
  );
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  if (seeded.periodId)
    runSql(
      env,
      `DELETE FROM qa_temuan WHERE period_id=${quoted(seeded.periodId)};
       DELETE FROM qa_dashboard_agent_period_summary WHERE period_id=${quoted(seeded.periodId)};
       DELETE FROM qa_dashboard_period_summary WHERE period_id=${quoted(seeded.periodId)};
       DELETE FROM qa_periods WHERE id=${quoted(seeded.periodId)};`,
    );
  if (seeded.pesertaId)
    runSql(
      env,
      `DELETE FROM profiler_peserta WHERE id=${quoted(seeded.pesertaId)};`,
    );
  if (seeded.folderId)
    runSql(
      env,
      `DELETE FROM profiler_folders WHERE id=${quoted(seeded.folderId)};`,
    );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("cache qa_dashboard dan fungsi refresh tertutup untuk anon dan authenticated", () => {
  const tables = JSON.parse(
    runSql(
      env,
      `SELECT json_agg(json_build_object(
         'table', c.relname,
         'anon', has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'authenticated', has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'permissivePolicies', (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.permissive = 'PERMISSIVE'),
         'rls', c.relrowsecurity) ORDER BY c.relname)
       FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
         AND c.relname LIKE 'qa\\_dashboard\\_%';`,
    ),
  ) as { table: string }[];
  expect(tables.map((row) => row.table)).toEqual(
    expect.arrayContaining([
      "qa_dashboard_agent_period_summary",
      "qa_dashboard_period_summary",
    ]),
  );
  for (const row of tables)
    expect(row, row.table).toEqual({
      table: row.table,
      anon: false,
      authenticated: false,
      // A restrictive policy (require_active_account) only narrows access;
      // what would open the cache is a grant or a permissive policy.
      permissivePolicies: 0,
      rls: true,
    });

  expect(
    runSql(
      env,
      `SELECT r || ':' || has_function_privilege(r,
         'public.refresh_qa_dashboard_summary_for_period(uuid,text)', 'EXECUTE')
       FROM unnest(array['anon','authenticated','service_role']) AS r ORDER BY r;`,
    ),
  ).toBe("anon:false\nauthenticated:false\nservice_role:true");
});

for (const role of ["anon", ...ROLES] as const) {
  test(`${role} tidak bisa membaca, mengubah, atau me-refresh cache qa_dashboard lewat PostgREST`, async () => {
    const who = role === "anon" ? null : people[role];
    const db = asUser(who?.token ?? null);
    const tables: {
      name: string;
      rowId: string;
      forged: { agent_id?: string; period_id: string; service_type: string };
      tamper: { total_agents?: number; final_score?: number };
    }[] = [
      {
        name: "qa_dashboard_period_summary",
        rowId: seeded.periodRowId,
        forged: { period_id: seeded.periodId, service_type: "chat" },
        tamper: { total_agents: 999 },
      },
      {
        name: "qa_dashboard_agent_period_summary",
        rowId: seeded.agentRowId,
        forged: {
          agent_id: seeded.pesertaId,
          period_id: seeded.periodId,
          service_type: "chat",
        },
        tamper: { final_score: 1 },
      },
    ];

    for (const table of tables) {
      const read = await db.from(table.name).select("id").eq("id", table.rowId);
      expect(read.data, `${table.name} select`).toBeNull();
      expect(read.error?.code, `${table.name} select`).toBe("42501");

      const inserted = await db.from(table.name).insert(table.forged);
      expect(inserted.error?.code, `${table.name} insert`).toBe("42501");

      const updated = await db
        .from(table.name)
        .update(table.tamper)
        .eq("id", table.rowId);
      expect(updated.error?.code, `${table.name} update`).toBe("42501");

      const deleted = await db.from(table.name).delete().eq("id", table.rowId);
      expect(deleted.error?.code, `${table.name} delete`).toBe("42501");
    }

    const refreshed = await db.rpc("refresh_qa_dashboard_summary_for_period", {
      p_period_id: seeded.periodId,
      p_folder_key: "__ALL__",
    });
    expect(refreshed.error?.code, "rpc refresh").toBe("42501");

    expect(seededCacheState()).toBe(
      `period:${SEEDED_TOTAL_AGENTS} agent:${SEEDED_FINAL_SCORE} rows:1/1`,
    );
  });
}

test("backend tetap me-refresh cache qa_dashboard untuk trainer dan admin", async () => {
  const denied = await api(
    people.agent,
    "/sidak/dashboard/refresh-summary",
    "POST",
    { periodId: seeded.periodId, serviceType: "call" },
  );
  expect(denied.status).toBe(403);
  expect(seededCacheState()).toBe(
    `period:${SEEDED_TOTAL_AGENTS} agent:${SEEDED_FINAL_SCORE} rows:1/1`,
  );

  for (const who of [people.trainer, people.admin]) {
    runSql(
      env,
      `UPDATE qa_dashboard_period_summary SET total_agents=${SEEDED_TOTAL_AGENTS}
       WHERE period_id=${quoted(seeded.periodId)};
       UPDATE qa_dashboard_agent_period_summary SET session_count=0
       WHERE period_id=${quoted(seeded.periodId)};`,
    );
    const refreshed = await api(
      who,
      "/sidak/dashboard/refresh-summary",
      "POST",
      { periodId: seeded.periodId, serviceType: "call" },
    );
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data).toMatchObject({
      message: "Summary refreshed",
      period_id: seeded.periodId,
      agent_count: 1,
    });
    expect(
      runSql(
        env,
        `SELECT service_type || ':' || total_agents FROM qa_dashboard_period_summary
         WHERE period_id=${quoted(seeded.periodId)};`,
      ),
    ).toBe("call:1");
    expect(
      runSql(
        env,
        `SELECT agent_id || ':' || service_type || ':' || session_count
         FROM qa_dashboard_agent_period_summary
         WHERE period_id=${quoted(seeded.periodId)};`,
      ),
    ).toBe(`${seeded.pesertaId}:call:1`);
  }
});
