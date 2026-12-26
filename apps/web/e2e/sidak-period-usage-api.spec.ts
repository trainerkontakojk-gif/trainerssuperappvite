import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { QAPeriodUsage } from "@trainers/types";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
  type LoopbackEnv,
} from "./helpers/sidakRealBackend";

const usagePath = "/api/v1/sidak/periods/usage";
const rpcPath = "/rest/v1/rpc/get_qa_period_usage";
const findingPath = "/rest/v1/qa_temuan";
const versionPath = "/rest/v1/qa_service_rule_versions";
const periods = Array.from({ length: 12 }, () => randomUUID());
const agent = randomUUID();
const folder = randomUUID();
const indicator = randomUUID();
const calls: string[] = [];
const users: Awaited<ReturnType<typeof createUserWithJwt>>[] = [];
let env: LoopbackEnv;
let app: Hono;
let trainerToken: string;
let leaderToken: string;
let missingRpc = false;
let guardedFetch: typeof fetch | undefined;
let maxRowsLowered = false;

// PostgREST max_rows for this spec. The fixture alone has more periods, so the
// usage RPC is proven not to stop at max_rows while the period list does.
const MAX_ROWS = 10;
const maxRowsSetting = `SELECT count(*) FROM pg_db_role_setting
  WHERE setrole = 'authenticator'::regrole AND setdatabase = 0
    AND EXISTS (SELECT 1 FROM unnest(setconfig) c WHERE c LIKE 'pgrst.db_max_rows=%');`;

/** Rows PostgREST returns for an unbounded read of `qa_periods`. */
async function restPeriodRows(): Promise<number> {
  const response = await fetch(`${env.apiUrl}/rest/v1/qa_periods?select=id`, {
    headers: {
      apikey: env.serviceRoleKey,
      Authorization: `Bearer ${env.serviceRoleKey}`,
    },
    redirect: "error",
  });
  expect(response.status).toBeLessThan(300);
  return ((await response.json()) as unknown[]).length;
}

/** In-database PostgREST setting; it overrides the stack's max_rows. */
async function setMaxRows(value: number | null) {
  runSql(
    env,
    value === null
      ? "ALTER ROLE authenticator RESET pgrst.db_max_rows; NOTIFY pgrst, 'reload config';"
      : `ALTER ROLE authenticator SET pgrst.db_max_rows = '${value}'; NOTIFY pgrst, 'reload config';`,
  );
  const expected =
    value ?? Number(sqlOne(env, "SELECT count(*) FROM qa_periods;"));
  await expect
    .poll(restPeriodRows, { message: "PostgREST max_rows reload" })
    .toBe(expected);
}

test.beforeAll(async () => {
  // Other QA periods in the project (seeds, other specs) are allowed: every
  // assertion is scoped to this fixture's periods or compared with the
  // database. PostgREST max_rows is lowered to MAX_ROWS for this spec only and
  // reset in afterAll, so the project must be disposable.
  if (!process.env.E2E_SUPABASE_WORKDIR)
    throw new Error(
      "Set E2E_SUPABASE_WORKDIR to a disposable Supabase project",
    );
  env = readLoopbackEnv();
  installLoopbackFetchGuard();
  runSql(
    env,
    `BEGIN;
     INSERT INTO qa_periods (id, month, year) VALUES
       ${periods.map((id, i) => `('${id}', ${i < 2 ? 2 - i : 14 - i}, ${i < 2 ? 2100 : 2099})`).join(", ")};
     INSERT INTO profiler_folders (id, name) VALUES ('${folder}', '${folder}');
     INSERT INTO profiler_peserta (id, batch_name, nama, tim, jabatan)
       VALUES ('${agent}', '${folder}', 'E2E Periode QA', 'E2E', 'Agent');
     INSERT INTO qa_indicators (id, service_type, name)
       VALUES ('${indicator}', 'chat', '${indicator}');
     INSERT INTO qa_temuan (peserta_id, period_id, indicator_id, service_type, no_tiket, nilai, is_phantom_padding)
       VALUES ('${agent}', '${periods[0]}', '${indicator}', 'chat', 'E2E 1', 1, false),
              ('${agent}', '${periods[0]}', '${indicator}', 'chat', 'E2E 2', 3, true),
              ('${agent}', '${periods[2]}', '${indicator}', 'chat', 'E2E 3', 2, false);
     INSERT INTO qa_service_rule_versions (effective_period_id, service_type, status, version_number)
       VALUES ('${periods[0]}', 'chat', 'draft', 1),
              ('${periods[0]}', 'chat', 'published', 2),
              ('${periods[0]}', 'chat', 'superseded', 3),
              ('${periods[2]}', 'chat', 'draft', 4);
     COMMIT;`,
  );
  if (sqlOne(env, maxRowsSetting) !== "0")
    throw new Error(
      "authenticator already has pgrst.db_max_rows (left by an aborted run?). Reset it: ALTER ROLE authenticator RESET pgrst.db_max_rows; NOTIFY pgrst, 'reload config';",
    );
  maxRowsLowered = true;
  await setMaxRows(MAX_ROWS);
  for (const role of ["trainer", "leader"] as const) {
    users.push(await createUserWithJwt(env, role, folder));
  }
  [trainerToken, leaderToken] = users.map((user) => user.token) as [
    string,
    string,
  ];
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    GEMINI_PROXY_URL: "",
  });
  const fetchLoopback = globalThis.fetch;
  guardedFetch = fetchLoopback;
  globalThis.fetch = (input, init) => {
    const req = new Request(input, init);
    const path = new URL(req.url).pathname;
    if (path.startsWith("/rest/v1/") && path !== "/rest/v1/profiles") {
      calls.push(`${req.method} ${path}`);
    }
    if (path === rpcPath && missingRpc) {
      return Promise.resolve(
        Response.json(
          { code: "PGRST202", message: "Internal DB detail" },
          { status: 404 },
        ),
      );
    }
    return fetchLoopback(req);
  };
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  if (guardedFetch) globalThis.fetch = guardedFetch;
  if (!env) return;
  if (maxRowsLowered) await setMaxRows(null);
  const ids = periods.map((id) => `'${id}'`).join(", ");
  runSql(
    env,
    `BEGIN;
     DELETE FROM qa_service_rule_versions WHERE effective_period_id IN (${ids});
     DELETE FROM qa_periods WHERE id IN (${ids});
     DELETE FROM qa_indicators WHERE id = '${indicator}';
     DELETE FROM profiler_peserta WHERE id = '${agent}';
     DELETE FROM profiler_folders WHERE id = '${folder}';
     COMMIT;`,
  );
  for (const { userId } of users) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(userId);
    if (error) throw new Error("Could not delete the synthetic user");
  }
});

function request(path: string, token?: string, method = "GET") {
  return app.request(path, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

test.beforeEach(() => {
  calls.length = 0;
  missingRpc = false;
});

test("reads every period with exact counts in one Supabase RPC", async () => {
  const response = await request(usagePath, trainerToken);
  await test.info().attach("supabase-usage-requests.json", {
    body: JSON.stringify(calls, null, 2),
    contentType: "application/json",
  });
  expect(response.status).toBe(200);
  expect(calls).toEqual([`POST ${rpcPath}`]);
  const body = (await response.json()) as {
    success: boolean;
    data: QAPeriodUsage[];
  };
  expect(body.success).toBe(true);
  const total = Number(sqlOne(env, "SELECT count(*) FROM qa_periods;"));
  expect(total).toBeGreaterThan(MAX_ROWS);
  expect(body.data).toHaveLength(total);
  const fixturePeriods = new Set<string>(periods);
  expect(body.data.filter((row) => fixturePeriods.has(row.period_id))).toEqual(
    periods.map((period_id, i): QAPeriodUsage => ({
      period_id,
      temuan_count: i === 0 ? 2 : i === 2 ? 1 : 0,
      rule_version_count: i === 0 ? 3 : i === 2 ? 1 : 0,
    })),
  );
});

test("requires a configuration manager and keeps the RPC backend-only", async () => {
  expect((await request(usagePath)).status).toBe(401);
  const denied = await request(usagePath, leaderToken);
  expect(denied.status).toBe(403);
  expect(await denied.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  expect(calls).toEqual([]);

  for (const [token, status] of [
    [env.anonKey, 401],
    [trainerToken, 403],
  ] as const) {
    const response = await fetch(`${env.apiUrl}${rpcPath}`, {
      method: "POST",
      headers: {
        apikey: env.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: "{}",
      redirect: "error",
    });
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code: "42501" });
  }
});

test("fails closed on an unavailable RPC and still checks deletion against current counts", async () => {
  missingRpc = true;
  const usage = await request(usagePath, trainerToken);
  expect(usage.status).toBe(500);
  expect(await usage.json()).toEqual({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Terjadi kesalahan di server. Coba lagi beberapa saat lagi." },
  });
  expect(calls).toEqual([`POST ${rpcPath}`]);

  const list = await request("/api/v1/sidak/periods", trainerToken);
  expect(list.status).toBe(200);
  const listBody = await list.json();
  // The period list is a plain PostgREST read: it stops at max_rows.
  expect(listBody.data).toHaveLength(MAX_ROWS);
  expect(listBody).toMatchObject({
    success: true,
    data: expect.arrayContaining([expect.objectContaining({ id: periods[1] })]),
  });

  runSql(
    env,
    `INSERT INTO qa_service_rule_versions (effective_period_id, service_type, status, version_number)
    VALUES ('${periods[1]}', 'chat', 'draft', 5);`,
  );
  calls.length = 0;
  const deletion = await request(
    `/api/v1/sidak/periods/${periods[1]}`,
    trainerToken,
    "DELETE",
  );
  expect(deletion.status).toBe(400);
  expect(await deletion.json()).toMatchObject({
    error: {
      code: "DELETE_ERROR",
      message: expect.stringContaining("versi aturan QA"),
    },
  });
  expect(calls.sort()).toEqual([`HEAD ${versionPath}`, `HEAD ${findingPath}`]);
});
