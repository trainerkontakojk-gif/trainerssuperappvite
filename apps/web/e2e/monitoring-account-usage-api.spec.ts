/**
 * E2E: Monitoring > Pemakaian akun counts Supabase reads per account.
 *
 * Supabase egress is billed per project, and the API reads with the service
 * key, so Supabase itself cannot say which account caused it. The API now
 * counts each request and the bytes its Supabase calls read, for the signed-in
 * account, and sends a daily summary to `record_api_usage` every five minutes
 * (plans/markdown/account-usage-monitoring.md). Reads outside any request are
 * counted as background work with no account. Only admin and trainer can read
 * the summary at GET /v1/ai/monitoring/account-usage.
 *
 * Each request also adds how long it took, and whether it took a second or
 * more, so the speed of every module can be compared before and after a change
 * (plans/markdown/ukur-kecepatan-api.md).
 *
 * Runs the real API app (`apps/api/src/app.ts`) in-process. Supabase is a
 * loopback stub with synthetic tokens and profiles; fetch is guarded to
 * loopback only. The SQL side is checked by the migrations job and the
 * exposed-function guard.
 */

import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

type Meter = typeof import("../../api/src/lib/usage-meter");
type UsageRow = ReturnType<Meter["takePendingUsage"]>[number];

const USERS: Record<string, { id: string; role: string }> = {
  "token-admin": { id: "30000000-0000-4000-8000-000000000001", role: "admin" },
  "token-trainer": {
    id: "30000000-0000-4000-8000-000000000002",
    role: "trainer",
  },
  "token-leader": {
    id: "30000000-0000-4000-8000-000000000003",
    role: "leader",
  },
  "token-agent": { id: "30000000-0000-4000-8000-000000000004", role: "agent" },
};
const TRAINER = USERS["token-trainer"].id;

const SUMMARY = [
  {
    user_id: TRAINER,
    full_name: "Trainer E2E",
    role: "trainer",
    instance: null,
    requests: 41,
    bytes_read: 5_242_880,
    top_module: "sidak",
    last_seen_at: "2026-12-11T08:00:00+00:00",
  },
  {
    user_id: null,
    full_name: null,
    role: null,
    instance: "coolify",
    requests: 3,
    bytes_read: 2048,
    top_module: "latar_belakang",
    last_seen_at: "2026-12-11T07:00:00+00:00",
  },
];

let app: Hono;
let meter: Meter;
let admin: Awaited<
  typeof import("../../api/src/lib/supabase")
>["supabaseAdmin"];
let supabase: Server;
let sentBytes = 0;
let summaryDays: unknown[] = [];
let recorded: { p_instance: string; p_rows: UsageRow[] }[] = [];
let failRecord = false;
/** Delay before the stub answers the summary, to make one request slow. */
let summaryDelayMs = 0;

test.describe.configure({ mode: "serial" });

function get(path: string, token: string) {
  return app.request(`http://localhost/api/v1${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      "x-forwarded-for": "203.0.113.9",
    },
  });
}

function rowFor(rows: UsageRow[], userId: string | null, module: string) {
  return rows.find((row) => row.user_id === userId && row.module === module);
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  supabase = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      // Odd paths stream without content-length, so both counting paths run.
      const send = (status: number, body: unknown, withLength = true) => {
        const text = JSON.stringify(body);
        const bytes = Buffer.byteLength(text);
        sentBytes += bytes;
        res.writeHead(status, {
          "content-type": "application/json",
          ...(withLength ? { "content-length": String(bytes) } : {}),
        });
        res.end(text);
      };
      const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
      const user = USERS[token];
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/auth/v1/user") {
        if (!user) return send(401, { code: 401, msg: "invalid JWT" });
        return send(200, {
          id: user.id,
          aud: "authenticated",
          role: "authenticated",
          email: `${user.role}@local.test`,
          app_metadata: {},
          user_metadata: {},
          created_at: "2026-01-01T00:00:00Z",
        });
      }
      if (url.pathname === "/rest/v1/profiles" && user) {
        const row = {
          id: user.id,
          status: "active",
          role: user.role,
          full_name: `${user.role} E2E`,
          is_deleted: false,
          active_until: null,
        };
        const single = String(req.headers.accept ?? "").includes(
          "vnd.pgrst.object",
        );
        return send(200, single ? row : [row], false);
      }
      if (url.pathname === "/rest/v1/rpc/get_api_usage_summary") {
        summaryDays.push(JSON.parse(raw || "{}").p_days);
        if (summaryDelayMs > 0) {
          setTimeout(() => send(200, SUMMARY), summaryDelayMs);
          return;
        }
        return send(200, SUMMARY);
      }
      if (url.pathname === "/rest/v1/rpc/record_api_usage") {
        if (failRecord) return send(503, { message: "down" });
        recorded.push(JSON.parse(raw));
        return send(200, null);
      }
      return send(400, { code: "E2E_UNEXPECTED", message: url.pathname });
    });
  });
  await new Promise<void>((resolve) =>
    supabase.listen(0, "127.0.0.1", resolve),
  );
  const address = supabase.address();
  if (!address || typeof address === "string")
    throw new Error("Missing local stub port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  app = (await import("../../api/src/app")).default as unknown as Hono;
  meter = await import("../../api/src/lib/usage-meter");
  admin = (await import("../../api/src/lib/supabase")).supabaseAdmin;
});

test.beforeEach(() => {
  meter.takePendingUsage();
  sentBytes = 0;
  summaryDays = [];
  recorded = [];
  failRecord = false;
  summaryDelayMs = 0;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    supabase?.close((error) => (error ? reject(error) : resolve())),
  );
});

test("admin and trainer read the per-account summary, largest first", async () => {
  for (const token of ["token-admin", "token-trainer"]) {
    const res = await get("/ai/monitoring/account-usage?days=30", token);
    expect(res.status, token).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { days: 30, items: SUMMARY },
    });
  }
  expect(summaryDays).toEqual([30, 30]);

  const defaultDays = await get("/ai/monitoring/account-usage", "token-admin");
  expect((await defaultDays.json()).data.days).toBe(7);

  const invalid = await get(
    "/ai/monitoring/account-usage?days=0",
    "token-admin",
  );
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({
    success: false,
    error: { code: "VALIDATION_ERROR" },
  });
});

test("leader and agent cannot read it", async () => {
  for (const token of ["token-leader", "token-agent"]) {
    const res = await get("/ai/monitoring/account-usage", token);
    expect(res.status, token).toBe(403);
  }
  expect(summaryDays).toEqual([]);
});

test("each request and every byte it reads count for its own account", async () => {
  const res = await get("/ai/monitoring/account-usage", "token-trainer");
  expect(res.status).toBe(200);
  const denied = await get("/ai/monitoring/account-usage", "token-agent");
  expect(denied.status).toBe(403);

  const rows = meter.takePendingUsage();
  const trainer = rowFor(rows, TRAINER, "ai");
  expect(trainer).toMatchObject({ requests: 1 });
  expect(trainer!.bytes).toBeGreaterThanOrEqual(
    Buffer.byteLength(JSON.stringify(SUMMARY)),
  );
  expect(rowFor(rows, USERS["token-agent"].id, "ai")).toMatchObject({
    requests: 1,
  });
  // Nothing read from Supabase is lost or counted twice.
  expect(rows.reduce((sum, row) => sum + row.bytes, 0)).toBe(sentBytes);
  expect(rows.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.day))).toBe(true);
});

test("reads outside a request count as background work with no account", async () => {
  await admin.from("profiles").select("id");
  const rows = meter.takePendingUsage();
  expect(rows).toEqual([
    expect.objectContaining({
      user_id: null,
      module: meter.BACKGROUND_MODULE,
      requests: 0,
      bytes: sentBytes,
    }),
  ]);
  expect(sentBytes).toBeGreaterThan(0);
});

test("the summary is sent in one batch and kept when sending fails", async () => {
  await get("/ai/monitoring/account-usage", "token-trainer");
  await get("/ai/monitoring/account-usage", "token-trainer");
  const counted = sentBytes;

  failRecord = true;
  expect(await meter.flushApiUsage(admin, "e2e-server")).toEqual({
    sent: 0,
    ok: false,
  });

  failRecord = false;
  const result = await meter.flushApiUsage(admin, "e2e-server");
  expect(result.ok).toBe(true);
  expect(recorded).toHaveLength(1);
  expect(recorded[0].p_instance).toBe("e2e-server");
  const trainer = rowFor(recorded[0].p_rows, TRAINER, "ai");
  expect(trainer).toMatchObject({ requests: 2 });
  // The flush's own calls to Supabase are not counted as usage.
  expect(recorded[0].p_rows.reduce((sum, row) => sum + row.bytes, 0)).toBe(
    counted,
  );
  expect(meter.takePendingUsage()).toEqual([]);
});

test("each request adds how long it took, and a slow one is counted as slow", async () => {
  const fast = await get("/ai/monitoring/account-usage", "token-trainer");
  expect(fast.status).toBe(200);
  let rows = meter.takePendingUsage();
  const quick = rowFor(rows, TRAINER, "ai");
  expect(quick).toMatchObject({ requests: 1, slow_requests: 0 });
  expect(quick!.duration_ms).toBeGreaterThanOrEqual(0);
  expect(quick!.duration_ms).toBeLessThan(1000);

  summaryDelayMs = 1100;
  const slow = await get("/ai/monitoring/account-usage", "token-trainer");
  expect(slow.status).toBe(200);
  summaryDelayMs = 0;
  await get("/ai/monitoring/account-usage", "token-trainer");

  rows = meter.takePendingUsage();
  const both = rowFor(rows, TRAINER, "ai");
  expect(both).toMatchObject({ requests: 2, slow_requests: 1 });
  expect(both!.duration_ms).toBeGreaterThanOrEqual(1100);
});

test("durations are sent with the summary and kept when sending fails", async () => {
  summaryDelayMs = 1100;
  await get("/ai/monitoring/account-usage", "token-trainer");
  summaryDelayMs = 0;

  failRecord = true;
  expect((await meter.flushApiUsage(admin, "e2e-server")).ok).toBe(false);
  failRecord = false;
  expect((await meter.flushApiUsage(admin, "e2e-server")).ok).toBe(true);

  const trainer = rowFor(recorded[0].p_rows, TRAINER, "ai");
  expect(trainer).toMatchObject({ requests: 1, slow_requests: 1 });
  expect(trainer!.duration_ms).toBeGreaterThanOrEqual(1100);
});
