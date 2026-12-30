import { randomUUID } from "node:crypto";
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
 * Telefun — saklar global pemangkasan konteks Gemini Live
 * (`/ai/monitoring/telefun-live-policy`) pada backend lokal sungguhan:
 * bawaan menyala, admin dan trainer bisa mengubah, setiap perubahan tercatat,
 * agen ditolak, dan tabel/RPC tidak terbuka untuk anon/authenticated.
 */

const env = readLoopbackEnv();
const ns = `telefun-live-policy-${randomUUID().slice(0, 8)}`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let admin: Identity;
let trainer: Identity;
let agent: Identity;
let leader: Identity;
let app: Hono;

function clearPolicy(): void {
  runSql(
    env,
    `DO $$ BEGIN
       IF to_regclass('public.telefun_live_policy') IS NOT NULL THEN
         DELETE FROM public.telefun_live_policy;
         DELETE FROM public.telefun_live_policy_audit;
       END IF;
     END $$;`,
  );
}

async function call(
  who: Identity,
  method: "GET" | "PUT",
  body?: unknown,
  tiny = false,
) {
  return tnaApiRequest(
    app,
    `http://localhost/api/v1/ai/monitoring/telefun-${tiny ? "tinyasr" : "live"}-policy`,
    {
      method,
      headers: {
        Authorization: `Bearer ${who.token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
}

async function read(who: Identity) {
  const response = await call(who, "GET");
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
  });
  installLoopbackFetchGuard();
  admin = await createUserWithJwt(env, "admin", ns);
  trainer = await createUserWithJwt(env, "trainer", ns);
  agent = await createUserWithJwt(env, "agent", ns);
  leader = await createUserWithJwt(env, "leader", ns);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.beforeEach(clearPolicy);

test.afterAll(async () => {
  clearPolicy();
  for (const identity of [admin, trainer, agent, leader].filter(Boolean)) {
    runSql(env, `DELETE FROM activity_logs WHERE user_id='${identity.userId}'`);
    expect(
      (await createAdmin(env).auth.admin.deleteUser(identity.userId)).error,
    ).toBeNull();
  }
});

test("pemangkasan konteks menyala bawaan; trainer mematikan, admin menyalakan, tiap perubahan tercatat", async () => {
  expect(await read(trainer)).toMatchObject({
    contextCompressionEnabled: true,
    source: "default",
    updatedAt: null,
    updatedByName: null,
  });

  const off = await call(trainer, "PUT", { contextCompressionEnabled: false });
  expect(off.status).toBe(200);
  const saved = ((await off.json()) as { data: unknown }).data;
  expect(saved).toMatchObject({
    contextCompressionEnabled: false,
    source: "policy",
    updatedAt: expect.any(String),
    updatedByName: "E2E trainer",
  });
  expect(await read(admin)).toEqual(saved);

  const on = await call(admin, "PUT", { contextCompressionEnabled: true });
  expect(on.status).toBe(200);
  expect(await read(trainer)).toMatchObject({
    contextCompressionEnabled: true,
    source: "policy",
  });

  expect(
    runSql(
      env,
      `SELECT string_agg(
         old_context_compression_enabled || '>' || new_context_compression_enabled
           || ':' || (changed_by = '${trainer.userId}')::text
           || ':' || (changed_by = '${admin.userId}')::text,
         ',' ORDER BY changed_at)
       FROM public.telefun_live_policy_audit`,
    ),
  ).toBe("true>false:true:false,false>true:false:true");
});

test("agen dan leader ditolak, trainer harus mengirim boolean", async () => {
  for (const who of [agent, leader]) {
    expect((await call(who, "GET")).status).toBe(403);
    expect(
      (await call(who, "PUT", { contextCompressionEnabled: false })).status,
    ).toBe(403);
  }
  expect(
    (await call(trainer, "PUT", { contextCompressionEnabled: "false" })).status,
  ).toBe(400);
  expect(
    runSql(env, "SELECT count(*) FROM public.telefun_live_policy_audit"),
  ).toBe("0");
});

test("tabel dan RPC hanya untuk service_role", async () => {
  expect(
    runSql(
      env,
      `SELECT bool_or(has_table_privilege(
           r, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
         || ':' || bool_or(has_function_privilege(
           r, 'public.telefun_live_policy_set(boolean, boolean, uuid)', 'EXECUTE'))
         || ':' || bool_and(relrowsecurity)
         || ':' || (SELECT prosecdef FROM pg_proc
                    WHERE oid = 'public.telefun_live_policy_set(boolean, boolean, uuid)'::regprocedure)
       FROM unnest(ARRAY['anon', 'authenticated']) r
       CROSS JOIN pg_class c
       WHERE c.oid IN ('public.telefun_live_policy'::regclass,
                       'public.telefun_live_policy_audit'::regclass)`,
    ),
  ).toBe("false:false:true:false");
});

test("TinyASR hanya untuk pengelola model", async () => {
  expect((await call(agent, "GET", undefined, true)).status).toBe(403);
  expect((await call(agent, "PUT", { enabled: true }, true)).status).toBe(403);
  expect(
    runSql(
      env,
      `select bool_or(has_table_privilege(r,'public.telefun_tinyasr_policy','SELECT,INSERT,UPDATE,DELETE')) from unnest(array['anon','authenticated']) r`,
    ),
  ).toBe("f");
  expect((await call(trainer, "PUT", { enabled: "false" }, true)).status).toBe(
    400,
  );
  const id = randomUUID();
  try {
    for (const enabled of [true, false]) {
      expect((await call(trainer, "PUT", { enabled }, true)).status).toBe(200);
      expect(
        await (await call(trainer, "GET", undefined, true)).json(),
      ).toMatchObject({ data: { enabled } });
      if (enabled)
        runSql(
          env,
          `insert into telefun_history(id,user_id,scenario_title,consumer_name) values ('${id}','${trainer.userId}','Demo','Demo')`,
        );
      expect(
        runSql(
          env,
          `select tinyasr_enabled from telefun_history where id='${id}'`,
        ),
      ).toBe("t");
    }
  } finally {
    runSql(
      env,
      `delete from telefun_history where id='${id}';delete from telefun_tinyasr_policy where updated_by='${trainer.userId}'`,
    );
  }
});
