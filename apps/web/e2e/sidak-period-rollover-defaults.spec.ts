/**
 * Tahun bawaan saat halaman dibuka, di sekitar pergantian tahun periode QA.
 *
 * Periode Januari mulai 16 Desember tahun sebelumnya. Sejak 16 Desember
 * halaman SIDAK yang dibuka tanpa pilihan tahun, dan grafik tren di Beranda,
 * memakai tahun periode berjalan (Januari tahun depan). Heatmap tetap di tahun
 * kalender karena ia menghitung dari tanggal layanan.
 *
 * Hermetik: semua /api dimock; tes mencatat tahun yang diminta halaman.
 */

import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { DASHBOARD_MOCKS } from "./helpers/sidakDashboardInsightsHarness";
import { selectTrigger } from "./helpers/pickSelect";
import {
  ALL_ROWS,
  type DataRequest,
  expectNoApplicationTraffic,
  openReportsData,
  startAudit,
} from "./helpers/sidakReportsDataHarness";

// 10.00 WIB, 16 Desember 2026, dan 23.59 WIB, 15 Desember 2026.
const DEC_16 = new Date("2026-12-16T03:00:00.000Z");
const DEC_15 = new Date("2026-12-15T16:59:00.000Z");

/** Catat query setiap GET ke `pathname` yang diminta halaman. */
function recordQueries(page: Page, pathname: string) {
  const queries: URLSearchParams[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname === pathname) {
      queries.push(url.searchParams);
    }
  });
  return queries;
}

const BERANDA_MOCKS: ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/dashboard\/trend\?/,
    body: {
      success: true,
      data: {
        labels: [],
        totalData: [],
        serviceData: {},
        activeServices: [],
        serviceSummary: {},
        totalSummary: {
          totalDefects: 0,
          auditedAgents: 0,
          activeServiceCount: 0,
        },
        periodStats: [],
      },
    },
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
  {
    method: "POST",
    path: "/api/v1/sidak/dashboard/forecast",
    body: { success: true, data: { status: "missing", snapshot: null } },
  },
];

/** Heatmap 2026 kosong; tes hanya melihat tahun yang diminta. */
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
        year: 2026,
        serviceType: null,
        dateBasis: "tanggal_layanan",
        countBy: "parameter",
        agentId: null,
        days: [],
        totalFindings: 0,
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
        year: 2026,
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

test.describe("Tahun bawaan di pergantian tahun periode QA", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  for (const year of [2026, 2035]) {
    const next = year + 1;
    test(`Data & laporan dibuka 16 Desember ${year}: tahun ${next}, Januari`, async ({
      page,
    }) => {
      const audit = startAudit();
      const dataRequests: DataRequest[] = [];
      await openReportsData(
        page,
        audit,
        dataRequests,
        ALL_ROWS,
        undefined,
        undefined,
        undefined,
        new Date(`${year}-12-16T03:00:00.000Z`),
      );
      await expect(selectTrigger(page, "Tahun")).toContainText(String(next));
      await expect(selectTrigger(page, "Sampai bulan")).toContainText("Januari");
      expect(dataRequests).toHaveLength(0);
      expectNoApplicationTraffic(audit);
    });
  }

  test("Dashboard SIDAK dibuka 16 Desember: meminta tahun depan", async ({
    page,
  }) => {
    await page.clock.setFixedTime(DEC_16);
    const queries = recordQueries(page, "/api/v1/sidak/dashboard");
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_MOCKS,
    });
    await expect.poll(() => queries.length, { timeout: 20000 }).toBeGreaterThan(0);
    expect(queries[0].get("year")).toBe("2027");
    expect(queries.every((q) => q.get("year") === "2027")).toBe(true);
    expectHermetic(audit);
  });

  test("Dashboard SIDAK dibuka 15 Desember: masih tahun berjalan", async ({
    page,
  }) => {
    await page.clock.setFixedTime(DEC_15);
    const queries = recordQueries(page, "/api/v1/sidak/dashboard");
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_MOCKS,
    });
    await expect.poll(() => queries.length, { timeout: 20000 }).toBeGreaterThan(0);
    expect(queries.every((q) => q.get("year") === "2026")).toBe(true);
    expectHermetic(audit);
  });

  test("Heatmap dibuka 16 Desember: tetap tahun kalender", async ({ page }) => {
    await page.clock.setFixedTime(DEC_16);
    const queries = recordQueries(page, "/api/v1/sidak/heatmap");
    const audit = await openHermeticShell(page, {
      path: "/sidak/heatmap",
      apiMocks: HEATMAP_MOCKS,
      waitForUrl: /\/sidak\/heatmap(\?|$)/,
    });
    await expect.poll(() => queries.length, { timeout: 20000 }).toBeGreaterThan(0);
    expect(queries.every((q) => q.get("year") === "2026")).toBe(true);
    expectHermetic(audit);
  });

  test("Beranda 16 Desember: tren meminta Januari tahun depan", async ({
    page,
  }) => {
    await page.clock.setFixedTime(DEC_16);
    const queries = recordQueries(page, "/api/v1/sidak/dashboard/trend");
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: BERANDA_MOCKS,
    });
    await expect.poll(() => queries.length, { timeout: 20000 }).toBeGreaterThan(0);
    const first = queries[0];
    expect(first.get("year")).toBe("2027");
    expect(first.get("startMonth")).toBe("1");
    expect(first.get("endMonth")).toBe("1");
    expectHermetic(audit);
  });

  test("Beranda 15 Desember: tren masih Januari s.d. Desember tahun ini", async ({
    page,
  }) => {
    await page.clock.setFixedTime(DEC_15);
    const queries = recordQueries(page, "/api/v1/sidak/dashboard/trend");
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: BERANDA_MOCKS,
    });
    await expect.poll(() => queries.length, { timeout: 20000 }).toBeGreaterThan(0);
    const first = queries[0];
    expect(first.get("year")).toBe("2026");
    expect(first.get("endMonth")).toBe("12");
    expectHermetic(audit);
  });
});
