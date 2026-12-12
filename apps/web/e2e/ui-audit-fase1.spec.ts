import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openHermeticShell } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Audit tampilan 2026-12-12, tahap 1 (docs/design.md §5 "Muat, kosong, gagal",
 * §5 "Dialog atau halaman", §7). Semua `/api` sengaja tidak dimock, jadi setiap
 * halaman masuk keadaan gagal jaringan: itulah keadaan yang diaudit.
 */

const ADMIN = { role: "admin" } as const;

function recordNativeDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on("dialog", (dialog) => {
    seen.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });
  return seen;
}

test.describe("Audit tampilan tahap 1 (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  for (const path of ["/tna", "/monitoring/harga", "/sidak/settings"]) {
    test(`${path}: gagal jaringan ditulis untuk manusia, bukan "Failed to fetch"`, async ({
      page,
    }) => {
      await openHermeticShell(page, { path, auth: ADMIN, waitForUrl: /.*/ });
      await expect(
        page.getByText(/Periksa koneksi Anda/).first(),
      ).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Failed to fetch/i)).toHaveCount(0);
    });
  }

  for (const path of ["/dashboard", "/tna", "/monitoring", "/sidak/agents"]) {
    test(`${path}: pesan galat lolos kontras WCAG AA`, async ({ page }) => {
      await openHermeticShell(page, { path, auth: ADMIN, waitForUrl: /.*/ });
      await expect(page.getByRole("alert").first()).toBeVisible({
        timeout: 15000,
      });
      const result = await new AxeBuilder({ page })
        .include('[role="alert"]')
        .withRules(["color-contrast"])
        .analyze();
      expect(
        result.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))),
      ).toEqual([]);
    });
  }

  test("/monitoring: tab merujuk panel yang ada", async ({ page }) => {
    await openHermeticShell(page, {
      path: "/monitoring",
      auth: ADMIN,
      waitForUrl: /.*/,
    });
    await expect(page.getByRole("tab", { name: "Riwayat" })).toBeVisible({
      timeout: 15000,
    });
    const result = await new AxeBuilder({ page })
      .withRules(["aria-valid-attr-value"])
      .analyze();
    expect(
      result.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))),
    ).toEqual([]);
  });

  test("/monitoring/harga di HP 390px: halaman tidak bergeser ke samping", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHermeticShell(page, {
      path: "/monitoring/harga",
      auth: ADMIN,
      waitForUrl: /.*/,
    });
    await expect(page.getByText("Harga per model")).toBeVisible({
      timeout: 15000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("/account: logout semua perangkat dikonfirmasi lewat dialog aplikasi", async ({
    page,
  }) => {
    const native = recordNativeDialogs(page);
    await openHermeticShell(page, {
      path: "/account",
      auth: ADMIN,
      waitForUrl: /.*/,
    });
    await page
      .getByRole("button", { name: /Logout dari Semua Perangkat/i })
      .click();
    const dialog = page.getByRole("dialog", {
      name: /Logout dari semua perangkat/i,
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toBeHidden();
    expect(native).toEqual([]);
  });

  test("/profiler: gagal tambah tahun tampil di dialog, bukan alert()", async ({
    page,
  }) => {
    const native = recordNativeDialogs(page);
    await openHermeticShell(page, {
      path: "/profiler",
      auth: ADMIN,
      waitForUrl: /.*/,
    });
    await page.getByRole("button", { name: "Tambah tahun" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Tambah tahun" });
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      /Tahun belum bisa ditambahkan/,
    );
    expect(native).toEqual([]);
  });
});
