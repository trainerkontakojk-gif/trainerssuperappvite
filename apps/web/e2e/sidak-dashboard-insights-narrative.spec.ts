import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  waitForMockedApi,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  FIXED_NOW,
  YEAR,
  PREVIOUS_LABEL,
  LATEST_LABEL,
  DASHBOARD_DATA,
  ZERO_BASELINE_DATA,
  RANKING_DATA,
  DASHBOARD_MOCKS,
  DASHBOARD_READY_MOCKS,
} from "./helpers/sidakDashboardInsightsHarness";

test.describe("Dashboard SIDAK insights (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
  });

  test("HP: angka persen memakai koma desimal", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_READY_MOCKS,
    });
    const kpis = page.getByRole("region", { name: "Indikator utama" });
    await expect(kpis.getByText("92,4%", { exact: true })).toBeVisible({
      timeout: 20000,
    });
    // Satu fakta sekali: tidak ada lagi bagian yang mengulang kesimpulan.
    await expect(
      page.getByRole("heading", { name: "Ringkasan temuan" }),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("region", { name: "Parameter teratas" })
        .getByText("35 dari 56 temuan kritikal"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "Perkiraan temuan" })
        .getByText("naik 12 temuan"),
    ).toBeVisible();
    const info = kpis.getByRole("button", { name: "Tentang Rata-rata skor" });
    await info.click();
    await expect(
      page.getByRole("dialog", { name: "Tentang Rata-rata skor" }),
    ).toHaveText("Target 95.");
    await page.keyboard.press("Escape");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.getByRole("main").getByText(/\d\.\d%/)).toHaveCount(0);
    await expect(
      page.getByText(
        "Jumlah temuan, bukan tingkat kesalahan. % = porsi dari total Senin–Minggu.",
      ),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("dashboard-hp.png"),
      fullPage: true,
    });
    expectHermetic(audit);
  });

  test("menjelaskan kondisi dari data aktif dan memuat ulang dashboard", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_READY_MOCKS,
    });

    await waitForMockedApi(audit, [
      "/sidak/dashboard?",
      "/dashboard/forecast",
      "folder_ids=team-call",
    ]);

    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      page.locator("header nav").getByText("Dashboard", { exact: true }),
    ).toBeVisible();
    // Cakupan cukup di filter; nama modul cukup di breadcrumb dan sidebar.
    await expect(page.getByTestId("sidak-scope-line")).toHaveCount(0);
    await expect(
      page
        .locator('[data-slot="page-header"]')
        .getByText("SIDAK", { exact: true }),
    ).toHaveCount(0);

    // Default filters: Call, current year, January through the current month.
    const currentMonth = FIXED_NOW.toLocaleString("id-ID", {
      month: "long",
      timeZone: "Asia/Jakarta",
    });
    await expect(page.getByRole("combobox", { name: "Layanan" })).toContainText(
      "Call",
    );
    await expect(page.getByRole("combobox", { name: "Tahun" })).toContainText(
      String(YEAR),
    );
    // Satu kontrol rentang bulan: "Januari – <bulan ini>".
    const range = page.getByRole("button", { name: /^Rentang bulan/ });
    await expect(range).toContainText(
      currentMonth === "Januari" ? "Januari" : `Januari – ${currentMonth}`,
    );
    const dashboardRequest = audit.mockedApi.find((entry) =>
      entry.includes("/sidak/dashboard?"),
    );
    expect(dashboardRequest).toContain(`year=${YEAR}`);
    expect(dashboardRequest).toContain("service_type=call");
    expect(dashboardRequest).toContain("startMonth=1");
    expect(dashboardRequest).toContain(
      `endMonth=${FIXED_NOW.getUTCMonth() + 1}`,
    );

    // KPI strip: one region, four indicators, values preserved. Findings are
    // counted per parameter and per ticket; the per-agent average is gone.
    const kpis = page.getByRole("region", { name: "Indikator utama" });
    await expect(kpis.locator("article")).toHaveCount(4);
    for (const value of ["108", "41", "92,4%", "65,0%"]) {
      await expect(kpis.getByText(value, { exact: true })).toBeVisible();
    }
    await expect(
      kpis.getByText("Total temuan", { exact: true }),
    ).toBeVisible();
    await expect(
      kpis.getByText("Tiket dengan temuan", { exact: true }),
    ).toBeVisible();
    await expect(kpis.getByText("Rata-rata Temuan per Agen")).toHaveCount(0);
    await expect(kpis.getByText(`vs ${PREVIOUS_LABEL}`)).toBeVisible();

    // Perkiraan satu baris di kepala Tren temuan.
    const trend = page.getByRole("region", { name: "Tren temuan" });
    await expect(trend).toBeVisible();
    const forecast = trend.getByRole("group", { name: "Perkiraan temuan" });
    await expect(forecast).toContainText(
      "Perkiraan naik 12 temuan dibanding rata-rata sebelumnya",
    );
    await expect(forecast.locator("details")).toHaveCount(0);
    await expect(
      forecast.getByRole("link", { name: "Analisis lengkap" }),
    ).toHaveAttribute("href", "/sidak/forecast");
    await expect(
      forecast.getByRole("button", { name: "Perbarui proyeksi" }),
    ).toBeEnabled();

    // Urutan baca: KPI → tren, tanpa bagian ringkasan di antaranya.
    await expect(
      page.getByRole("heading", { name: "Ringkasan temuan" }),
    ).toHaveCount(0);
    const top = (locator: typeof trend) =>
      locator.evaluate((element) => element.getBoundingClientRect().top);
    expect(await top(kpis)).toBeLessThan(await top(trend));

    // Satu seri lewat pemilih Tampilkan; proyeksi selalu ikut tampil.
    await expect(
      trend.getByRole("combobox", { name: "Tampilkan" }),
    ).toHaveText(/Total temuan/);
    await expect(
      trend.getByRole("button", { name: "Garis proyeksi" }),
    ).toHaveCount(0);

    // Peringkat agen: agen prioritas menaut ke detail agen.
    await waitForMockedApi(audit, ["/sidak/ranking?"]);
    const agents = page.getByRole("region", { name: "Peringkat agen" });
    const priorityAgent = agents.getByRole("link", { name: /Ayu Larasati/ });
    await expect(priorityAgent).toHaveAttribute(
      "href",
      "/sidak/agents/agent-priority",
    );
    await expect(priorityAgent).toContainText("84,5");
    await expect(priorityAgent).toContainText("12");
    await expect(priorityAgent).toContainText("Ada temuan kritikal");
    // Ranking page reads `service_type`, so the link must carry it verbatim.
    await expect(
      page
        .getByRole("region", { name: "Posisi agen" })
        .getByRole("link", { name: "Matriks lengkap" }),
    ).toHaveAttribute("href", `/sidak/ranking?service_type=call&year=${YEAR}`);

    // Parameter ranking replaces the dual-axis Pareto chart.
    const parameters = page.getByRole("region", { name: "Parameter teratas" });
    await expect(parameters.locator(".recharts-surface")).toHaveCount(0);
    const firstParameter = parameters.getByRole("listitem").first();
    await expect(firstParameter).toContainText("Akurasi Informasi");
    await expect(firstParameter).toContainText("24");
    await expect(firstParameter).toContainText("Kritikal");
    await expect(
      parameters.getByText("35 dari 56 temuan kritikal"),
    ).toBeVisible();

    await waitForMockedApi(audit, ["/sidak/heatmap?"]);
    const heatmapRequest = audit.mockedApi.find(
      (entry) =>
        entry.includes("/sidak/heatmap?") && entry.includes("mode=agent"),
    );
    expect(heatmapRequest).toContain(`year=${YEAR}`);
    expect(heatmapRequest).toContain("service_type=call");
    // Tim bawaan sudah dipilih sebelum data pertama dimuat, jadi heatmap
    // memakai tim yang sama dengan dashboard.
    expect(heatmapRequest).toContain("folder_ids=team-call");
    expect(heatmapRequest).toContain("start_month=1");
    expect(heatmapRequest).toContain(
      `end_month=${FIXED_NOW.getUTCMonth() + 1}`,
    );
    const heatmap = page.getByRole("region", { name: "Kapan temuan terjadi" });
    await expect(
      heatmap.getByText(`Puncak: 2 Mei ${YEAR} · 8 temuan`),
    ).toBeVisible();
    await expect(
      heatmap.getByText(
        "Jumlah temuan, bukan tingkat kesalahan. % = porsi dari total Senin–Minggu.",
      ),
    ).toBeVisible();
    // Weekday distribution, not a second monthly chart next to Tren temuan.
    await expect(
      heatmap.getByRole("img", {
        // Each day also carries its share of the week, e.g. "(20%)".
        name: new RegExp(
          `^Temuan per hari dalam minggu ${YEAR}: Senin: 0 temuan.*Selasa: 0 temuan.*Rabu: 3 temuan.*Kamis: 0 temuan.*Jumat: 0 temuan.*Sabtu: 8 temuan.*Minggu: 4 temuan`,
        ),
      }),
    ).toBeVisible();
    await expect(heatmap.getByRole("img", { name: /Mei:/ })).toHaveCount(0);
    const heatmapStats = heatmap.getByRole("list", {
      name: "Statistik pola harian",
    });
    await expect(heatmapStats.getByText("Hari dengan temuan")).toBeVisible();
    await expect(
      heatmapStats.getByText("3 hari", { exact: true }),
    ).toBeVisible();
    await expect(
      heatmapStats.getByText("Rata-rata per hari aktif"),
    ).toBeVisible();
    await expect(
      heatmapStats.getByText("5 temuan", { exact: true }),
    ).toBeVisible();
    await expect(heatmapStats.getByText("Porsi akhir pekan")).toBeVisible();
    await expect(heatmapStats.getByText("80%", { exact: true })).toBeVisible();
    await expect(
      heatmapStats.getByText("12 dari 15 temuan", { exact: true }),
    ).toBeVisible();
    await expect(heatmap.locator("details")).toHaveCount(0);
    await expect(
      heatmap.getByRole("link", { name: "Kalender lengkap" }),
    ).toHaveAttribute("href", "/sidak/heatmap");

    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole("heading", { level: 1, name: "Dashboard" })
      .scrollIntoViewIfNeeded();
    // Recharts animates on resize: settle it before recording visual evidence.
    await page.waitForTimeout(1800);
    await page.screenshot({
      path: testInfo.outputPath("sidak-dashboard-desktop.png"),
      fullPage: false,
    });

    await trend.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath("sidak-dashboard-analysis.png"),
    });
    await heatmap.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath("sidak-dashboard-outlook.png"),
    });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page
      .getByRole("heading", { level: 1, name: "Dashboard" })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath("sidak-dashboard-dark.png"),
    });
    await page.evaluate(() =>
      document.documentElement.classList.remove("dark"),
    );

    const updateRequest = page.waitForRequest(
      (request) =>
        request.url().includes("/sidak/dashboard/forecast") &&
        request.method() === "POST" &&
        request.postDataJSON()?.forceRefresh === true,
    );
    await forecast.getByRole("button", { name: "Perbarui proyeksi" }).click();
    expect((await updateRequest).postDataJSON().filters.folderIds).toEqual([
      "team-call",
    ]);
    await expect(
      forecast.getByRole("button", { name: "Perbarui proyeksi" }),
    ).toBeEnabled();

    const refreshButton = page.getByRole("button", { name: "Perbarui data" });
    await expect(refreshButton).toBeEnabled();
    for (const width of [320, 375, 414, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => {
        const section = document
          .getElementById("sidak-condition-summary-title")
          ?.closest("section");
        const button = document.querySelector(
          "button[aria-busy]",
        ) as HTMLButtonElement | null;
        return {
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          summaryWidth: section?.scrollWidth ?? 0,
          summaryClientWidth: section?.clientWidth ?? 0,
          refreshButtonHeight: button?.getBoundingClientRect().height ?? 0,
        };
      });
      const reviewLinkHeight = await priorityAgent.evaluate(
        (element) => element.getBoundingClientRect().height,
      );
      expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
      expect(layout.summaryWidth).toBeLessThanOrEqual(
        layout.summaryClientWidth,
      );
      expect(layout.refreshButtonHeight).toBeGreaterThanOrEqual(44);
      expect(reviewLinkHeight).toBeGreaterThanOrEqual(44);
      await expect(refreshButton).toBeVisible();
      if (width === 320) {
        await page
          .getByRole("heading", { level: 1, name: "Dashboard" })
          .scrollIntoViewIfNeeded();
        await page.screenshot({
          path: testInfo.outputPath("sidak-dashboard-mobile.png"),
          fullPage: false,
        });
        await page.waitForTimeout(1800);
        await kpis.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: testInfo.outputPath("sidak-dashboard-mobile-kpi.png"),
          fullPage: false,
        });
        await heatmap.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: testInfo.outputPath("sidak-dashboard-mobile-outlook.png"),
        });
      }
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    let signalRefreshStarted: () => void = () => {};
    let finishRefresh: () => void = () => {};
    const refreshStarted = new Promise<void>((resolve) => {
      signalRefreshStarted = resolve;
    });
    await page.route(/\/api\/v1\/sidak\/dashboard\?/, async (route) => {
      if (route.request().method() !== "GET") {
        await route.fallback();
        return;
      }
      const requestUrl = new URL(route.request().url());
      audit.mockedApi.push(`GET ${requestUrl.pathname}${requestUrl.search}`);
      signalRefreshStarted();
      await new Promise<void>((resolve) => {
        finishRefresh = resolve;
      });
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: DASHBOARD_DATA }),
      });
    });

    await refreshButton.click();
    await refreshStarted;
    await expect(
      page.getByRole("button", { name: "Memperbarui data…" }),
    ).toBeDisabled();
    finishRefresh();
    await expect(
      page.getByRole("button", { name: "Perbarui data" }),
    ).toBeEnabled();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("tidak menyarankan agen prioritas saat daftar agen kosong", async ({
    page,
  }) => {
    const noPriorityMocks = DASHBOARD_MOCKS.map((mock) =>
      mock.method === "GET" && mock.path === "/api/v1/sidak/dashboard"
        ? {
            ...mock,
            body: {
              success: true,
              data: { ...DASHBOARD_DATA, topAgents: [] },
            },
          }
        : mock.method === "GET" && mock.path === "/api/v1/sidak/ranking"
          ? {
              ...mock,
              body: { success: true, data: { ...RANKING_DATA, rankings: [] } },
            }
          : mock,
    );
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: noPriorityMocks,
    });
    await waitForMockedApi(audit, [
      "/sidak/dashboard?",
      "/dashboard/forecast",
      "/sidak/ranking?",
    ]);

    await expect(
      page
        .getByRole("region", { name: "Posisi agen" })
        .getByText("Belum ada agen dengan temuan"),
    ).toBeVisible();
    await expect(
      page.locator('[data-dashboard-panel] a[href^="/sidak/agents/"]'),
    ).toHaveCount(0);
    expectHermetic(audit);
  });

  test("tidak membuat persentase saat periode pembanding bernilai nol", async ({
    page,
  }) => {
    const zeroBaselineMocks = DASHBOARD_MOCKS.map((mock) =>
      mock.method === "GET" && mock.path === "/api/v1/sidak/dashboard"
        ? {
            ...mock,
            body: { success: true, data: ZERO_BASELINE_DATA },
          }
        : mock,
    );
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: zeroBaselineMocks,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/dashboard/forecast"]);

    const forecast = page.getByRole("group", { name: "Perkiraan temuan" });
    await expect(
      forecast.getByText("Belum ada proyeksi untuk filter ini."),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Indikator utama" })
        .getByRole("article")
        .first(),
    ).not.toContainText(/%|Infinity|NaN/);
    expectHermetic(audit);
  });

  test("mempertahankan data terakhir jika refresh gagal", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: DASHBOARD_MOCKS,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/dashboard/forecast"]);
    await expect(
      page.getByRole("heading", { name: "Tren temuan" }),
    ).toBeVisible();

    let failedRefreshes = 0;
    // Override only this local dashboard GET after the first hermetic load.
    await page.route(/\/api\/v1\/sidak\/dashboard\?/, async (route) => {
      if (route.request().method() !== "GET") {
        await route.fallback();
        return;
      }
      failedRefreshes += 1;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: { message: "Database unavailable" },
        }),
      });
    });

    await page.getByRole("button", { name: "Perbarui data" }).click();
    const updateError = page.getByRole("alert");
    await expect(updateError).toContainText("Pembaruan data gagal.");
    await expect(updateError).toContainText(
      "Data terakhir yang berhasil dimuat tetap ditampilkan.",
    );
    await expect(page.getByText("108", { exact: true })).toBeVisible();
    await expect(page.getByText("Database unavailable")).toHaveCount(0);
    expect(failedRefreshes).toBe(1);
    expectHermetic(audit);
  });
});
