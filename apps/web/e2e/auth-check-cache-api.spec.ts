import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Guard the API login check cache (plans/markdown/auth-check-cache.md).
 * Supabase lokal disposable + app API produksi.
 *
 * Kontrak (keputusan Fajar 2026-12-09, simpan 60 detik):
 * - permintaan berulang dengan token yang sama hanya sekali bertanya ke
 *   Supabase Auth (`/auth/v1/user`) dalam 60 detik;
 * - token dua user tidak pernah tertukar;
 * - akun yang dinonaktifkan admin langsung ditolak pada permintaan berikutnya
 *   di instance yang sama, walau login-nya baru saja diingat.
 */

const env = readLoopbackEnv();
const ns = `authcache-${randomUUID().slice(0, 8)}`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let agent: Identity;
let trainer: Identity;
let app: Hono;
let authUserCalls = 0;

async function me(who: Identity) {
  const response = await tnaApiRequest(app, "http://localhost/api/v1/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${who.token}` },
  });
  return {
    status: response.status,
    body: (await response.json().catch(() => null)) as {
      data?: { user: { id: string }; profile: { role: string } };
      error?: { code: string };
    } | null,
  };
}

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    AUTH_CACHE_TTL_MS: "60000",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_URL: env.apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  const guarded = globalThis.fetch;
  globalThis.fetch = ((
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (new URL(url).pathname === "/auth/v1/user") authUserCalls += 1;
    return guarded(input, init);
  }) as typeof fetch;
  agent = await createUserWithJwt(env, "agent", ns);
  trainer = await createUserWithJwt(env, "trainer", ns);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  for (const who of [agent, trainer]) {
    if (!who) continue;
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("token yang sama hanya sekali diverifikasi ke Supabase Auth", async () => {
  const before = authUserCalls;
  const first = await me(agent);
  const second = await me(agent);
  const third = await me(agent);
  expect([first.status, second.status, third.status]).toEqual([200, 200, 200]);
  expect(third.body?.data?.user.id).toBe(agent.userId);
  expect(authUserCalls - before).toBe(1);
});

test("login dua user tidak tertukar", async () => {
  const [a, t] = await Promise.all([me(agent), me(trainer)]);
  expect(a.body?.data?.user.id).toBe(agent.userId);
  expect(a.body?.data?.profile.role).toBe("agent");
  expect(t.body?.data?.user.id).toBe(trainer.userId);
  expect(t.body?.data?.profile.role).toBe("trainer");
});

test("akun yang dinonaktifkan langsung ditolak walau login-nya diingat", async () => {
  expect((await me(agent)).status).toBe(200);
  const response = await tnaApiRequest(
    app,
    `http://localhost/api/v1/admin/users/${agent.userId}/status`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${trainer.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "rejected" }),
    },
  );
  expect(response.status).toBe(200);
  const after = await me(agent);
  expect([401, 403]).toContain(after.status);
});
