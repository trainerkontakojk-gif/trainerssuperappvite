import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { telefunMocks } from "./helpers/telefunFixtures";

/**
 * Telefun: bila pengaturan gagal dimuat, layar tidak boleh memakai bawaan
 * diam-diam, karena menyimpannya menimpa skenario milik pengguna (hermetic).
 */

const SETTINGS_PATH = "/api/v1/telefun/settings";
const SKENARIO = "Skenario buatan sendiri";
const MILIK_SENDIRI = {
  scenarios: [
    {
      id: "s-milik-sendiri",
      category: "Uji",
      title: SKENARIO,
      instruction: "Tanyakan status laporan.",
      script: "",
      isActive: true,
    },
  ],
};

const GAGAL_DIMUAT: readonly ApiMock[] = [
  {
    method: "GET",
    path: SETTINGS_PATH,
    status: 500,
    body: {
      success: false,
      error: {
        code: "DATABASE_ERROR",
        message: "Gagal memuat pengaturan Telefun.",
      },
    },
  },
  {
    method: "PUT",
    path: SETTINGS_PATH,
    body: { success: true, data: null },
  },
  ...telefunMocks([]).filter((mock) => mock.path !== SETTINGS_PATH),
];

const tombolPengaturan = (page: Page) =>
  page
    .getByRole("navigation", { name: "Menu Telefun" })
    .getByRole("button", { name: /^Pengaturan/ });

async function bukaDenganPengaturanGagal(page: Page) {
  const gagal = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === SETTINGS_PATH &&
      response.status() === 500,
  );
  const audit = await openHermeticShell(page, {
    path: "/telefun",
    waitForUrl: /\/telefun/,
    auth: { role: "agent" },
    apiMocks: GAGAL_DIMUAT,
  });
  await gagal;
  return audit;
}

test(
  "pengaturan yang gagal dimuat tidak bisa disunting sampai berhasil dimuat ulang",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    const audit = await bukaDenganPengaturanGagal(page);

    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Pengaturan belum bisa dimuat" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(tombolPengaturan(page)).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath("gagal-dimuat.png") });

    await page.route(`**${SETTINGS_PATH}`, (route) =>
      route.fulfill({ json: { success: true, data: MILIK_SENDIRI } }),
    );
    await page.getByRole("button", { name: "Coba muat pengaturan" }).click();
    await expect(tombolPengaturan(page)).toBeEnabled();
    await expect(page.getByText("Pengaturan belum bisa dimuat")).toHaveCount(0);

    await tombolPengaturan(page).click();
    await expect(
      page
        .getByRole("dialog", { name: "Pengaturan Telefun" })
        .getByText(SKENARIO)
        .first(),
    ).toBeVisible();
    expectHermetic(audit);
  },
);

// Bukti sementara untuk perilaku lama; dihapus di commit perbaikannya.
test("BUKTI: menyimpan setelah gagal dimuat mengirim skenario bawaan", async ({
  page,
}) => {
  await bukaDenganPengaturanGagal(page);
  await tombolPengaturan(page).click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Pengaturan Telefun" });
  await dialog.getByRole("tab", { name: /^Sesi & AI/ }).click();
  await dialog.getByRole("combobox", { name: "Model AI" }).click();
  await page.getByRole("option", { name: /Gemini 4 Live/ }).click();
  const saved = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      new URL(request.url()).pathname === SETTINGS_PATH,
  );
  await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
  const body = (await saved).postDataJSON() as {
    scenarios: { title: string }[];
  };
  expect(body.scenarios.length).toBeGreaterThan(0);
  expect(body.scenarios.map(({ title }) => title)).not.toContain(SKENARIO);
});
