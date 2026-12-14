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
 * Guard baca langsung tabel SIDAK/Profiler
 * (docs/archive/plans/sidak-profiler-read-all-lockdown.md). Supabase lokal
 * disposable + app API produksi.
 *
 * Prod sempat masih membawa policy `read_all` (`auth.role() =
 * 'authenticated'`) dari `001` di `qa_temuan`, `profiler_peserta`, dan
 * `profiler_folders`, sehingga setiap user login bisa membaca semua temuan
 * dan data pribadi peserta (KTP, NPWP, rekening, alamat) lewat PostgREST.
 * `015_tighten_sidak_rls.sql` menggantinya dengan `read_admin_trainer`.
 *
 * Kontrak:
 * - policy SELECT/ALL di ketiga tabel tepat `read_admin_trainer` dan
 *   `require_active_account` (sejak 20261212073000 `write_trainer` dipecah
 *   per aksi INSERT/UPDATE/DELETE dan tidak lagi ikut menentukan baca);
 * - anon ditolak `42501`; agent dan leader tidak melihat baris milik test,
 *   termasuk peserta yang tertaut ke akun agent itu sendiri;
 * - trainer dan admin tetap membaca semua baris milik test;
 * - `GET /profiler/peserta/options` (JWT user) tetap jalan untuk trainer dan
 *   admin, dan `GET /profiler/me` tetap mengembalikan peserta milik agent.
 */

const env = readLoopbackEnv();
const ns = `prf-lock-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ROLES = ["agent", "leader", "trainer", "admin"] as const;
const TABLES = ["profiler_folders", "profiler_peserta", "qa_temuan"] as const;
const CALL_INDICATOR = "11000000-0000-0000-0000-000000000001";
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
const seeded = {
  folderId: "",
  ownPesertaId: "",
  otherPesertaId: "",
  periodId: "",
  temuanIds: [] as string[],
};
let app: Hono;

function seededIds(table: (typeof TABLES)[number]): string[] {
  if (table === "profiler_folders") return [seeded.folderId];
  if (table === "profiler_peserta")
    return [seeded.ownPesertaId, seeded.otherPesertaId].sort();
  return [...seeded.temuanIds].sort();
}

function asUser(token: string | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}

async function api(who: Identity, path: string) {
  const response = await tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${who.token}` },
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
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
  seeded.ownPesertaId = sqlOne(
    env,
    `INSERT INTO profiler_peserta(batch_name, nama, tim, jabatan, akun_id, email_ojk, no_ktp)
     VALUES (${quoted(`E2E ${ns}`)}, ${quoted(`Own ${ns}`)}, 'Call', 'Agent',
             ${quoted(people.agent.userId)}, ${quoted(people.agent.email)}, '3170000000000001')
     RETURNING id;`,
  );
  seeded.otherPesertaId = sqlOne(
    env,
    `INSERT INTO profiler_peserta(batch_name, nama, tim, jabatan, no_ktp)
     VALUES (${quoted(`E2E ${ns}`)}, ${quoted(`Other ${ns}`)}, 'Call', 'Agent', '3170000000000002')
     RETURNING id;`,
  );
  // A (month, year) no other fixture holds, so the findings are run-owned.
  seeded.periodId = sqlOne(
    env,
    `INSERT INTO qa_periods(month, year)
     SELECT m, y FROM generate_series(2050, 2100) y, generate_series(1, 12) m
     WHERE NOT EXISTS (SELECT 1 FROM qa_periods p WHERE p.month = m AND p.year = y)
     ORDER BY random() LIMIT 1
     RETURNING id;`,
  );
  seeded.temuanIds = runSql(
    env,
    `INSERT INTO qa_temuan(peserta_id, period_id, indicator_id, service_type, no_tiket, nilai)
     VALUES (${quoted(seeded.ownPesertaId)}, ${quoted(seeded.periodId)}, ${quoted(CALL_INDICATOR)}, 'call', ${quoted(`T1-${ns}`)}, 3),
            (${quoted(seeded.otherPesertaId)}, ${quoted(seeded.periodId)}, ${quoted(CALL_INDICATOR)}, 'call', ${quoted(`T2-${ns}`)}, 2)
     RETURNING id;`,
  )
    .split("\n")
    .filter(Boolean);
  expect(seeded.temuanIds).toHaveLength(2);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  if (seeded.periodId)
    runSql(
      env,
      `DELETE FROM qa_temuan WHERE period_id=${quoted(seeded.periodId)};
       DELETE FROM qa_periods WHERE id=${quoted(seeded.periodId)};`,
    );
  const pesertaIds = [seeded.ownPesertaId, seeded.otherPesertaId].filter(
    Boolean,
  );
  if (pesertaIds.length)
    runSql(
      env,
      `DELETE FROM profiler_peserta WHERE id IN (${pesertaIds.map(quoted).join(", ")});`,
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

test("policy baca SIDAK dan Profiler juga mensyaratkan akun aktif", () => {
  const policies = JSON.parse(
    runSql(
      env,
      `SELECT json_object_agg(t, coalesce((
         SELECT json_agg(p.policyname ORDER BY p.policyname) FROM pg_policies p
         WHERE p.schemaname = 'public' AND p.tablename = t AND p.cmd IN ('SELECT', 'ALL')
       ), '[]'::json))
       FROM unnest(array[${TABLES.map(quoted).join(", ")}]) AS t;`,
    ),
  ) as Record<string, string[]>;
  expect(policies).toEqual(
    Object.fromEntries(
      TABLES.map((table) => [table, ["read_admin_trainer", "require_active_account"]]),
    ),
  );
});

test("anon ditolak membaca qa_temuan, profiler_peserta, dan profiler_folders", async () => {
  const db = asUser(null);
  for (const table of TABLES) {
    const read = await db.from(table).select("id").in("id", seededIds(table));
    expect(read.data, table).toBeNull();
    expect(read.error?.code, table).toBe("42501");
  }
});

for (const role of ["agent", "leader"] as const) {
  test(`${role} tidak melihat baris qa_temuan, profiler_peserta, atau profiler_folders lewat PostgREST`, async () => {
    const db = asUser(people[role].token);
    for (const table of TABLES) {
      const read = await db.from(table).select("id").in("id", seededIds(table));
      expect(read.error, table).toBeNull();
      expect(read.data, table).toEqual([]);
    }
  });
}

for (const role of ["trainer", "admin"] as const) {
  test(`${role} tetap membaca qa_temuan, profiler_peserta, dan profiler_folders lewat PostgREST`, async () => {
    const db = asUser(people[role].token);
    for (const table of TABLES) {
      const read = await db.from(table).select("id").in("id", seededIds(table));
      expect(read.error, table).toBeNull();
      expect((read.data ?? []).map((row) => row.id).sort(), table).toEqual(
        seededIds(table),
      );
    }
  });
}

test("jalur aplikasi pencarian peserta dan KTP saya tetap jalan", async () => {
  const search = `/profiler/peserta/options?search=${encodeURIComponent(ns)}`;
  for (const who of [people.trainer, people.admin]) {
    const found = await api(who, search);
    expect(found.status).toBe(200);
    expect(
      (found.body.data as { id: string }[]).map((row) => row.id).sort(),
    ).toEqual(seededIds("profiler_peserta"));
  }
  expect((await api(people.agent, search)).status).toBe(403);

  const own = await api(people.agent, "/profiler/me");
  expect(own.status).toBe(200);
  expect(own.body.data).toMatchObject({
    linked: true,
    peserta: { id: seeded.ownPesertaId },
  });
});
