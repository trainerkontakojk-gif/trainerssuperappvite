import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { SIDAK_HOME_MOCKS } from "./helpers/sidakHomeFixture";

/**
 * Header, drawer, dan fokus shell — hermetic.
 *
 * Kontrak (rencana `plans/markdown/shell-beranda-redesign.md`, hasil C dan F):
 * - breadcrumb memakai label "Beranda" untuk `/dashboard`;
 * - skip link membawa fokus ke konten halaman;
 * - setelah navigasi lewat menu, fokus pindah ke `h1` halaman baru (atau ke
 *   region konten bila halaman tidak punya `h1`) dan `document.title` ikut
 *   berubah;
 * - drawer ponsel adalah dialog berlabel, memakai daftar navigasi yang sama,
 *   dan tidak menggandakan id dengan sidebar.
 */

const EMPTY_TREND = {
  labels: [],
  totalData: [],
  serviceData: {},
  activeServices: [],
  serviceSummary: {},
  totalSummary: { totalDefects: 0, auditedAgents: 0, activeServiceCount: 0 },
};

const DASHBOARD_MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/sidak/dashboard/available-years",
    body: { success: true, data: [2026] },
  },
  {
    method: "GET",
    path: "/api/v1/sidak/dashboard/trend",
    body: { success: true, data: EMPTY_TREND },
  },
  {
    method: "GET",
    path: "/api/v1/admin/activity-logs",
    body: { success: true, data: [] },
  },
  {
    method: "GET",
    path: "/api/v1/home/attention",
    body: { success: true, data: { items: [], partial: false } },
  },
];

const SHELL_MOCKS: readonly ApiMock[] = [
  ...DASHBOARD_MOCKS,
  ...PROFILER_MOCKS,
  ...SIDAK_HOME_MOCKS,
];

test.describe("Header, drawer, dan fokus shell", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("breadcrumb Beranda dan judul dokumen di /dashboard", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(
      breadcrumb.getByText("Beranda", { exact: true }),
    ).toHaveAttribute("aria-current", "page", { timeout: 20000 });
    await expect(
      breadcrumb.getByText("Dashboard", { exact: true }),
    ).toHaveCount(0);
    await expect(page).toHaveTitle("Beranda · Trainers SuperApp");
    expectHermetic(audit);
  });

  test("skip link adalah tab stop pertama dan membawa fokus ke konten", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    await expect(
      page
        .getByRole("navigation", { name: "Navigasi utama" })
        .getByRole("link", { name: "Beranda", exact: true }),
    ).toBeVisible({ timeout: 20000 });

    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Lewati ke konten" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("region", { name: "Konten halaman" }),
    ).toBeFocused();
    expectHermetic(audit);
  });

  test("navigasi lewat sidebar memindahkan fokus ke h1 dan mengubah judul", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    const nav = page.getByRole("navigation", { name: "Navigasi utama" });
    await nav
      .getByRole("link", { name: "KTP", exact: true })
      .click({ timeout: 20000 });
    await expect(page).toHaveURL(/\/profiler$/);
    await expect(page.locator("h1").first()).toBeFocused();
    await expect(page).toHaveTitle("KTP · Trainers SuperApp");

    await nav.getByRole("link", { name: "Beranda", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Trainer/ }),
    ).toBeFocused();
    await expect(page).toHaveTitle("Beranda · Trainers SuperApp");

    await nav.getByRole("button", { name: "SIDAK", exact: true }).click();
    await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/sidak\/dashboard$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard", exact: true }),
    ).toBeFocused();
    await expect(page).toHaveTitle("Dashboard · Trainers SuperApp");
    expectHermetic(audit);
  });

  test("halaman yang modulnya lambat dimuat tetap mendapat fokus h1", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    // Slow network: the lazy KTP page module arrives well after the old page
    // has stopped rendering, longer than any fixed wait for a new heading.
    await page.route(/\/src\/routes\/profiler\/index\.tsx/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    const nav = page.getByRole("navigation", { name: "Navigasi utama" });
    await nav
      .getByRole("link", { name: "KTP", exact: true })
      .click({ timeout: 20000 });
    await expect(page).toHaveURL(/\/profiler$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Peserta 2026" }),
    ).toBeFocused({ timeout: 10000 });
    expectHermetic(audit);
  });

  test("drawer ponsel: dialog berlabel, navigasi bersama, tanpa id ganda, Esc menutup", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    const opener = page.getByRole("button", { name: "Buka menu navigasi" });
    await opener.click({ timeout: 20000 });

    const drawer = page.getByRole("dialog", { name: "Menu navigasi" });
    await expect(drawer).toBeVisible();
    await expect(
      drawer.getByRole("link", { name: "KETIK", exact: true }),
    ).toHaveAccessibleDescription("Simulasi chat");
    await expect(drawer.getByText("Modul", { exact: true })).toBeVisible();
    await expect(
      drawer.getByRole("link", { name: /Pengaturan akun/ }),
    ).toBeVisible();

    const duplicateIds = await page.evaluate(() => {
      const seen = new Map<string, number>();
      for (const el of document.querySelectorAll("[id]")) {
        seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
      }
      return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
    });
    expect(duplicateIds).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
    expectHermetic(audit);
  });

  test("tautan akun di Menu ponsel membuka pengaturan akun", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: SHELL_MOCKS,
    });
    await page
      .getByRole("button", { name: "Buka menu navigasi" })
      .click({ timeout: 20000 });
    const drawer = page.getByRole("dialog", { name: "Menu navigasi" });
    await drawer.getByRole("link", { name: /Pengaturan akun/ }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(drawer).toBeHidden();
    expectHermetic(audit);
  });
});
