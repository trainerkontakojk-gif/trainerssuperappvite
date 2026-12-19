/**
 * Pemilih tahun di halaman Agen SIDAK.
 *
 * Halaman Agen dulu tidak punya pemilih tahun: tahunnya ikut cakupan bersama
 * SIDAK di sesi. Setelah 2026 dipilih di Dashboard, Ranking, atau Forecast,
 * Agen terkunci di 2026 walau periode Januari 2027 sudah berjalan sejak
 * 16 Desember 2026. Kini Agen punya pemilih "Tahun" sendiri yang ikut menulis
 * cakupan bersama, dan "Periode acuan" tetap valid saat tahun berganti.
 *
 * Hermetik: semua /api dimock; jam browser dibekukan di 16 Desember 2026.
 */

import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  closeSelect,
  openSelect,
  pickSelect,
  selectTrigger,
} from "./helpers/pickSelect";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

// 10.00 WIB, 16 Desember 2026: periode berjalan Januari 2027.
const DEC_16 = new Date("2026-12-16T03:00:00.000Z");

function agentEntry(id: string, nama: string, avgScore: number, month: number) {
  return {
    id,
    nama,
    tim: "Tim Andi",
    batch: "batch alpha",
    batch_name: "batch alpha",
    foto_url: null,
    jabatan: null,
    avgScore,
    trend: "same",
    trendValue: null,
    atRisk: avgScore < 95,
    periodMonth: month,
    hasAuditRecord: true,
    hasAuditHistory: true,
    lastAuditMonth: null,
    previousAuditScore: null,
    trendMonth: null,
    findingsCount: 1,
  };
}

function directory(year: number, month: number, nama: string) {
  return {
    success: true,
    data: {
      agents: [agentEntry(`a-${year}`, nama, 96, month)],
      batches: ["batch alpha"],
      period: { year, month, latestMonth: month, recordedAgents: 1 },
      availableYears: [2027, 2026, 2025],
    },
  };
}

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: { success: true, data: {} },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/agents\?year=2027&/,
    body: directory(2027, 1, "Agen Januari 2027"),
  },
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/agents\?year=2026&/,
    body: directory(2026, 12, "Agen Desember 2026"),
  },
];

/** Catat query setiap GET daftar agen yang diminta halaman. */
function recordQueries(page: Page) {
  const queries: URLSearchParams[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname === "/api/v1/sidak/agents") {
      queries.push(url.searchParams);
    }
  });
  return queries;
}

const lastQuery = (queries: URLSearchParams[]) =>
  queries.length ? queries[queries.length - 1].toString() : "";

/**
 * Buka Agen seperti setelah 2026 dipilih di halaman SIDAK lain: cakupan sesi
 * berisi tahun 2026 (hanya ditanam sekali, bukan di setiap dokumen).
 */
async function openWithSessionYear(page: Page, path: string) {
  await page.clock.setFixedTime(DEC_16);
  return openHermeticShell(page, {
    path,
    apiMocks: MOCKS,
    beforeNavigate: async (p) => {
      await p.addInitScript(() => {
        if (window.sessionStorage.getItem("e2e.scope-seeded")) return;
        window.sessionStorage.setItem("e2e.scope-seeded", "1");
        window.sessionStorage.setItem(
          "sidak.scope",
          JSON.stringify({ layanan: "call", tahun: 2026, dari: 1, sampai: 12 }),
        );
      });
    },
  });
}

const storedYear = (page: Page) =>
  page.evaluate(
    () =>
      (JSON.parse(window.sessionStorage.getItem("sidak.scope") ?? "{}") as {
        tahun?: number;
      }).tahun,
  );

test.describe("Daftar agen SIDAK: pemilih tahun (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("tahun 2026 dari sesi bisa diganti ke 2027; bulan yang tidak ada kembali ke Audit terbaru", async ({
    page,
  }) => {
    const queries = recordQueries(page);
    const audit = await openWithSessionYear(page, "/sidak/agents?bulan=12");
    await expect(page.getByText("Agen Desember 2026")).toBeVisible();
    expect(lastQuery(queries)).toContain("year=2026");
    expect(lastQuery(queries)).toContain("month=12");

    const yearTrigger = selectTrigger(page, "Tahun");
    await expect(yearTrigger).toContainText("2026");
    const listbox = await openSelect(yearTrigger);
    await expect(listbox.getByRole("option")).toHaveText([
      "2027",
      "2026",
      "2025",
    ]);
    await closeSelect(yearTrigger);

    await pickSelect(page, "Tahun", "2027");
    await expect(page.getByText("Agen Januari 2027")).toBeVisible();
    await expect
      .poll(() => lastQuery(queries))
      .toMatch(/^year=2027&show_all=false&month=latest$/);
    await expect(page).toHaveURL(/[?&]tahun=2027(&|$)/);
    expect(page.url()).not.toMatch(/[?&]bulan=/);
    // Pilihan tahun ikut cakupan bersama, jadi halaman SIDAK lain ikut 2027.
    expect(await storedYear(page)).toBe(2027);

    const monthTrigger = selectTrigger(page, "Periode acuan");
    await expect(monthTrigger).toContainText("Audit terbaru");
    const months = await openSelect(monthTrigger);
    await expect(months.getByRole("option")).toHaveText([
      "Audit terbaru",
      "Januari",
    ]);
    await closeSelect(monthTrigger);
    expectHermetic(audit);
  });

  test("bulan yang masih ada di tahun baru tetap dipakai", { tag: "@hp" }, async ({ page }) => {
    const queries = recordQueries(page);
    const audit = await openWithSessionYear(page, "/sidak/agents");
    await expect(page.getByText("Agen Desember 2026")).toBeVisible();

    await pickSelect(page, "Tahun", "2027");
    await pickSelect(page, "Periode acuan", "Januari");
    await expect
      .poll(() => lastQuery(queries))
      .toMatch(/^year=2027&show_all=false&month=1$/);

    await pickSelect(page, "Tahun", "2026");
    await expect
      .poll(() => lastQuery(queries))
      .toMatch(/^year=2026&show_all=false&month=1$/);
    await expect(selectTrigger(page, "Periode acuan")).toContainText("Januari");
    expect(await storedYear(page)).toBe(2026);
    expectHermetic(audit);
  });

  test("di desktop, Tahun sebaris dengan filter lain; tanpa overflow di 390", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const audit = await openWithSessionYear(page, "/sidak/agents");
    await expect(page.getByText("Agen Desember 2026")).toBeVisible();
    const bottoms = await Promise.all(
      [
        page.getByRole("searchbox", { name: /Cari agen/ }),
        selectTrigger(page, "Batch"),
        selectTrigger(page, "Tahun"),
        selectTrigger(page, "Periode acuan"),
        selectTrigger(page, "Status"),
        page.getByRole("button", { name: /agen tambahan/ }),
      ].map(async (locator) => {
        const box = await locator.boundingBox();
        if (!box) throw new Error("kontrol filter tidak terlihat");
        return Math.round(box.y + box.height);
      }),
    );
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(2);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(selectTrigger(page, "Tahun")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expectHermetic(audit);
  });
});
