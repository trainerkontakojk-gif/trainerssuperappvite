/**
 * Forecast state on the SIDAK Dashboard (`/sidak/dashboard`): the stale
 * label, a forced refresh, the "Garis proyeksi" toggle, and dropping an old
 * projection while changed data is looked up. These contracts used to live in
 * the frozen unit test `sidak-dashboard-forecast-state.test.tsx`.
 *
 * Hermetic: every `/api` call is mocked. The forecast and dashboard routes are
 * installed in `beforeNavigate`, after the shell's catch-all, so they run
 * first. The dev server runs React StrictMode, so a lookup can fire twice;
 * the tests count request kinds, not their order.
 */

import { expect, test, type Page, type Route } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  DASHBOARD_DATA,
  DASHBOARD_MOCKS,
  FIXED_NOW,
  FORECAST_SNAPSHOT,
  FUTURE_MONTHS,
  LATEST_LABEL,
  PREVIOUS_LABEL,
  parameterForecast,
} from "./helpers/sidakDashboardInsightsHarness";

const FORECAST_PATH = "/api/v1/sidak/dashboard/forecast";
const DASHBOARD_PATH = "/api/v1/sidak/dashboard";

type ForecastBody = { forceRefresh: boolean; cacheOnly: boolean };
type LookupReply = { status: "fresh" | "stale" | "missing"; snapshot: unknown };

const FRESH: LookupReply = { status: "fresh", snapshot: FORECAST_SNAPSHOT };
const STALE: LookupReply = { status: "stale", snapshot: null };

const json = (data: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ success: true, data }),
});

/**
 * Open the dashboard with `answer` deciding each forecast reply. `dashboard`
 * replaces the GET `/sidak/dashboard` body when given.
 */
async function openDashboard(
  page: Page,
  answer: (body: ForecastBody) => LookupReply | Promise<LookupReply>,
  dashboard?: () => unknown,
) {
  const bodies: ForecastBody[] = [];
  const audit = await openHermeticShell(page, {
    path: "/sidak/dashboard",
    apiMocks: DASHBOARD_MOCKS,
    beforeNavigate: async (target) => {
      await target.route(
        (url) => url.pathname === FORECAST_PATH,
        async (route: Route) => {
          if (route.request().method() !== "POST") return route.fallback();
          const body = route.request().postDataJSON() as ForecastBody;
          bodies.push(body);
          await route.fulfill(json(await answer(body)));
        },
      );
      if (dashboard) {
        await target.route(
          (url) => url.pathname === DASHBOARD_PATH,
          async (route: Route) => {
            if (route.request().method() !== "GET") return route.fallback();
            await route.fulfill(json(dashboard()));
          },
        );
      }
    },
  });
  return { audit, bodies };
}

const forecastRegion = (page: Page) =>
  page.getByRole("region", { name: "Perkiraan temuan" });
const trendRegion = (page: Page) =>
  page.getByRole("region", { name: "Tren temuan" });
const axisTicks = (page: Page) =>
  trendRegion(page).locator(
    ".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value",
  );
const HISTORY_TICKS = [PREVIOUS_LABEL, LATEST_LABEL];
const PROJECTED_TICKS = [...HISTORY_TICKS, ...FUTURE_MONTHS];

test.describe("Forecast state di Dashboard SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
  });

  test("data usang: tombol menandai data baru lalu memperbarui prediksi", async ({
    page,
  }) => {
    const { audit, bodies } = await openDashboard(page, (body) =>
      body.forceRefresh ? FRESH : STALE,
    );

    const stale = forecastRegion(page).getByRole("button", {
      name: "Data baru — Perbarui Prediksi",
    });
    await expect(stale).toBeEnabled();
    await expect(forecastRegion(page)).toContainText(
      "Belum ada forecast untuk filter ini.",
    );
    expect(bodies.every((body) => body.cacheOnly && !body.forceRefresh)).toBe(
      true,
    );

    await stale.click();
    await expect(
      forecastRegion(page).getByRole("button", { name: "Perbarui Prediksi" }),
    ).toBeEnabled();
    await expect(
      forecastRegion(page).getByText("Meningkat", { exact: true }),
    ).toBeVisible();
    await expect(axisTicks(page)).toHaveText(PROJECTED_TICKS);
    expect(
      bodies.filter((body) => body.forceRefresh && !body.cacheOnly),
    ).toHaveLength(1);
    expectHermetic(audit);
  });

  test("Garis proyeksi menyembunyikan proyeksi tanpa lookup ulang", async ({
    page,
  }) => {
    const { audit, bodies } = await openDashboard(page, () => FRESH);
    await expect(axisTicks(page)).toHaveText(PROJECTED_TICKS);
    const lookups = bodies.length;

    const line = trendRegion(page).getByRole("button", {
      name: "Garis proyeksi",
    });
    await line.click();
    await expect(line).toHaveAttribute("aria-pressed", "false");
    await expect(axisTicks(page)).toHaveText(HISTORY_TICKS);

    await line.click();
    await expect(line).toHaveAttribute("aria-pressed", "true");
    await expect(axisTicks(page)).toHaveText(PROJECTED_TICKS);
    // The snapshot is kept, so showing the line again sends no lookup.
    expect(bodies).toHaveLength(lookups);
    expectHermetic(audit);
  });

  test("data berubah: proyeksi lama dibuang selama data baru dicek", async ({
    page,
  }) => {
    let changed = false;
    let releaseLookup: (() => void) | undefined;
    const pendingLookup = new Promise<void>((resolve) => {
      releaseLookup = resolve;
    });
    const changedData = {
      ...DASHBOARD_DATA,
      paramTrend: {
        ...DASHBOARD_DATA.paramTrend,
        datasets: DASHBOARD_DATA.paramTrend.datasets.map((dataset) => ({
          ...dataset,
          data: dataset.data.map((value, index) =>
            index === dataset.data.length - 1 ? value + 1 : value,
          ),
        })),
      },
    };

    const { audit } = await openDashboard(
      page,
      async () => {
        if (!changed) return FRESH;
        await pendingLookup;
        return STALE;
      },
      () => (changed ? changedData : DASHBOARD_DATA),
    );
    await expect(
      forecastRegion(page).getByText("Meningkat", { exact: true }),
    ).toBeVisible();
    await expect(axisTicks(page)).toHaveText(PROJECTED_TICKS);

    changed = true;
    await page.getByRole("button", { name: "Perbarui data" }).click();

    // The lookup for the new data is still pending; the old projection is gone.
    await expect(axisTicks(page)).toHaveText(HISTORY_TICKS);
    await expect(
      forecastRegion(page).getByText("Meningkat", { exact: true }),
    ).toHaveCount(0);

    releaseLookup?.();
    await expect(
      forecastRegion(page).getByRole("button", {
        name: "Data baru — Perbarui Prediksi",
      }),
    ).toBeEnabled();
    expectHermetic(audit);
  });

  test("Total Temuan dan satu parameter tampil dengan prediksi masing-masing", async ({
    page,
  }) => {
    const snapshot = {
      ...FORECAST_SNAPSHOT,
      series: {
        ...FORECAST_SNAPSHOT.series,
        parameters: {
          "Akurasi Informasi": parameterForecast(
            "Akurasi Informasi",
            [20, 18, 16],
          ),
        },
      },
    };
    const { audit } = await openDashboard(page, () => ({
      status: "fresh",
      snapshot,
    }));
    await expect(axisTicks(page)).toHaveText(PROJECTED_TICKS);

    const trend = trendRegion(page);
    await trend.getByRole("button", { name: "Akurasi Informasi" }).click();
    await expect(
      trend.getByRole("button", { name: "Total Temuan", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    await trend.locator(".recharts-wrapper").scrollIntoViewIfNeeded();
    const tick = await axisTicks(page).filter({ hasText: "Jun" }).boundingBox();
    const plot = await trend.locator(".recharts-wrapper").boundingBox();
    if (!tick || !plot) throw new Error("No geometry for the June tick");
    await page.mouse.move(tick.x + tick.width / 2, plot.y + plot.height / 2);
    const tooltip = trend.locator(".recharts-tooltip-wrapper");
    await expect(tooltip).toContainText(/Prediksi Total Temuan\s*:\s*52/);
    await expect(tooltip).toContainText(/Prediksi Akurasi Informasi\s*:\s*20/);
    expectHermetic(audit);
  });
});
