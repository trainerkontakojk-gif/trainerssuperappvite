/**
 * Tanda simpan berhasil di Input temuan SIDAK (rencana
 * `plans/markdown/tanda-simpan.md`).
 *
 * Kontrak:
 * - Pesan berhasil (`StatePanel` type success) memakai centang hijau
 *   (`[data-slot="success-check"]`) sebagai ganti titik. Panel masuk pelan
 *   (`state-panel-in`) dan garis centangnya tergambar (`success-check-draw`).
 * - Saat pesan berhasil ditutup oleh timer halaman, panel diberi
 *   `data-leaving="true"` dan memudar keluar (`state-panel-out`) sebelum
 *   dilepas dari DOM.
 * - Blok tiket yang baru disimpan atau diubah diberi `data-just-saved` dan sorot
 *   hijau yang memudar (`temuan-saved-*`, 1.8s), lalu atribut itu hilang.
 * - `prefers-reduced-motion: reduce`: centang tampil utuh tanpa gerak, panel
 *   dan blok tiket tanpa animasi, pesan tetap hilang sendiri.
 * Semua `/api` di-mock lewat harness fail-closed `sidakTemuanDatesHarness`.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  allRows,
  expectIsolation,
  FIXTURE,
  openInputAudit,
  resetStore,
  selectPeriod,
  startAudit,
} from "./helpers/sidakTemuanDatesHarness";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

test.beforeEach(() => {
  resetStore();
});

async function openForm(page: Page) {
  const audit = startAudit();
  await openInputAudit(page, audit);
  await selectPeriod(page);
  await page.getByRole("button", { name: "Tambah temuan" }).first().click();
  return audit;
}

async function pickParameter(page: Page, index: number, name: string) {
  await page
    // Dropdown parameter milik form; pemilih di bar konteks (fieldset) dikecualikan.
    .locator('button[aria-haspopup="listbox"]:not(fieldset *)')
    .nth(index)
    .click();
  await page.getByRole("option", { name }).first().click();
}

async function saveNewFinding(page: Page, ticket: string) {
  await page.getByPlaceholder(/Contoh: L/).fill(ticket);
  await pickParameter(page, 0, FIXTURE.indicators[0]!.name);
  await page.getByRole("button", { name: /Simpan Temuan/ }).click();
  await expect.poll(() => allRows().length).toBeGreaterThan(0);
}

function successPanel(page: Page): Locator {
  return page.locator('[data-slot="state-panel"][data-state="success"]');
}

function ticketCard(page: Page, ticket: string): Locator {
  return page
    .getByTestId("temuan-group-grid")
    .getByRole("listitem")
    .filter({ hasText: ticket });
}

function animationName(locator: Locator): Promise<string> {
  return locator.evaluate((el) => getComputedStyle(el).animationName);
}

/**
 * Catat apakah panel berhasil pernah diberi `data-leaving="true"` dan nama
 * animasinya saat itu. Masa keluar hanya 0.2s, jadi dicatat lewat
 * MutationObserver, bukan polling.
 */
async function watchLeaving(page: Page) {
  await page.evaluate(() => {
    const seen: { leaving: boolean; animation: string } = {
      leaving: false,
      animation: "",
    };
    (window as unknown as { __leaving: typeof seen }).__leaving = seen;
    const check = () => {
      const el = document.querySelector<HTMLElement>(
        '[data-slot="state-panel"][data-state="success"][data-leaving="true"]',
      );
      if (el && !seen.leaving) {
        seen.leaving = true;
        seen.animation = getComputedStyle(el).animationName;
      }
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-leaving"],
    });
    check();
  });
}

function leavingSeen(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __leaving: { leaving: boolean; animation: string };
        }
      ).__leaving,
  );
}

test.describe("Tanda simpan berhasil: gerak biasa", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("HP: simpan temuan baru menampilkan centang yang tergambar dan sorot tiket", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const audit = await openForm(page);
    await saveNewFinding(page, "TKT-5001");

    const panel = successPanel(page);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("tersimpan");
    const check = panel.locator('[data-slot="success-check"]');
    await expect(check).toBeVisible();
    expect(await animationName(panel)).toContain("state-panel-in");
    expect(await animationName(check.locator("path"))).toContain(
      "success-check-draw",
    );

    const card = ticketCard(page, "TKT-5001");
    await expect(card).toHaveAttribute("data-just-saved", /^(a|b)$/);
    expect(await animationName(card)).toMatch(/temuan-saved-(a|b)/);
    // Sorot hanya sebentar: atributnya dilepas setelah animasi 1.8s.
    await expect(card).not.toHaveAttribute("data-just-saved", /.*/, {
      timeout: 5000,
    });

    expectIsolation(audit);
  });

  test("desktop: ubah temuan menyorot tiket itu, lalu pesan memudar keluar", async ({
    page,
  }) => {
    // Menunggu dua pesan berhasil habis (6 dtk dan 3 dtk) butuh lebih dari 30 dtk bawaan di CI yang padat.
    test.setTimeout(60000);
    await page.setViewportSize(DESKTOP);
    const audit = await openForm(page);
    await saveNewFinding(page, "TKT-5002");
    // Tunggu pesan simpan pertama selesai supaya yang diamati pesan ubah.
    await expect(successPanel(page)).toHaveCount(0, { timeout: 9000 });
    await expect(ticketCard(page, "TKT-5002")).not.toHaveAttribute(
      "data-just-saved",
      /.*/,
      { timeout: 5000 },
    );

    await page
      .getByRole("button", { name: /^Ubah temuan/ })
      .first()
      .click();
    await page.getByRole("button", { name: /^Simpan$/ }).click();

    const panel = successPanel(page);
    await expect(panel).toContainText("diperbarui");
    await expect(panel.locator('[data-slot="success-check"]')).toBeVisible();
    const card = ticketCard(page, "TKT-5002");
    await expect(card).toHaveAttribute("data-just-saved", /^(a|b)$/);
    expect(await animationName(card)).toMatch(/temuan-saved-(a|b)/);

    await watchLeaving(page);
    await expect(panel).toHaveCount(0, { timeout: 6000 });
    const seen = await leavingSeen(page);
    expect(seen.leaving, "panel memudar dulu sebelum dilepas").toBe(true);
    expect(seen.animation).toContain("state-panel-out");

    expectIsolation(audit);
  });
});

test.describe("Tanda simpan berhasil: reduced motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("centang tampil utuh tanpa gerak dan pesan tetap hilang sendiri", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const audit = await openForm(page);
    await saveNewFinding(page, "TKT-5003");

    const panel = successPanel(page);
    const check = panel.locator('[data-slot="success-check"]');
    await expect(check).toBeVisible();
    expect(await animationName(panel)).toBe("none");
    const tick = check.locator("path");
    expect(await animationName(tick)).toBe("none");
    expect(
      await tick.evaluate(
        (el) => parseFloat(getComputedStyle(el).strokeDashoffset) || 0,
      ),
    ).toBe(0);

    const card = ticketCard(page, "TKT-5003");
    await expect(card).toBeVisible();
    expect(await animationName(card)).toBe("none");

    await expect(panel).toHaveCount(0, { timeout: 9000 });

    expectIsolation(audit);
  });
});
