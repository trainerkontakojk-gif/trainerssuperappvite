import { expect, test, type Locator, type Page } from "@playwright/test";
import { withPositions } from "./helpers/rankingPositions";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { monthRangeTrigger, pickMonthRange } from "./helpers/pickMonthRange";

/**
 * Animasi Beranda dan Ranking (rencana `plans/markdown/animasi-beranda-ranking.md`).
 *
 * Kontrak: baris muncul berurutan, angka menghitung naik ke nilai akhir,
 * garis tren digambar ulang saat rentang diganti, batang layanan tumbuh
 * setelah terlihat, penanda tab Ranking bergeser ke tab aktif, isi tab dan
 * titik matriks muncul pelan. Dengan `prefers-reduced-motion: reduce` semua
 * itu mati dan angka langsung tampil di nilai akhir. Semua `/api` di-mock.
 */

// Jam dipatok ke Oktober 2026 supaya rentang bawaan Beranda = Jan–Okt 2026.
const NOW = new Date("2026-10-05T05:00:00Z");
const PHONE = { width: 390, height: 844 };

const PERIODS = [
  { month: 8, label: "Agu 26", call: 25, chat: 15, audited: 20 },
  { month: 9, label: "Sep 26", call: 18, chat: 12, audited: 28 },
];

function trendSeries() {
  return {
    labels: PERIODS.map((p) => p.label),
    totalData: PERIODS.map((p) => p.call + p.chat),
    serviceData: {
      call: PERIODS.map((p) => p.call),
      chat: PERIODS.map((p) => p.chat),
    },
    activeServices: ["call", "chat"],
    serviceSummary: {
      call: { totalDefects: 18, auditedAgents: 20 },
      chat: { totalDefects: 12, auditedAgents: 12 },
    },
    totalSummary: {
      totalDefects: 30,
      auditedAgents: 32,
      activeServiceCount: 2,
    },
    periodStats: PERIODS.map((p) => ({
      id: `period-${p.month}`,
      label: p.label,
      totalDefects: p.call + p.chat,
      auditedAgents: p.audited,
      serviceStats: {
        call: { totalDefects: p.call, auditedAgents: p.audited },
        chat: { totalDefects: p.chat, auditedAgents: p.audited },
      },
    })),
  };
}

/** Rentang Sep–Okt dipakai untuk mengganti rentang; totalnya sengaja lain. */
function shortSeries() {
  return {
    ...trendSeries(),
    labels: ["Sep 26", "Okt 26"],
    totalData: [20, 10],
    serviceData: { call: [12, 6], chat: [8, 4] },
    periodStats: [
      { label: "Sep 26", total: 20 },
      { label: "Okt 26", total: 10 },
    ].map((p, i) => ({
      id: `short-${i}`,
      label: p.label,
      totalDefects: p.total,
      auditedAgents: 20,
      serviceStats: {},
    })),
  };
}

const trendQuery = (start: number, end: number) =>
  new RegExp(
    `^/api/v1/sidak/dashboard/trend\\?(?=.*\\byear=2026\\b)(?=.*\\bstartMonth=${start}\\b)(?=.*\\bendMonth=${end}\\b)`,
  );

const HOME_MOCKS: ApiMock[] = [
  {
    method: "GET",
    path: trendQuery(1, 10),
    body: { success: true, data: trendSeries() },
  },
  {
    method: "GET",
    path: trendQuery(9, 10),
    body: { success: true, data: shortSeries() },
  },
  {
    method: "GET",
    path: "/api/v1/admin/activity-logs",
    body: { success: true, data: [] },
  },
  {
    method: "GET",
    path: "/api/v1/home/attention",
    body: {
      success: true,
      data: {
        partial: false,
        items: [
          { kind: "leader_access_pending", count: 3, scope: "all" },
          {
            kind: "agents_below_target",
            count: 12,
            scope: "all",
            period: { year: 2026, month: 9 },
          },
          {
            kind: "qa_period_missing",
            count: 1,
            scope: "all",
            period: { year: 2026, month: 10 },
          },
        ],
      },
    },
  },
  {
    method: "POST",
    path: "/api/v1/sidak/dashboard/forecast",
    body: { success: true, data: { status: "missing", snapshot: null } },
  },
];

const YEAR = new Date().getFullYear();
const RANKINGS = ["Ani", "Budi", "Cici", "Dedi"].map((nama, i) => ({
  agentId: `agent-${i}`,
  nama,
  batch: "Batch A",
  tim: "Tim Call",
  defects: 20 - i * 4,
  score: 80 + i * 5,
  hasCritical: false,
  criticalFindings: 0,
  sessions: 6,
  parameterFindings: { Salam: 20 - i * 4 },
  rank: i + 1,
}));

const RANKING_MOCKS: ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: { success: true, data: {} },
  },
  {
    method: "GET",
    path: "/api/v1/sidak/ranking",
    body: {
      success: true,
      data: {
        rankings: withPositions(RANKINGS),
        periods: [{ id: "period-1", month: 5, year: YEAR }],
        folders: [],
        availableYears: [YEAR],
        comparison: null,
        parameters: [{ name: "Salam", category: "non_critical" }],
      },
    },
  },
];

/** Nama, jeda, dan transform animasi CSS sebuah elemen (computed). */
function motionOf(locator: Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      name: style.animationName,
      delay: style.animationDelay,
      transition: style.transitionDuration,
    };
  });
}

/**
 * Catat setiap teks angka "Perlu perhatian" yang pernah tampil, sejak halaman
 * dibuka, supaya angka antara saat menghitung naik bisa dibuktikan.
 */
async function recordAttentionCounts(page: Page) {
  await page.addInitScript(() => {
    const seen: string[][] = [];
    (window as unknown as { __attentionCounts: string[][] }).__attentionCounts =
      seen;
    new MutationObserver(() => {
      const counts = Array.from(
        document.querySelectorAll("ul.home-attention .home-attention-count"),
        (el) => (el.textContent ?? "").trim(),
      );
      if (counts.length > 0) seen.push(counts);
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}

function attentionCounts(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { __attentionCounts: string[][] })
        .__attentionCounts,
  );
}

async function openHome(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/dashboard",
    apiMocks: HOME_MOCKS,
  });
  const rows = page
    .getByRole("region", { name: "Perlu perhatian" })
    .getByRole("listitem");
  await expect(rows).toHaveCount(3, { timeout: 20000 });
  return { audit, rows };
}

async function openRanking(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/sidak/ranking",
    apiMocks: RANKING_MOCKS,
    waitForUrl: /\/sidak\/ranking(\?|$)/,
  });
  await waitForMockedApi(audit, ["/sidak/ranking?"]);
  const rows = page
    .getByRole("region", { name: "Daftar ranking agen" })
    .locator("tbody tr");
  await expect(rows).toHaveCount(RANKINGS.length, { timeout: 20000 });
  return { audit, rows };
}

/** Penanda tab sejajar (posisi dan lebar) dengan tab yang dipilih. */
async function expectIndicatorUnder(page: Page, tabName: string) {
  const indicator = page.locator('[data-slot="tabs-indicator"]');
  const tab = page.getByRole("tab", { name: tabName });
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([
        indicator.boundingBox(),
        tab.boundingBox(),
      ]);
      if (!a || !b) return false;
      return Math.abs(a.x - b.x) <= 1 && Math.abs(a.width - b.width) <= 1;
    })
    .toBe(true);
}

test.describe("Animasi Beranda dan Ranking (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize(PHONE);
  });

  test.describe("gerak normal", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    });

    test("Beranda: baris berurutan, angka menghitung naik, garis tren digambar ulang, batang tumbuh setelah terlihat", async ({
      page,
    }) => {
      await recordAttentionCounts(page);
      const { audit, rows } = await openHome(page);

      expect(await motionOf(rows.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      expect(await motionOf(rows.nth(2))).toMatchObject({
        name: "motion-rise",
        delay: "0.12s",
      });

      // Angka berhenti di nilai akhir, dan sempat tampil angka antara.
      await expect(rows.nth(1).locator(".home-attention-count")).toHaveText(
        "12",
      );
      const seen = await attentionCounts(page);
      expect(seen.at(-1)).toEqual(["3", "12", "1"]);
      expect(seen.some((counts) => counts[1] !== "12")).toBe(true);

      const card = page.getByRole("region", { name: "Tren temuan QA" });
      const total = card
        .locator("dl.home-stats > div")
        .filter({ hasText: /^Temuan \d+ bulan/ })
        .locator("dd");
      await expect(total).toHaveText("70");

      // Ganti rentang: path garis baru dipasang, jadi animasi garis berjalan lagi.
      const line = card.locator(".home-chart-line");
      await expect(line).toHaveCount(1);
      await line.evaluate((el) => el.setAttribute("data-old-line", ""));
      await card.getByRole("button", { name: /^Ubah filter:/ }).click();
      const sheet = page.getByRole("dialog", { name: "Filter" });
      await pickMonthRange(monthRangeTrigger(sheet), "September", "Oktober");
      await sheet.getByRole("button", { name: "Selesai" }).click();
      await expect(sheet).toBeHidden();
      await expect(total).toHaveText("30");
      await expect(card.locator(".home-chart-line")).toHaveCount(1);
      await expect(card.locator(".home-chart-line[data-old-line]")).toHaveCount(
        0,
      );
      expect(await motionOf(card.locator(".home-chart-line"))).toMatchObject({
        name: "home-chart-draw",
      });

      const bars = page.locator(".home-bar-list");
      await bars.scrollIntoViewIfNeeded();
      await expect(bars).toHaveAttribute("data-shown", "");
      const spans = bars.locator(".home-bar-track span");
      expect(await motionOf(spans.nth(0))).toMatchObject({
        name: "home-bar-grow",
        delay: "0s",
      });
      expect(await motionOf(spans.nth(1))).toMatchObject({
        name: "home-bar-grow",
        delay: "0.07s",
      });
      expectHermetic(audit);
    });

    test("Ranking: baris berurutan, penanda tab bergeser, isi tab dan titik matriks muncul pelan", async ({
      page,
    }) => {
      const { audit, rows } = await openRanking(page);

      expect(await motionOf(rows.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      expect(await motionOf(rows.nth(3))).toMatchObject({
        name: "motion-rise",
        delay: "0.105s",
      });

      const indicator = page.locator('[data-slot="tabs-indicator"]');
      await expect(indicator).toHaveCount(1);
      expect((await motionOf(indicator)).transition).toContain("0.28s");
      await expectIndicatorUnder(page, "Tabel");

      await page.getByRole("tab", { name: "Matriks" }).click();
      await expectIndicatorUnder(page, "Matriks");
      expect(
        await motionOf(page.getByRole("tabpanel", { name: "Matriks" })),
      ).toMatchObject({ name: "motion-fade" });

      const dots = page.locator("circle.matrix-dot");
      await expect(dots).toHaveCount(RANKINGS.length);
      expect(await motionOf(dots.nth(0))).toMatchObject({
        name: "matrix-dot-in",
        delay: "0s",
      });
      expect(await motionOf(dots.nth(1))).toMatchObject({
        name: "matrix-dot-in",
        delay: "0.02s",
      });
      expectHermetic(audit);
    });
  });

  test.describe("prefers-reduced-motion: reduce", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("Beranda: tanpa animasi dan angka langsung di nilai akhir", async ({
      page,
    }) => {
      await recordAttentionCounts(page);
      const { audit, rows } = await openHome(page);

      expect((await motionOf(rows.nth(0))).name).toBe("none");
      await expect(rows.nth(1).locator(".home-attention-count")).toHaveText(
        "12",
      );
      const seen = await attentionCounts(page);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((counts) => counts.join() === "3,12,1")).toBe(true);

      const card = page.getByRole("region", { name: "Tren temuan QA" });
      expect((await motionOf(card.locator(".home-chart-line"))).name).toBe(
        "none",
      );

      const bars = page.locator(".home-bar-list");
      await bars.scrollIntoViewIfNeeded();
      const span = bars.locator(".home-bar-track span").first();
      expect((await motionOf(span)).name).toBe("none");
      expect(await span.evaluate((el) => getComputedStyle(el).transform)).toBe(
        "none",
      );
      expectHermetic(audit);
    });

    test("Ranking: tanpa animasi, penanda tab pindah tanpa transisi", async ({
      page,
    }) => {
      const { audit, rows } = await openRanking(page);

      expect((await motionOf(rows.nth(0))).name).toBe("none");
      const indicator = page.locator('[data-slot="tabs-indicator"]');
      await expect(indicator).toHaveCount(1);
      expect((await motionOf(indicator)).transition).toBe("0s");

      await page.getByRole("tab", { name: "Matriks" }).click();
      await expectIndicatorUnder(page, "Matriks");
      expect(
        (await motionOf(page.getByRole("tabpanel", { name: "Matriks" }))).name,
      ).toBe("none");
      expect(
        (await motionOf(page.locator("circle.matrix-dot").first())).name,
      ).toBe("none");
      expectHermetic(audit);
    });
  });
});
