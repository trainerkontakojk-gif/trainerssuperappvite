import { expect, test } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import {
  mockTelefunVoiceServer,
  telefunMocks,
} from "./helpers/telefunFixtures";

/**
 * Telefun — model bawaan yang diubah di Monitoring dipakai mulai panggilan
 * berikutnya, juga di halaman Telefun yang sudah terbuka (hermetic).
 */

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  },
  permissions: ["microphone"],
});

const SESSION_ID = "telefun-bawaan-1";
const SETTINGS_PATH = "/api/v1/telefun/settings";
const shared = (modelId: string, revision: string) => ({
  telefunModelId: modelId,
  telefunTransport: "gemini-live",
  telefunDefaultModelId: modelId,
  telefunModelDefaultRevision: revision,
});

test("panggilan berikutnya memakai bawaan baru; gagal membaca pengaturan tidak memulai panggilan", async ({
  page,
}) => {
  await mockTelefunVoiceServer(page, SESSION_ID, []);
  const audit = await openHermeticShell(page, {
    path: "/telefun",
    waitForUrl: /\/telefun/,
    auth: { role: "agent" },
    expectedThirdPartyHosts: ["randomuser.me"],
    apiMocks: [
      ...telefunMocks([], shared("gemini-3.8-live", "revisi-1")),
      {
        method: "POST",
        path: "/api/v1/telefun/sessions",
        body: {
          success: true,
          data: { id: SESSION_ID, simulationSubject: null },
        },
      },
      {
        method: "GET",
        path: "/api/v1/ai/usage/summary",
        body: { success: true, data: null },
      },
    ],
  });
  const start = page.getByRole("button", { name: /^Mulai simulasi/ });
  await expect(start).toBeEnabled({ timeout: 20000 });

  // Setelah halaman terbuka, trainer mengubah bawaan di Monitoring.
  let failing = true;
  await page.route(`**${SETTINGS_PATH}`, (route) =>
    route.fulfill(
      failing
        ? {
            status: 500,
            json: { success: false, error: { code: "DATABASE_ERROR" } },
          }
        : {
            json: { success: true, data: shared("gemini-4-live", "revisi-2") },
          },
    ),
  );
  await start.click();
  await expect(
    page.getByText(/Pengaturan belum bisa diperiksa/).first(),
  ).toBeVisible();

  failing = false;
  const created = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/api/v1/telefun/sessions"),
  );
  await start.click();
  expect((await created).postDataJSON()).toMatchObject({
    telefun_model_id: "gemini-4-live",
  });
  expectHermetic(audit);
});
