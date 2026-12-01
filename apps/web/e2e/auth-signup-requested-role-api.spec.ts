import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { deleteSignedUp, signupProfile } from "./helpers/signupRealBackend";

/**
 * Signup metadata is user-controlled: anyone with the anon key can call
 * `/auth/v1/signup` with any `options.data`. The auth trigger
 * `handle_new_user` (20261201110000) stores `requested_role` only when it is
 * `agent`, `leader`, or `trainer`; anything else, `admin` included, and a
 * missing value become `agent`. Status is always `pending`, whatever the
 * metadata says. Disposable local Supabase
 * (`scripts/integration/supabase-bootstrap.sh`); the browser flow is guarded
 * in `auth-signup-requested-role.spec.ts`.
 */

const env = readLoopbackEnv();
installLoopbackFetchGuard();
const SIGNED_UP: string[] = [];

test.afterAll(() => deleteSignedUp(env, SIGNED_UP));

test("signup metadata only grants agent, leader, or trainer, always pending", async () => {
  const cases: [label: string, data: Record<string, unknown>, role: string][] =
    [
      ["trainer", { requested_role: "trainer" }, "trainer"],
      ["leader", { requested_role: "leader" }, "leader"],
      ["admin", { requested_role: "admin" }, "agent"],
      ["unknown", { requested_role: "superuser" }, "agent"],
      ["missing", {}, "agent"],
    ];

  for (const [label, data, role] of cases) {
    const email = `signup-meta-${label}-${randomUUID()}@local.test`;
    const signUp = await createClient(env.apiUrl, env.anonKey, {
      auth: { persistSession: false },
    }).auth.signUp({
      email,
      password: `Signup-${randomUUID()}`,
      options: { data: { ...data, role: "admin", status: "active" } },
    });
    expect(signUp.error, label).toBeNull();
    const profile = signupProfile(env, email);
    SIGNED_UP.push(profile.id);
    expect({ role: profile.role, status: profile.status }, label).toEqual({
      role,
      status: "pending",
    });
  }
});
