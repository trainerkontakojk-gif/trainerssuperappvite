import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";

/**
 * Guard akses klien ke ringkasan coaching dan anotasi replay Telefun
 * (plans/markdown/telefun-coaching-annotations-lockdown.md). Supabase lokal
 * disposable saja.
 *
 * Produksi (dibaca 13 Des 2026) tidak punya policy apa pun di
 * `telefun_coaching_summary` dan `telefun_replay_annotations`, sedangkan
 * migration 005 dan 20260523000000 membuat policy SELECT/INSERT/DELETE untuk
 * klien. Semua pembaca dan penulis yang sah ada di backend dengan service role
 * (`apps/api/src/routes/telefun/annotations.ts`, layanan monitoring, dan RPC
 * SECURITY DEFINER `upsert_telefun_coaching_summary`). Fajar memilih keadaan
 * produksi sebagai acuan (13 Des).
 *
 * Kontrak:
 * - kedua tabel tanpa privilege `anon` dan `authenticated`, RLS aktif, tanpa
 *   policy permissive; `service_role` tetap punya akses penuh;
 * - anon, pemilik sesi (agent), trainer, dan admin ditolak `42501` untuk
 *   SELECT, INSERT, UPDATE, DELETE lewat PostgREST, dan baris tidak berubah;
 * - klien service role (jalur backend) tetap bisa membaca, menulis, dan
 *   menghapus.
 */

const env = readLoopbackEnv();
const ns = `tf-lock-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ROLES = ["agent", "trainer", "admin"] as const;
const TABLES = ["telefun_coaching_summary", "telefun_replay_annotations"];
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
const seeded = { sessionId: "", summaryId: "", annotationId: "" };

function asUser(token: string | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}

function seededState() {
  return runSql(
    env,
    `SELECT 'summary:' || coalesce((SELECT recommendations->>0 FROM telefun_coaching_summary WHERE id=${quoted(seeded.summaryId)}), 'missing')
      || ' annotation:' || coalesce((SELECT text FROM telefun_replay_annotations WHERE id=${quoted(seeded.annotationId)}), 'missing')
      || ' rows:' || (SELECT count(*) FROM telefun_coaching_summary WHERE session_id=${quoted(seeded.sessionId)})
      || '/' || (SELECT count(*) FROM telefun_replay_annotations WHERE session_id=${quoted(seeded.sessionId)});`,
  );
}

const SEEDED_STATE = "summary:Asli annotation:Asli rows:1/1";

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  for (const role of ROLES)
    people[role] = await createUserWithJwt(env, role, ns);
  const owner = people.agent.userId;
  seeded.sessionId = randomUUID();
  seeded.summaryId = randomUUID();
  seeded.annotationId = randomUUID();
  runSql(
    env,
    `INSERT INTO telefun_history(id, user_id, scenario_title, consumer_name)
     VALUES (${quoted(seeded.sessionId)}, ${quoted(owner)}, 'Kunci akses', 'Konsumen Uji');
     INSERT INTO telefun_coaching_summary(id, session_id, user_id, recommendations)
     VALUES (${quoted(seeded.summaryId)}, ${quoted(seeded.sessionId)}, ${quoted(owner)}, '["Asli"]'::jsonb);
     INSERT INTO telefun_replay_annotations(id, session_id, user_id, timestamp_ms, category, moment, text)
     VALUES (${quoted(seeded.annotationId)}, ${quoted(seeded.sessionId)}, ${quoted(owner)}, 1000, 'strength', 'Pembukaan', 'Asli');`,
  );
});

test.afterAll(async () => {
  if (seeded.sessionId)
    runSql(
      env,
      `DELETE FROM telefun_history WHERE id=${quoted(seeded.sessionId)};`,
    );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("coaching dan anotasi Telefun tertutup untuk anon dan authenticated", () => {
  const tables = JSON.parse(
    runSql(
      env,
      `SELECT json_agg(json_build_object(
         'table', c.relname,
         'anon', has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'authenticated', has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'serviceRole', has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE'),
         'permissivePolicies', (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.permissive = 'PERMISSIVE'),
         'rls', c.relrowsecurity) ORDER BY c.relname)
       FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace
         AND c.relname IN (${TABLES.map(quoted).join(", ")});`,
    ),
  );
  expect(tables).toEqual(
    TABLES.map((table) => ({
      table,
      anon: false,
      authenticated: false,
      serviceRole: true,
      permissivePolicies: 0,
      rls: true,
    })),
  );
});

for (const role of ["anon", ...ROLES] as const) {
  test(`${role} tidak bisa membaca atau mengubah coaching dan anotasi Telefun lewat PostgREST`, async () => {
    const who = role === "anon" ? null : people[role];
    const db = asUser(who?.token ?? null);
    const owner = people.agent.userId;

    const summaryRead = await db
      .from("telefun_coaching_summary")
      .select("id")
      .eq("id", seeded.summaryId);
    expect(summaryRead.data, "summary select").toBeNull();
    expect(summaryRead.error?.code, "summary select").toBe("42501");
    expect(
      (
        await db.from("telefun_coaching_summary").insert({
          session_id: seeded.sessionId,
          user_id: owner,
          recommendations: ["Palsu"],
        })
      ).error?.code,
      "summary insert",
    ).toBe("42501");
    expect(
      (
        await db
          .from("telefun_coaching_summary")
          .update({ recommendations: ["Diubah"] })
          .eq("id", seeded.summaryId)
      ).error?.code,
      "summary update",
    ).toBe("42501");
    expect(
      (
        await db
          .from("telefun_coaching_summary")
          .delete()
          .eq("id", seeded.summaryId)
      ).error?.code,
      "summary delete",
    ).toBe("42501");

    const annotationRead = await db
      .from("telefun_replay_annotations")
      .select("id")
      .eq("id", seeded.annotationId);
    expect(annotationRead.data, "annotation select").toBeNull();
    expect(annotationRead.error?.code, "annotation select").toBe("42501");
    expect(
      (
        await db.from("telefun_replay_annotations").insert({
          session_id: seeded.sessionId,
          user_id: owner,
          timestamp_ms: 2000,
          category: "strength",
          moment: "Palsu",
          text: "Palsu",
        })
      ).error?.code,
      "annotation insert",
    ).toBe("42501");
    expect(
      (
        await db
          .from("telefun_replay_annotations")
          .update({ text: "Diubah" })
          .eq("id", seeded.annotationId)
      ).error?.code,
      "annotation update",
    ).toBe("42501");
    expect(
      (
        await db
          .from("telefun_replay_annotations")
          .delete()
          .eq("id", seeded.annotationId)
      ).error?.code,
      "annotation delete",
    ).toBe("42501");

    expect(seededState()).toBe(SEEDED_STATE);
  });
}

test("jalur backend (service role) tetap membaca dan menulis coaching dan anotasi", async () => {
  const admin = createAdmin(env);
  const summary = await admin
    .from("telefun_coaching_summary")
    .select("recommendations")
    .eq("id", seeded.summaryId)
    .single();
  expect(summary.error).toBeNull();
  expect(summary.data?.recommendations).toEqual(["Asli"]);

  const extra = await admin
    .from("telefun_replay_annotations")
    .insert({
      session_id: seeded.sessionId,
      user_id: people.agent.userId,
      timestamp_ms: 3000,
      category: "improvement_area",
      moment: "Penutupan",
      text: "Tambahan backend",
    })
    .select("id")
    .single();
  expect(extra.error).toBeNull();
  const removed = await admin
    .from("telefun_replay_annotations")
    .delete()
    .eq("id", extra.data!.id);
  expect(removed.error).toBeNull();

  expect(seededState()).toBe(SEEDED_STATE);
});
