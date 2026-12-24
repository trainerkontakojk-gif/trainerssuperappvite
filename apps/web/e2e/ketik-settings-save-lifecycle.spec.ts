import { expect, test } from "@playwright/test";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import {
  openHermeticShell,
  expectHermetic,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { summarizeKetikLanding } from "../src/routes/ketik/utils/landingSummary";

const ok = (data: unknown) => ({ success: true, data });
const globalTemplates = [
  { id: "standard-1", keyword: "salam", content: "Salam standar awal." },
];
const settings = {
  ...DEFAULT_KETIK_SETTINGS,
  globalQuickTemplates: globalTemplates,
  personalQuickTemplates: [],
  quickTemplates: globalTemplates,
};
const version = "2026-11-08T01:00:00.000Z";
const mocks: ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/ketik/settings",
    headers: {
      "x-settings-version": version,
      "x-ketik-templates-version": version,
    },
    body: ok(settings),
  },
  {
    method: "GET",
    path: "/api/v1/ketik/history/summary",
    body: ok(summarizeKetikLanding([])),
  },
  {
    method: "GET",
    path: "/api/v1/ketik/history",
    body: ok({
      items: [],
      nextCursor: null,
      total: 0,
      counts: { all: 0, completed: 0, running: 0, failed: 0, not_started: 0 },
      reviewedCount: 0,
      averageScore: null,
    }),
  },
  {
    method: "GET",
    path: "/api/v1/ketik/assignments/self",
    body: ok({ assignment: null, recipientSettingsVersion: "absent" }),
  },
];

test.beforeAll(() => assertLocalDevOnlyTarget());
test.setTimeout(90000);

test("KETIK settings blocks double save and reset while a save is in flight", async ({
  page,
}) => {
  let settingsWrites = 0;
  let templateWrites = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const audit = await openHermeticShell(page, {
    path: "/ketik",
    auth: { role: "admin" },
    expectedThirdPartyHosts: ["randomuser.me"],
    apiMocks: mocks,
    beforeNavigate: async () => {
      await page.route("**/api/v1/ketik/templates", async (route) => {
        templateWrites++;
        await route.fulfill({ json: ok(null) });
      });
      await page.route("**/api/v1/ketik/settings", async (route) => {
        if (route.request().method() !== "PUT") return route.fallback();
        settingsWrites++;
        await gate;
        await route.fulfill({
          json: ok(null),
          headers: { "x-settings-version": "2026-11-08T01:02:00.000Z" },
        });
      });
    },
  });
  try {
    const menu = page.getByRole("navigation", { name: "Menu KETIK" });
    await expect(menu).toBeVisible({ timeout: 20000 });
    await menu.getByRole("button", { name: /^Pengaturan/ }).click();
    const dialog = page.getByRole("dialog", { name: "Pengaturan KETIK" });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await dialog.getByRole("switch").first().click();
    const save = dialog.getByRole("button", { name: "Simpan", exact: true });
    await save.dblclick();
    await expect.poll(() => settingsWrites).toBe(1);
    const reset = dialog.getByRole("button", {
      name: "Pulihkan bawaan",
      exact: true,
    });
    await expect(reset).toBeDisabled();
    await reset.evaluate((button: HTMLButtonElement) => button.click());
    await expect(
      dialog.getByRole("button", { name: "Menyimpan…" }),
    ).toBeDisabled();
    expect(settingsWrites).toBe(1);
    expect(templateWrites).toBeLessThanOrEqual(1);
    release();
    await expect(dialog).toBeHidden();
    expect(settingsWrites).toBe(1);
    expectHermetic(audit);
  } finally {
    release();
  }
});

test("KETIK template standar disimpan sekali dari editornya, tanpa menulis pengaturan pribadi", async ({
  page,
}) => {
  const templateVersions: string[] = [];
  const contents: string[] = [];
  let personalWrites = 0;
  const audit = await openHermeticShell(page, {
    path: "/ketik",
    auth: { role: "admin" },
    expectedThirdPartyHosts: ["randomuser.me"],
    apiMocks: mocks,
    beforeNavigate: async () => {
      await page.route("**/api/v1/ketik/templates", async (route) => {
        const request = route.request();
        templateVersions.push(
          request.headers()["x-ketik-templates-version"] ?? "",
        );
        contents.push(request.postDataJSON().templates[0].content);
        await route.fulfill(
          contents.length === 1
            ? {
                status: 500,
                json: {
                  success: false,
                  error: {
                    code: "TEMPLATES_SAVE_FAILED",
                    message: "Template standar belum tersimpan.",
                  },
                },
              }
            : {
                json: ok(null),
                headers: {
                  "x-ketik-templates-version": "2026-11-08T01:01:00.000Z",
                },
              },
        );
      });
      await page.route("**/api/v1/ketik/settings", async (route) => {
        if (route.request().method() !== "PUT") return route.fallback();
        personalWrites++;
        await route.fulfill({
          json: ok(null),
          headers: { "x-settings-version": "2026-11-08T01:02:00.000Z" },
        });
      });
    },
  });
  const menu = page.getByRole("navigation", { name: "Menu KETIK" });
  await expect(menu).toBeVisible({ timeout: 20000 });
  await menu.getByRole("button", { name: /^Pengaturan/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pengaturan KETIK" });
  await expect(dialog).toBeVisible({ timeout: 20000 });
  // Perubahan lain yang belum disimpan harus tetap menunggu.
  await dialog.getByRole("switch").first().click();
  await dialog.getByRole("tab", { name: /^Template/ }).click();

  const editor = page.getByRole("dialog", { name: "Ubah template standar" });
  const content = editor.getByRole("textbox", { name: /^Isi template/ });
  const save = editor.getByRole("button", { name: "Simpan template" });
  const edit = dialog.getByRole("button", { name: "Ubah template salam" });

  await edit.click();
  await content.fill("Salam standar yang diperbarui.");
  await save.click();
  // Gagal: isian tetap ada dan bisa dicoba lagi.
  await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  await expect(content).toHaveValue("Salam standar yang diperbarui.");
  await save.click();
  await expect(
    dialog.getByText("Salam standar yang diperbarui.", { exact: true }),
  ).toBeVisible();

  await edit.click();
  await content.fill("Revisi template berikutnya.");
  await save.click();
  await expect(
    dialog.getByText("Revisi template berikutnya.", { exact: true }),
  ).toBeVisible();
  expect(contents).toEqual([
    "Salam standar yang diperbarui.",
    "Salam standar yang diperbarui.",
    "Revisi template berikutnya.",
  ]);
  expect(templateVersions).toEqual([
    version,
    version,
    "2026-11-08T01:01:00.000Z",
  ]);
  expect(personalWrites).toBe(0);
  await expect(dialog.getByText("Belum disimpan")).toBeVisible();

  // Buang perubahan lain, buka lagi: template baru tetap tampil.
  await dialog.getByRole("button", { name: "Tutup pengaturan" }).click();
  await page.getByRole("button", { name: "Buang perubahan" }).click();
  await expect(dialog).toHaveCount(0);
  await menu.getByRole("button", { name: /^Pengaturan/ }).click();
  await dialog.getByRole("tab", { name: /^Template/ }).click();
  await expect(
    dialog.getByText("Revisi template berikutnya.", { exact: true }),
  ).toBeVisible();
  expectHermetic(audit);
});
