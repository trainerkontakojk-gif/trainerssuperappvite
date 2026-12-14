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
 * Guard `public.activity_logs` (docs/archive/plans/activity-logs-lockdown.md).
 * Supabase lokal disposable + app API produksi.
 *
 * Prod sempat punya policy dan grant di luar migration yang membuat setiap
 * user login bisa membaca, mengubah, dan menghapus log semua user lewat
 * PostgREST. Satu-satunya jalur sah adalah backend (service_role) dan trigger
 * SECURITY DEFINER `log_ketik/pdkt/telefun_activity`.
 *
 * Kontrak:
 * - `anon` dan `authenticated` tidak punya privilege pada tabel, RLS aktif,
 *   dan tabel tidak punya policy;
 * - anon, agent, trainer, dan admin ditolak `42501` untuk SELECT, INSERT,
 *   UPDATE, dan DELETE lewat PostgREST, dan barisnya tidak berubah;
 * - backend tetap menulis log (masa aktif user) dan menampilkannya di
 *   `GET /admin/activity-logs`.
 */

const env = readLoopbackEnv();
const ns = `activity-lock-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ROLES = ["agent", "trainer", "admin"] as const;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
const seededAction = `E2E seeded log ${ns}`;
const forgedAction = `E2E forged log ${ns}`;
let seededId = "";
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
  seededId = sqlOne(
    env,
    `INSERT INTO activity_logs (user_id, user_name, action, module, type)
     VALUES (${quoted(people.admin.userId)}, 'E2E admin', ${quoted(seededAction)}, 'E2E', 'seed')
     RETURNING id;`,
  );
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const ids = Object.values(people).map((who) => quoted(who.userId));
  if (ids.length)
    runSql(
      env,
      `DELETE FROM activity_logs
       WHERE user_id IN (${ids.join(",")}) OR target_user_id IN (${ids.join(",")})
          OR action LIKE ${quoted(`%${ns}%`)};`,
    );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("anon dan authenticated tidak punya privilege dan tabel tanpa policy", () => {
  expect(
    runSql(
      env,
      `SELECT r || ':' || has_table_privilege(r, 'public.activity_logs',
         'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       FROM unnest(array['anon','authenticated']) AS r ORDER BY r;`,
    ),
  ).toBe("anon:false\nauthenticated:false");
  expect(
    sqlOne(
      env,
      `SELECT count(*) FROM pg_policies
       WHERE schemaname='public' AND tablename='activity_logs';`,
    ),
  ).toBe("0");
  expect(
    sqlOne(
      env,
      `SELECT relrowsecurity FROM pg_class WHERE oid='public.activity_logs'::regclass;`,
    ),
  ).toBe("t");
});

for (const role of ["anon", ...ROLES] as const) {
  test(`${role} tidak bisa membaca atau mengubah activity_logs lewat PostgREST`, async () => {
    const who = role === "anon" ? null : people[role];
    const db = asUser(who?.token ?? null);

    const read = await db.from("activity_logs").select("id").eq("id", seededId);
    expect(read.data, "select").toBeNull();
    expect(read.error?.code, "select").toBe("42501");

    const inserted = await db.from("activity_logs").insert({
      user_id: who?.userId ?? null,
      user_name: "forged",
      action: forgedAction,
      module: "E2E",
      type: "forged",
    });
    expect(inserted.error?.code, "insert").toBe("42501");

    const updated = await db
      .from("activity_logs")
      .update({ action: `tampered ${ns}` })
      .eq("id", seededId);
    expect(updated.error?.code, "update").toBe("42501");

    const deleted = await db.from("activity_logs").delete().eq("id", seededId);
    expect(deleted.error?.code, "delete").toBe("42501");

    expect(
      sqlOne(
        env,
        `SELECT action FROM activity_logs WHERE id=${quoted(seededId)};`,
      ),
    ).toBe(seededAction);
    expect(
      sqlOne(
        env,
        `SELECT count(*) FROM activity_logs WHERE action=${quoted(forgedAction)};`,
      ),
    ).toBe("0");
  });
}

test("backend tetap mencatat dan menampilkan activity log", async () => {
  const changed = await api(
    people.trainer,
    `/admin/users/${people.agent.userId}/active-until`,
    "PUT",
    { active_until: null },
  );
  expect(changed.status).toBe(200);
  const written = sqlOne(
    env,
    `SELECT count(*) FROM activity_logs
     WHERE user_id=${quoted(people.trainer.userId)}
       AND target_user_id=${quoted(people.agent.userId)} AND type='active_until';`,
  );
  expect(written).toBe("1");

  for (const reader of [people.trainer, people.admin]) {
    const listed = await api(reader, "/admin/activity-logs");
    expect(listed.status).toBe(200);
    const rows = listed.body.data as Array<{
      id: string;
      action: string;
      type: string | null;
      target_user_id: string | null;
    }>;
    expect(rows.find((row) => row.id === seededId)?.action).toBe(seededAction);
    expect(
      rows.some(
        (row) =>
          row.type === "active_until" &&
          row.target_user_id === people.agent.userId,
      ),
    ).toBe(true);
  }

  const denied = await api(people.agent, "/admin/activity-logs");
  expect(denied.status).toBe(403);
});
