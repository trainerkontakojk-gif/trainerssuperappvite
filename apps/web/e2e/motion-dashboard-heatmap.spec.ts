import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  DASHBOARD_MOCKS,
  FIXED_NOW,
  YEAR,
} from "./helpers/sidakDashboardInsightsHarness";

/**
 * Animasi Dashboard dan Heatmap SIDAK (rencana
 * `plans/markdown/animasi-dashboard-heatmap.md`).
 *
 * Kontrak: angka KPI dan ringkasan menghitung naik ke nilai akhir, batang per
 * hari tumbuh dari bawah berurutan, batang parameter dan batang "Per hari"
 * tumbuh setelah terlihat, kotak kalender muncul bergelombang per kolom,
 * tanggal terpilih diberi cincin dan keterangannya muncul pelan. Dengan
 * `prefers-reduced-motion: reduce` semua itu mati dan angka langsung tampil
 * di nilai akhir. Semua `/api` di-mock.
 */

const PHONE = { width: 390, height: 844 };

/** Nama, jeda, dan durasi transisi animasi CSS sebuah elemen (computed). */
function motionOf(locator: Locator, pseudo?: "::after") {
  return locator.evaluate((el, which) => {
    const style = getComputedStyle(el, which ?? null);
    return {
      name: style.animationName,
      delay: style.animationDelay,
      transition: style.transitionDuration,
    };
  }, pseudo);
}

/**
 * Catat setiap teks angka yang pernah tampil di `selector` sejak halaman
 * dibuka, supaya angka antara saat menghitung naik bisa dibuktikan.
 */
async function recordTexts(page: Page, selector: string) {
  await page.addInitScript((sel) => {
    const seen: string[][] = [];
    (window as unknown as { __seenTexts: string[][] }).__seenTexts = seen;
    new MutationObserver(() => {
      const texts = Array.from(document.querySelectorAll(sel), (el) =>
        (el.textContent ?? "").trim(),
      );
      if (texts.length > 0) seen.push(texts);
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, selector);
}

function seenTexts(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __seenTexts: string[][] }).__seenTexts,
  );
}

const KPI_VALUE = ".sidak-kpi-value";
const STAT_TOTAL = '[data-testid="heatmap-stat-total"] .heatmap-stat-value';

async function openDashboard(page: Page) {
  const audit = await openHermeticShell(page, {
    path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&dari=4&sampai=5&tim=ALL`,
    apiMocks: DASHBOARD_MOCKS,
  });
  await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
  const kpis = page.getByRole("region", { name: "Indikator utama" });
  await expect(kpis.locator(KPI_VALUE)).toHaveCount(4, { timeout: 20000 });
  return { audit, kpis };
}

/** Temuan tersebar di beberapa hari supaya kalender dan "Per hari" berisi. */
const HEATMAP_DAYS = [
  { date: `${YEAR}-01-05`, count: 6 },
  { date: `${YEAR}-03-11`, count: 4 },
  { date: `${YEAR}-05-02`, count: 8 },
  { date: `${YEAR}-05-06`, count: 2 },
];
const HEATMAP_TOTAL = 20;

const HEATMAP_MOCKS: ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: { success: true, data: {} },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/heatmap\?/,
    body: {
      success: true,
      data: {
        mode: "agent",
        year: YEAR,
        serviceType: null,
        dateBasis: "tanggal_layanan",
        countBy: "parameter",
        agentId: null,
        days: HEATMAP_DAYS,
        totalFindings: HEATMAP_TOTAL,
        missingDateFindingsAllPeriods: 0,
      },
    },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/heatmap\/time-profile\?/,
    body: {
      success: true,
      data: {
        year: YEAR,
        serviceType: null,
        agentId: null,
        countBy: "parameter",
        hoursByService: [],
        hours: null,
        durations: null,
        notApplicable: 0,
      },
    },
  },
];

async function openHeatmap(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/sidak/heatmap",
    apiMocks: HEATMAP_MOCKS,
    waitForUrl: /\/sidak\/heatmap(\?|$)/,
  });
  const calendar = page.getByRole("grid", { name: `Kalender temuan ${YEAR}` });
  await expect(calendar).toBeVisible({ timeout: 20000 });
  return { audit, calendar };
}

test.describe("Animasi Dashboard dan Heatmap SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
    await page.setViewportSize(PHONE);
  });

  test.describe("gerak normal", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    });

    test("Dashboard: angka KPI menghitung naik, batang per hari tumbuh berurutan, batang parameter tumbuh setelah terlihat", async ({
      page,
    }) => {
      await recordTexts(page, KPI_VALUE);
      const { audit, kpis } = await openDashboard(page);

      const values = kpis.locator(KPI_VALUE);
      await expect(values.nth(0)).toHaveText("108");
      await expect(values.nth(2)).toHaveText("92,4%");
      const seen = await seenTexts(page);
      expect(seen.at(-1)).toEqual(["108", "41", "92,4%", "65,0%"]);
      expect(seen.some((texts) => texts[0] !== "108")).toBe(true);

      const weekly = page.locator(".sidak-weekday-col");
      await expect(weekly).toHaveCount(7);
      expect(await motionOf(weekly.nth(0))).toMatchObject({
        transition: "0.4s",
      });
      const fills = page.locator(".sidak-weekday-fill");
      expect(await motionOf(fills.nth(0))).toMatchObject({
        name: "sidak-grow-y",
        delay: "0s",
      });
      expect(await motionOf(fills.nth(1))).toMatchObject({
        name: "sidak-grow-y",
        delay: "0.04s",
      });

      const ranking = page.locator("ol.sidak-bar-list");
      await ranking.scrollIntoViewIfNeeded();
      await expect(ranking).toHaveAttribute("data-shown", "");
      const bar = ranking.locator(".sidak-bar-fill").first();
      expect(await motionOf(bar)).toMatchObject({
        name: "sidak-grow-x",
        delay: "0s",
        transition: "0.4s",
      });
      expectHermetic(audit);
    });

    test("Heatmap: kotak muncul per kolom, angka menghitung naik, pilihan diberi cincin, batang per hari tumbuh", async ({
      page,
    }) => {
      await recordTexts(page, STAT_TOTAL);
      const { audit, calendar } = await openHeatmap(page);

      await expect(page.locator(STAT_TOTAL)).toHaveText(
        String(HEATMAP_TOTAL),
      );
      const seen = await seenTexts(page);
      expect(seen.at(-1)).toEqual([String(HEATMAP_TOTAL)]);
      expect(seen.some((texts) => texts[0] !== String(HEATMAP_TOTAL))).toBe(
        true,
      );

      // 1 Jan di kolom kotak pertama; 12 Jan dua kolom sesudahnya (6 ms/kolom).
      const first = calendar.locator(`[data-date="${YEAR}-01-01"]`);
      const third = calendar.locator(`[data-date="${YEAR}-01-12"]`);
      expect(await motionOf(first)).toMatchObject({
        name: "sidak-cell-in",
        delay: "0s",
      });
      expect(await motionOf(third)).toMatchObject({
        name: "sidak-cell-in",
        delay: "0.012s",
      });

      const day = calendar.locator(`[data-date="${YEAR}-05-02"]`);
      await day.click();
      const line = page.getByTestId("heatmap-selected-day");
      await expect(line).toContainText("8");
      expect(await motionOf(line)).toMatchObject({ name: "motion-fade" });
      expect(await motionOf(day, "::after")).toMatchObject({
        name: "sidak-ring-in",
      });

      const pattern = page.getByRole("list", {
        name: `Temuan per hari dalam minggu ${YEAR}`,
      });
      await pattern.scrollIntoViewIfNeeded();
      await expect(pattern).toHaveAttribute("data-shown", "");
      expect(
        await motionOf(pattern.locator(".sidak-bar-fill").first()),
      ).toMatchObject({ name: "sidak-grow-x", delay: "0s" });
      expectHermetic(audit);
    });
  });

  test.describe("prefers-reduced-motion: reduce", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("Dashboard: tanpa animasi dan angka langsung di nilai akhir", async ({
      page,
    }) => {
      await recordTexts(page, KPI_VALUE);
      const { audit, kpis } = await openDashboard(page);

      await expect(kpis.locator(KPI_VALUE).nth(0)).toHaveText("108");
      const seen = await seenTexts(page);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((texts) => texts.join("|") === "108|41|92,4%|65,0%")).toBe(
        true,
      );

      expect((await motionOf(page.locator(".sidak-weekday-fill").first())).name).toBe(
        "none",
      );
      expect(
        (await motionOf(page.locator(".sidak-weekday-col").first())).transition,
      ).toBe("0s");

      const ranking = page.locator("ol.sidak-bar-list");
      await ranking.scrollIntoViewIfNeeded();
      const bar = ranking.locator(".sidak-bar-fill").first();
      expect((await motionOf(bar)).name).toBe("none");
      expect(await bar.evaluate((el) => getComputedStyle(el).transform)).toBe(
        "none",
      );
      expectHermetic(audit);
    });

    test("Heatmap: tanpa animasi dan angka langsung di nilai akhir", async ({
      page,
    }) => {
      await recordTexts(page, STAT_TOTAL);
      const { audit, calendar } = await openHeatmap(page);

      await expect(page.locator(STAT_TOTAL)).toHaveText(
        String(HEATMAP_TOTAL),
      );
      const seen = await seenTexts(page);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((texts) => texts[0] === String(HEATMAP_TOTAL))).toBe(
        true,
      );

      const day = calendar.locator(`[data-date="${YEAR}-05-02"]`);
      expect((await motionOf(day)).name).toBe("none");
      await day.click();
      expect(
        (await motionOf(page.getByTestId("heatmap-selected-day"))).name,
      ).toBe("none");
      expect((await motionOf(day, "::after")).name).toBe("none");

      const pattern = page.getByRole("list", {
        name: `Temuan per hari dalam minggu ${YEAR}`,
      });
      await pattern.scrollIntoViewIfNeeded();
      const bar = pattern.locator(".sidak-bar-fill").first();
      expect((await motionOf(bar)).name).toBe("none");
      expect(await bar.evaluate((el) => getComputedStyle(el).transform)).toBe(
        "none",
      );
      expectHermetic(audit);
    });
  });
});
