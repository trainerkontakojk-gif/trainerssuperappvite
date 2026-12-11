import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

/**
 * Guard RLS initplan + FK indexes (plans/markdown/rls-initplan-fk-indexes.md).
 * Supabase lokal disposable.
 *
 * Kontrak:
 * - tidak ada policy `public` yang memanggil `auth.uid()`/`auth.role()` per
 *   baris; semuanya `(SELECT auth.uid())` sehingga Postgres memakai InitPlan;
 * - kolom foreign key yang dipakai aplikasi untuk mencari punya index;
 * - hasil akses tetap sama: user hanya melihat/menulis settings miliknya,
 *   trainer boleh menulis profiler_years, agent tidak.
 */

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const BARE_AUTH_CALL = String.raw`(?<!SELECT )auth\.(uid|role)\(\)`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let agentA: Identity;
let agentB: Identity;
let trainer: Identity;
let probeYear = 0;
let probeYearId = "";

function asUser(who: Identity) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${who.token}` } },
  });
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  agentA = await createUserWithJwt(env, "agent", `initplan-a-${ns}`);
  agentB = await createUserWithJwt(env, "agent", `initplan-b-${ns}`);
  trainer = await createUserWithJwt(env, "trainer", `initplan-t-${ns}`);
  // A year no other row uses, so cleanup never touches data it did not make.
  probeYear = Number(
    sqlOne(
      env,
      `SELECT y FROM generate_series(2000, 2100) AS y
       WHERE NOT EXISTS (SELECT 1 FROM profiler_years WHERE year = y)
       ORDER BY random() LIMIT 1;`,
    ),
  );
});

test.afterAll(async () => {
  if (probeYearId)
    runSql(
      env,
      `DELETE FROM profiler_years WHERE id = ${quoted(probeYearId)};`,
    );
  for (const who of [agentA, agentB, trainer]) {
    if (!who) continue;
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("tidak ada policy public yang menghitung auth.uid()/auth.role() per baris", () => {
  expect(
    runSql(
      env,
      `SELECT string_agg(tablename || '.' || policyname, ', ' ORDER BY 1)
       FROM pg_policies
       WHERE schemaname = 'public'
         AND (coalesce(qual, '') || ' ' || coalesce(with_check, ''))
             ~ ${quoted(BARE_AUTH_CALL)};`,
    ),
  ).toBe("");
});

test("query user_settings sebagai authenticated memakai InitPlan", () => {
  const plan = runSql(
    env,
    `BEGIN;
     SET LOCAL ROLE authenticated;
     SELECT set_config('request.jwt.claims',
       json_build_object('sub', ${quoted(agentA.userId)}, 'role', 'authenticated')::text, true);
     EXPLAIN (COSTS OFF) SELECT id FROM public.user_settings;
     ROLLBACK;`,
  );
  expect(plan).toContain("InitPlan");
});

test("kolom foreign key yang dipakai mencari sudah ber-index", () => {
  const wanted = [
    "pdkt_mailbox_items.history_id",
    "profiler_folders.year_id",
    "qa_service_rule_indicators.rule_version_id",
    "qa_temuan.rule_indicator_id",
    "ketik_session_reviews.session_id",
    "ketik_typo_findings.session_id",
  ];
  const indexed = runSql(
    env,
    `SELECT DISTINCT t.relname || '.' || a.attname
     FROM pg_index i
     JOIN pg_class t ON t.oid = i.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
     ORDER BY 1;`,
  ).split("\n");
  expect(wanted.filter((col) => !indexed.includes(col))).toEqual([]);
});

test("akses tetap sama: settings milik sendiri, profiler_years hanya trainer", async () => {
  const a = asUser(agentA);
  const b = asUser(agentB);
  expect(
    (
      await a
        .from("user_settings")
        .upsert({ user_id: agentA.userId, settings: { ns } })
    ).error,
  ).toBeNull();
  expect(
    (
      await b
        .from("user_settings")
        .upsert({ user_id: agentB.userId, settings: { ns } })
    ).error,
  ).toBeNull();

  const seenByA = await a.from("user_settings").select("user_id");
  expect(seenByA.error).toBeNull();
  expect(seenByA.data?.map((row) => row.user_id)).toEqual([agentA.userId]);

  const forged = await a
    .from("user_settings")
    .update({ settings: { forged: ns } })
    .eq("user_id", agentB.userId)
    .select("user_id");
  expect(forged.data ?? []).toEqual([]);
  const forgedInsert = await a
    .from("user_settings")
    .insert({ user_id: randomUUID(), settings: { ns } });
  expect(forgedInsert.error?.code).toBe("42501");

  const agentWrite = await a
    .from("profiler_years")
    .insert({ year: probeYear, label: `E2E ${ns}` });
  expect(agentWrite.error?.code).toBe("42501");
  const trainerWrite = await asUser(trainer)
    .from("profiler_years")
    .insert({ year: probeYear, label: `E2E ${ns}` })
    .select("id, year");
  expect(trainerWrite.error).toBeNull();
  probeYearId = trainerWrite.data?.[0]?.id ?? "";
  expect(trainerWrite.data?.map((row) => row.year)).toEqual([probeYear]);
  const agentRead = await a
    .from("profiler_years")
    .select("year")
    .eq("year", probeYear);
  expect(agentRead.data).toEqual([{ year: probeYear }]);
});
