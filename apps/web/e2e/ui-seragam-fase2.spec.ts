import { expect, test, type Page } from "@playwright/test";
import { openHermeticShell } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Tahap 2 audit tampilan (mockup "judul dan pesan galat seragam", disetujui
 * Fajar 2026-12-12): satu ukuran judul halaman (28px, 22px di HP, Outfit) dan
 * satu pola galat tanpa latar merah muda. `/api` sengaja tidak dimock.
 */

const ADMIN = { role: "admin" } as const;

const PAGES = [
  "/sidak/ranking",
  "/tna",
  "/monitoring",
  "/dashboard/users",
  "/account",
  "/ketik/history",
  "/profiler",
];

async function h1Style(page: Page) {
  const h1 = page.locator("main h1").first();
  await expect(h1).toBeVisible({ timeout: 15000 });
  return h1.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: cs.fontSize, family: cs.fontFamily.split(",")[0].replace(/"/g, "") };
  });
}

function rgb(value: string): [number, number, number] {
  const m = value.match(/\d+(\.\d+)?/g)?.map(Number) ?? [0, 0, 0];
  return [m[0], m[1], m[2]];
}

test.describe("Judul dan pesan galat seragam (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  for (const path of PAGES) {
    test(`${path}: judul 28px Outfit di desktop, 22px di HP`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openHermeticShell(page, { path, auth: ADMIN, waitForUrl: /.*/ });
      expect(await h1Style(page)).toEqual({ size: "28px", family: "Outfit" });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(async () => (await h1Style(page)).size).toBe("22px");
    });
  }

  for (const path of ["/dashboard", "/tna", "/sidak/dashboard"]) {
    test(`${path}: galat bagian tanpa latar merah muda`, async ({ page }) => {
      await openHermeticShell(page, { path, auth: ADMIN, waitForUrl: /.*/ });
      const panel = page.getByRole("alert").first();
      await expect(panel).toBeVisible({ timeout: 15000 });
      const bg = rgb(await panel.evaluate((el) => getComputedStyle(el).backgroundColor));
      expect(Math.max(...bg) - Math.min(...bg)).toBeLessThan(12);
      await expect(panel.getByRole("button", { name: "Coba lagi" })).toBeVisible();
    });
  }

  test("/sidak/dashboard: galat ditulis sebagai kalimat, bukan 'Gagal memuat data'", async ({
    page,
  }) => {
    await openHermeticShell(page, { path: "/sidak/dashboard", auth: ADMIN, waitForUrl: /.*/ });
    await expect(page.getByRole("alert")).toContainText("Data dashboard belum bisa dimuat", {
      timeout: 15000,
    });
    await expect(page.getByText("Gagal memuat data", { exact: true })).toHaveCount(0);
  });

  test("404: tombol utama hitam dan judul 28px", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHermeticShell(page, { path: "/halaman-tidak-ada", auth: ADMIN, waitForUrl: /.*/ });
    await expect(page.getByRole("heading", { level: 1, name: "Halaman tidak ditemukan" })).toBeVisible({
      timeout: 15000,
    });
    expect(await h1Style(page)).toEqual({ size: "28px", family: "Outfit" });
    const cta = page.getByRole("link", { name: "Kembali ke Beranda" });
    const bg = rgb(await cta.evaluate((el) => getComputedStyle(el).backgroundColor));
    expect(Math.max(...bg)).toBeLessThan(40);
  });
});
