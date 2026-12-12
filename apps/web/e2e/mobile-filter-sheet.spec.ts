import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  FIXED_NOW,
  YEAR,
  DASHBOARD_READY_MOCKS,
} from "./helpers/sidakDashboardInsightsHarness";
import { emptyTimeProfile } from "./helpers/sidakTimeProfileFixture";

/**
 * Filter SIDAK di HP (redesign mobile tahap 2,
 * `plans/markdown/mobile-redesign.md`) — hermetic.
 *
 * Di 390px filter tidak lagi ditumpuk selebar layar: satu tombol berisi
 * cakupan aktif membuka lembar "Filter" berisi kontrol yang sama. Indikator
 * utama terlihat di layar pertama. Di desktop filter tetap sebaris.
 */

test.describe("filter SIDAK di HP", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
  });

  test("Dashboard 390px: tombol cakupan, lembar filter, angka di layar pertama", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_READY_MOCKS,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?"]);

    const trigger = page.getByRole("button", { name: /^Ubah filter:/ });
    await expect(trigger).toBeVisible({ timeout: 20000 });
    await expect(trigger).toContainText("Call");
    await expect(trigger).toContainText(String(YEAR));
    // Kontrol filter tidak tampil sebaris di HP.
    await expect(page.getByRole("combobox", { name: "Layanan" })).toHaveCount(0);
    // Indikator utama terlihat tanpa menggulir.
    await expect(
      page.getByRole("region", { name: "Indikator utama" }),
    ).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("dashboard-390.png") });

    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("combobox", { name: "Layanan" })).toContainText(
      "Call",
    );
    await expect(sheet.getByRole("combobox", { name: "Tahun" })).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: /^Rentang bulan/ }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("sheet-390.png") });
    // Filter langsung berlaku saat diubah, jadi tombol bawah hanya menutup
    // lembar dan berlabel "Selesai" (review desain 12 Des, temuan 9).
    await expect(
      sheet.getByRole("button", { name: "Tampilkan hasil" }),
    ).toHaveCount(0);
    // Lembar masuk dengan easing ease-out eksponensial (token --ease-sheet).
    expect(
      await page
        .locator(".filter-sheet")
        .evaluate((el) => getComputedStyle(el).transitionTimingFunction),
    ).toContain("cubic-bezier(0.32, 0.72, 0, 1)");
    await sheet.getByRole("button", { name: "Selesai" }).click();
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
    expectHermetic(audit);
  });

  test("Heatmap 390px: filter jadi satu tombol, kalender tanpa geser halaman", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/sidak/heatmap",
      apiMocks: DASHBOARD_READY_MOCKS,
      beforeNavigate: async (p) => {
        await p.route("**/api/v1/sidak/heatmap/time-profile?*", (route) =>
          route.fulfill({
            json: {
              success: true,
              data: emptyTimeProfile(new URL(route.request().url()).searchParams),
            },
          }),
        );
      },
    });
    await waitForMockedApi(audit, ["/sidak/heatmap"]);
    const trigger = page.getByRole("button", { name: /^Ubah filter:/ });
    await expect(trigger).toBeVisible({ timeout: 20000 });
    await expect(trigger).toContainText("Tanggal layanan");
    await expect(page.getByRole("combobox", { name: "Layanan" })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("heatmap-390.png") });

    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await sheet.getByRole("radio", { name: "Tiket" }).or(
      sheet.getByRole("button", { name: "Tiket" }),
    ).click();
    await sheet.getByRole("button", { name: "Selesai" }).click();
    await expect(trigger).toContainText("per tiket");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expectHermetic(audit);
  });

  test("Dashboard desktop: filter tetap sebaris tanpa tombol cakupan", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_READY_MOCKS,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?"]);
    await expect(page.getByRole("combobox", { name: "Layanan" })).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByRole("button", { name: /^Ubah filter:/ })).toHaveCount(
      0,
    );
    expectHermetic(audit);
  });
});
