import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { E2E_SUPABASE_URL, E2E_WEB_SERVER_ENV } from "./helpers/e2eTargets";
import { APP_ORIGIN } from "./helpers/hermeticShell";
import { deleteSignedUp, signupProfile } from "./helpers/signupRealBackend";

/**
 * The role a person picks when requesting access lands on their pending
 * profile (docs/archive/plans/signup-requested-role.md). Disposable local
 * Supabase (`scripts/integration/supabase-bootstrap.sh`).
 *
 * Before the fix, `handle_new_user` created the profile with the column
 * default `agent`, and the `AuthModal` follow-up insert of the chosen role hit
 * `23505`, which the modal treated as success. Every web signup ended as
 * `agent`, so the admin approval dialog prefilled the wrong role.
 *
 * Contract: the access request form sends the role as signup metadata
 * (`requested_role`) and the auth trigger stores it with status `pending`.
 * The metadata allowlist is guarded in `auth-signup-requested-role-api.spec.ts`.
 *
 * The browser's Supabase calls (dead port in E2E_WEB_SERVER_ENV) are forwarded
 * to the local stack with its anon key, so the real Auth, trigger, and RLS run.
 */

const SIGNED_UP: string[] = [];
const SUPABASE_ORIGIN = new URL(E2E_SUPABASE_URL).origin;
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

test.afterAll(() => deleteSignedUp(readLoopbackEnv(), SIGNED_UP));

test("requesting access as leader stores role leader on the pending profile", async ({
  page,
}) => {
  await assertLocalDevOnlyTarget();
  const env = readLoopbackEnv();
  installLoopbackFetchGuard();
  const fakeAnon = `Bearer ${E2E_WEB_SERVER_ENV.VITE_SUPABASE_ANON_KEY}`;
  const email = `signup-role-${randomUUID()}@local.test`;
  const blocked: string[] = [];

  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === APP_ORIGIN && !url.pathname.startsWith("/api/"))
      return route.continue();
    if (
      url.origin === SUPABASE_ORIGIN &&
      (url.pathname.startsWith("/auth/v1/") ||
        url.pathname.startsWith("/rest/v1/"))
    ) {
      const headers: Record<string, string> = {
        ...request.headers(),
        apikey: env.anonKey,
      };
      if (headers.authorization === fakeAnon)
        headers.authorization = `Bearer ${env.anonKey}`;
      const response = await route.fetch({
        url: new URL(url.pathname + url.search, env.apiUrl).toString(),
        headers,
      });
      return route.fulfill({ response });
    }
    if (!FONT_HOSTS.includes(url.hostname))
      blocked.push(`${request.method()} ${url.origin}${url.pathname}`);
    return route.abort();
  });

  await page.goto(`${APP_ORIGIN}/`);
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Masuk", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Belum punya akun? Ajukan akses" })
    .click();
  await expect(dialog).toHaveAccessibleName("Minta akses baru");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Kata sandi").fill(`Signup-${randomUUID()}`);
  await dialog.getByLabel("Peran").selectOption("leader");
  await dialog.getByRole("button", { name: "Ajukan akses" }).click();

  await expect(
    dialog.getByText(/Permintaan akses berhasil dikirim!/),
  ).toBeVisible();
  const profile = signupProfile(env, email);
  SIGNED_UP.push(profile.id);
  expect({ role: profile.role, status: profile.status }).toEqual({
    role: "leader",
    status: "pending",
  });
  expect(blocked).toEqual([]);
});
