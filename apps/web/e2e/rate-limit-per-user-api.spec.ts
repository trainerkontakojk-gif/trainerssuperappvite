/**
 * E2E: signed-in requests are rate limited per verified user, not per IP.
 *
 * A whole office reaches the API through one public IP. With a per-IP bucket,
 * ten trainers polling the KETIK review status every 3 seconds used up the
 * office's 200 requests per minute and everyone else got 429. Each signed-in
 * user now has their own 200/minute bucket, keyed on the user id that
 * Supabase Auth returned for the bearer token, so nobody can spend another
 * user's bucket by claiming their id. Requests that fail auth still count
 * against the client IP, so token spraying stays capped.
 *
 * Runs the real API app (`apps/api/src/app.ts`) in-process. Supabase is a
 * loopback stub that knows two tokens; fetch is guarded to loopback only.
 */

import { randomInt } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

const LIMIT = 200;
const USERS: Record<string, string> = {
  "token-trainer-a": "20000000-0000-4000-8000-00000000000a",
  "token-trainer-b": "20000000-0000-4000-8000-00000000000b",
  "token-trainer-c": "20000000-0000-4000-8000-00000000000c",
};

let app: Hono;
let supabase: Server;

function officeIp(): string {
  const group = () => randomInt(1, 0xffff).toString(16);
  return `2001:db8::${group()}:${group()}:${group()}`;
}

function me(ip: string, token?: string) {
  return app.request("http://localhost/api/v1/me", {
    headers: {
      "x-forwarded-for": ip,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  supabase = createServer((req, res) => {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const userId = USERS[token];
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/auth/v1/user") {
      if (!userId) return json(401, { code: 401, msg: "invalid JWT" });
      return json(200, {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        email: `${userId}@local.test`,
        app_metadata: {},
        user_metadata: {},
        created_at: "2026-01-01T00:00:00Z",
      });
    }
    if (url.pathname === "/rest/v1/profiles" && userId) {
      const row = {
        id: userId,
        status: "active",
        role: "trainer",
        full_name: "Rate Limit E2E",
        is_deleted: false,
        active_until: null,
      };
      const single = String(req.headers.accept ?? "").includes(
        "vnd.pgrst.object",
      );
      return json(200, single ? row : [row]);
    }
    return json(400, { code: "E2E_UNEXPECTED", message: url.pathname });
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
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    supabase?.close((error) => (error ? reject(error) : resolve())),
  );
});

test("signed-in users behind one office IP each keep their own bucket", async () => {
  const office = officeIp();
  for (let i = 0; i < LIMIT; i++) {
    const res = await me(office, "token-trainer-a");
    expect(res.status, `trainer A request ${i + 1}`).toBe(200);
  }

  const otherTrainer = await me(office, "token-trainer-b");
  expect(otherTrainer.status).toBe(200);
  expect(otherTrainer.headers.get("x-ratelimit-remaining")).toBe(
    String(LIMIT - 1),
  );
});

test("a signed-in user is still capped at the limit, from any IP", async () => {
  for (let i = 0; i < LIMIT; i++) {
    const res = await me(officeIp(), "token-trainer-c");
    expect(res.status, `request ${i + 1}`).toBe(200);
  }

  const blocked = await me(officeIp(), "token-trainer-c");
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toMatchObject({
    success: false,
    error: { code: "RATE_LIMITED" },
  });
});

test("signed-in traffic does not use up the IP bucket for failed sign-ins", async () => {
  const office = officeIp();
  for (let i = 0; i < 50; i++) await me(office, "token-trainer-b");

  const anonymous = await me(office);
  expect(anonymous.status).toBe(401);
  expect(anonymous.headers.get("x-ratelimit-remaining")).toBe(
    String(LIMIT - 1),
  );
});

test("failed sign-ins from one IP are still capped per IP", async () => {
  const office = officeIp();
  for (let i = 0; i < LIMIT; i++) {
    const res = await me(office, `forged-${i}`);
    expect(res.status, `request ${i + 1}`).toBe(401);
  }

  expect((await me(office, "forged-last")).status).toBe(429);
  expect((await me(office, "token-trainer-a")).status).toBe(429);
});
