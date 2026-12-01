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
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Guard drift prod di foto Profiler, `profiles`, dan fungsi/tabel prod-only
 * (plans/markdown/profiles-photo-function-drift-lockdown.md). Supabase lokal
 * disposable + app API produksi.
 *
 * Audit prod 2026-12-01 menemukan:
 * - policy SELECT `public` di bucket public `profiler-foto` (siapa pun dengan
 *   anon key bisa me-list semua foto peserta) dan "Manage Profiler Foto"
 *   (leader/trainer menulis dan menghapus langsung);
 * - UPDATE seluruh tabel `profiles` untuk `authenticated` (efek `016` tidak
 *   ada), policy baca-semua untuk leader, dan policy insert tanpa batas role;
 * - fungsi dan tabel prod-only yang bisa dipakai `anon`.
 *
 * Kontrak:
 * - `profiler-foto` tetap bucket public (URL public `/object/public/...`
 *   disajikan storage tanpa RLS) dan hanya punya policy INSERT/UPDATE
 *   trainer dari repo; anon, agent, leader, dan trainer tidak melihat objek
 *   lewat RLS `storage.objects`; trainer tetap bisa mengunggah, leader tidak
 *   bisa menulis atau menghapus;
 * - `profiles` tepat empat policy repo plus insert pending sendiri;
 *   `authenticated` hanya boleh UPDATE `full_name`; leader/agent hanya
 *   membaca profil sendiri; insert sendiri sebagai pending dengan role
 *   agent/leader/trainer mencapai `23505` (signup `AuthModal`), selain itu
 *   `42501`;
 * - fungsi/tabel prod-only yang ada tidak terbuka untuk `anon`
 *   (`publish_rule_version` juga tidak untuk `authenticated`). Di replay
 *   bersih objek ini tidak ada; RED-nya dibuktikan di DB lokal yang diberi
 *   drift prod.
 *
 * Stack lokal (`scripts/integration/supabase-bootstrap.sh`) berjalan tanpa
 * `storage-api`, jadi list/upload/hapus storage diuji langsung di Postgres:
 * transaksi sebagai role `anon`/`authenticated` dengan `request.jwt.claims`,
 * yaitu RLS yang sama yang dijalankan Storage API untuk request user.
 */

const env = readLoopbackEnv();
const ns = `prf-drift-${randomUUID().slice(0, 8)}`;
const BUCKET = "profiler-foto";
const ROLES = ["agent", "leader", "trainer", "admin"] as const;
const PROD_ONLY_FUNCTIONS = [
  "public.get_auth_role()",
  "public.is_approved_trainer()",
  "public.is_super_admin()",
  "public.leader_can_access_peserta(uuid, text)",
  "public.leader_can_access_sidak_temuan(uuid, text)",
  "public.leader_has_scope_value(text, text, text)",
  "public._qa_session_scores(uuid, uuid[], text, integer)",
  "public.get_agent_list_with_scores(integer)",
  "public.get_qa_agent_directory_summary(integer)",
  "public.get_qa_dashboard_data(uuid[], text, integer, text[])",
  "public.get_qa_dashboard_range_data(text, integer, integer, integer, text[])",
  "public.get_qa_dashboard_range_trend_data(text, integer, integer, integer, text[])",
  "public.get_qa_trend_data(uuid[], text, integer, text[])",
  "public.get_upcoming_birthdays(integer)",
  "public.qa_score_agent(uuid, uuid[], text, integer)",
] as const;
const SERVICE_ROLE_ONLY_FUNCTIONS = [
  "public.publish_rule_version(uuid, text)",
  "public.publish_rule_version(uuid, text, uuid)",
] as const;
const PROD_ONLY_TABLES = [
  "public.ketik_personas",
  "public.ketik_scenarios",
  "public.pdkt_scenarios",
  "public.qa_findings",
  "public.qa_indicators_backup",
  "public.qa_temuan_backup",
] as const;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
let app: Hono;

const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const sqlArray = (values: readonly string[]) =>
  `array[${values.map(quoted).join(", ")}]`;
const allUserIds = () => ROLES.map((role) => people[role].userId).sort();
const runObjects = `bucket_id = ${quoted(BUCKET)} AND name LIKE ${quoted(`${ns}/%`)}`;

function asUser(token: string | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}

/**
 * Satu transaksi yang selalu di-rollback, sebagai `anon` (who = null) atau
 * `authenticated` dengan JWT `sub` user itu. `statement` harus mengembalikan
 * tepat satu nilai.
 */
function storageAs(who: Identity | null, statement: string): string {
  const claims = who
    ? { sub: who.userId, role: "authenticated" }
    : { role: "anon" };
  return runSql(
    env,
    `BEGIN;
     SELECT set_config('request.jwt.claims', ${quoted(JSON.stringify(claims))}, true);
     SELECT set_config('storage.allow_delete_query', 'true', true);
     SET LOCAL ROLE ${who ? "authenticated" : "anon"};
     ${statement};
     ROLLBACK;`,
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1)!;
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
  runSql(
    env,
    `INSERT INTO storage.objects (bucket_id, name, metadata)
     VALUES (${quoted(BUCKET)}, ${quoted(`${ns}/photo.png`)}, '{"mimetype": "image/png"}');`,
  );
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  runSql(
    env,
    `BEGIN;
     SELECT set_config('storage.allow_delete_query', 'true', true);
     DELETE FROM storage.objects WHERE ${runObjects};
     COMMIT;`,
  );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("bucket profiler-foto tetap public dan policy-nya hanya INSERT dan UPDATE trainer dari repo", () => {
  const catalog = JSON.parse(
    runSql(
      env,
      `SELECT json_build_object(
         'public', (SELECT public FROM storage.buckets WHERE id = ${quoted(BUCKET)}),
         'policies', (SELECT coalesce(json_agg(json_build_array(policyname, cmd)), '[]'::json)
                      FROM pg_policies
                      WHERE schemaname = 'storage' AND tablename = 'objects'
                        AND (coalesce(qual, '') || coalesce(with_check, '')) LIKE '%profiler-foto%'));`,
    ),
  ) as { public: boolean; policies: [string, string][] };
  expect(catalog.public).toBe(true);
  expect(catalog.policies.sort()).toEqual([
    ["Trainers can update profiler photos", "UPDATE"],
    ["Trainers can upload profiler photos", "INSERT"],
  ]);
});

test("anon, agent, leader, dan trainer tidak bisa me-list foto profiler lewat RLS", () => {
  for (const [label, who] of [
    ["anon", null],
    ["agent", people.agent],
    ["leader", people.leader],
    ["trainer", people.trainer],
  ] as const) {
    const visible = storageAs(
      who,
      `SELECT coalesce(json_agg(name), '[]'::json) FROM storage.objects WHERE ${runObjects}`,
    );
    expect(JSON.parse(visible), label).toEqual([]);
  }
});

test("trainer tetap bisa mengunggah lewat policy repo, leader tidak bisa mengunggah atau menghapus foto profiler langsung", () => {
  // Tanpa RETURNING: INSERT ... RETURNING juga butuh policy SELECT, yang
  // sengaja tidak ada, sehingga penolakan leader tidak lagi membuktikan apa
  // pun tentang policy INSERT. Kontrol positif trainer mengikat penolakan
  // leader ke policy INSERT.
  const insertAs = (who: Identity, file: string) =>
    storageAs(
      who,
      `INSERT INTO storage.objects (bucket_id, name) VALUES (${quoted(BUCKET)}, ${quoted(`${ns}/${file}`)});
       SELECT 'inserted'`,
    );
  expect(insertAs(people.trainer, "trainer.png")).toBe("inserted");
  expect(() => insertAs(people.leader, "leader.png")).toThrow(
    /row-level security/,
  );

  // Hitung ulang sebagai superuser di transaksi yang sama: foto run tetap ada
  // setelah DELETE leader.
  const remaining = storageAs(
    people.leader,
    `DELETE FROM storage.objects WHERE ${runObjects};
     RESET ROLE;
     SELECT count(*) FROM storage.objects WHERE ${runObjects}`,
  );
  expect(remaining).toBe("1");
});

test("policy profiles tepat empat policy repo plus insert pending sendiri, dan UPDATE hanya full_name", () => {
  const catalog = JSON.parse(
    runSql(
      env,
      `SELECT json_build_object(
         'policies', (SELECT coalesce(json_agg(json_build_array(policyname, cmd)), '[]'::json)
                      FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'),
         'tableUpdate', has_table_privilege('authenticated', 'public.profiles', 'UPDATE'),
         'updateColumns', (SELECT coalesce(json_agg(attname ORDER BY attname), '[]'::json)
                           FROM pg_attribute
                           WHERE attrelid = 'public.profiles'::regclass AND attnum > 0
                             AND NOT attisdropped
                             AND has_column_privilege('authenticated', attrelid, attnum, 'UPDATE')));`,
    ),
  ) as {
    policies: [string, string][];
    tableUpdate: boolean;
    updateColumns: string[];
  };
  expect(catalog.policies.sort()).toEqual([
    ["Users can insert own pending profile", "INSERT"],
    ["profiles_select_admin", "SELECT"],
    ["profiles_select_own", "SELECT"],
    ["profiles_update_admin", "UPDATE"],
    ["profiles_update_own", "UPDATE"],
  ]);
  expect(catalog.tableUpdate).toBe(false);
  expect(catalog.updateColumns).toEqual(["full_name"]);
});

test("user hanya bisa mengubah full_name miliknya, bukan email", async () => {
  for (const role of ["agent", "leader"] as const) {
    const who = people[role];
    const db = asUser(who.token);
    const email = await db
      .from("profiles")
      .update({ email: `changed-${who.email}` })
      .eq("id", who.userId);
    expect(email.error?.code, role).toBe("42501");

    const name = await db
      .from("profiles")
      .update({ full_name: `Renamed ${ns}` })
      .eq("id", who.userId);
    expect(name.error, role).toBeNull();

    const stored = await createAdmin(env)
      .from("profiles")
      .select("email, full_name")
      .eq("id", who.userId)
      .single();
    expect(stored.data, role).toEqual({
      email: who.email,
      full_name: `Renamed ${ns}`,
    });
  }
});

test("leader dan agent hanya membaca profil sendiri; trainer dan admin membaca semua", async () => {
  for (const role of ROLES) {
    const read = await asUser(people[role].token)
      .from("profiles")
      .select("id")
      .in("id", allUserIds());
    expect(read.error, role).toBeNull();
    const ids = (read.data ?? []).map((row) => row.id).sort();
    expect(ids, role).toEqual(
      role === "trainer" || role === "admin"
        ? allUserIds()
        : [people[role].userId],
    );
  }
});

test("self-insert profiles: pending sendiri sebagai agent, leader, atau trainer mencapai 23505, selain itu 42501", async () => {
  const who = people.agent;
  const db = asUser(who.token);
  const insert = (row: Record<string, unknown>) =>
    db.from("profiles").insert([{ email: who.email, ...row }]);

  // Tiga role yang ditawarkan form signup AuthModal.
  for (const role of ["agent", "leader", "trainer"] as const) {
    const signup = await insert({ id: who.userId, role, status: "pending" });
    expect(signup.error?.code, role).toBe("23505");
  }

  for (const [label, row] of [
    ["role admin", { id: who.userId, role: "admin", status: "pending" }],
    ["status active", { id: who.userId, role: "agent", status: "active" }],
    ["id lain", { id: randomUUID(), role: "agent", status: "pending" }],
  ] as const) {
    const denied = await insert(row);
    expect(denied.error?.code, label).toBe("42501");
  }
});

test("fungsi dan tabel prod-only yang ada tidak terbuka untuk anon", () => {
  const exposed = JSON.parse(
    runSql(
      env,
      `SELECT json_build_object(
         'functions', (SELECT coalesce(json_agg(s ORDER BY s), '[]'::json)
                       FROM unnest(${sqlArray(PROD_ONLY_FUNCTIONS)}) AS s
                       WHERE has_function_privilege('anon', to_regprocedure(s), 'EXECUTE')),
         'serviceRoleOnly', (SELECT coalesce(json_agg(s ORDER BY s), '[]'::json)
                             FROM unnest(${sqlArray(SERVICE_ROLE_ONLY_FUNCTIONS)}) AS s
                             WHERE has_function_privilege('anon', to_regprocedure(s), 'EXECUTE')
                                OR has_function_privilege('authenticated', to_regprocedure(s), 'EXECUTE')),
         'tables', (SELECT coalesce(json_agg(t ORDER BY t), '[]'::json)
                    FROM unnest(${sqlArray(PROD_ONLY_TABLES)}) AS t
                    WHERE has_table_privilege('anon', to_regclass(t), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                       OR has_table_privilege('authenticated', to_regclass(t), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')));`,
    ),
  );
  expect(exposed).toEqual({ functions: [], serviceRoleOnly: [], tables: [] });
});

test("authMiddleware tetap membaca profil sendiri dengan JWT user", async () => {
  const response = await tnaApiRequest(
    app,
    "http://localhost/api/v1/profiler/me",
    {
      method: "GET",
      headers: { Authorization: `Bearer ${people.agent.token}` },
    },
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ success: true });
});
