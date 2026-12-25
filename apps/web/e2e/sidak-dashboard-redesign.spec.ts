import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  DASHBOARD_DATA,
  FORECAST_SNAPSHOT,
  HEATMAP_DATA,
} from "./helpers/sidakDashboardInsightsHarness";
import { emptyTimeProfile } from "./helpers/sidakTimeProfileFixture";

/**
 * Redesign Dashboard SIDAK (`plans/markdown/redesign-dashboard-sidak.md`).
 *
 * Kontrak:
 * - Tren temuan memakai pemilih "Tampilkan" dan anotasi periode berjalan
 *   seperti Forecast; chip dua seri dan toggle "Garis proyeksi" hilang.
 * - "Posisi agen" menghitung kuadran dari seluruh ranking cakupan aktif, bukan
 *   dari `topAgents` dashboard yang dibatasi.
 * - "Kapan temuan terjadi" punya tab per hari, per jam, dan durasi panggilan
 *   sesuai sumber waktu layanan, dengan filter tim dan bulan yang sama.
 * - Gerak memakai pola Ranking dan mati dengan reduced motion.
 * Semua `/api` di-mock (hermetic).
 */

// Desember berjalan (cutoff QA 15 Des), jadi Des 26 adalah periode berjalan.
const NOW = new Date("2026-12-07T05:00:00Z");
const YEAR = 2026;
const LABELS = ["Okt 26", "Nov 26", "Des 26"];

const DASHBOARD = {
  ...DASHBOARD_DATA,
  periods: [10, 11, 12].map((month) => ({
    id: `period-${month}`,
    year: YEAR,
    month,
  })),
  folders: [
    { id: "team-call", name: "Tim Call" },
    { id: "team-chat", name: "Tim Chat" },
  ],
  paramTrend: {
    labels: LABELS,
    datasets: [
      { label: "Total Temuan", data: [10, 12, 2], isTotal: true },
      { label: "Akurasi Informasi", data: [6, 7, 1], isTotal: false },
      { label: "Salam Pembuka", data: [4, 5, 1], isTotal: false },
    ],
  },
  availableYears: [YEAR],
  currentYear: YEAR,
  availableServices: ["call", "chat", "email"],
};

const total = FORECAST_SNAPSHOT.series.total;
const forecastPoints = (values: number[]) =>
  ["Des 26", "Jan 27", "Feb 27"].map((label, index) => ({
    label,
    date: `${index === 0 ? YEAR : YEAR + 1}-${["12", "01", "02"][index]}-28`,
    value: values[index],
    expectedError: index === 0 ? 2 : null,
  }));
const SNAPSHOT = {
  ...FORECAST_SNAPSHOT,
  series: {
    total: {
      ...total,
      historical: [
        {
          periodId: "period-10",
          label: "Okt 26",
          date: `${YEAR}-10-31`,
          value: 10,
        },
        {
          periodId: "period-11",
          label: "Nov 26",
          date: `${YEAR}-11-30`,
          value: 12,
        },
      ],
      forecast: forecastPoints([14.1, 16, 18]),
    },
    parameters: {
      "Akurasi Informasi": {
        scope: {
          type: "parameter" as const,
          parameterId: "Akurasi Informasi",
          label: "Akurasi Informasi",
        },
        historical: [],
        forecast: forecastPoints([8, 9, 10]),
        summary: total.summary,
        status: "ready" as const,
      },
    },
  },
};

/**
 * Rata-rata temuan 37 / 6 ≈ 6,2 dan target skor 95:
 * Prioritas 2 (Ayu, Bima), Kurangi Temuan 1 (Citra), Tingkatkan Skor 1
 * (Dodi), Pertahankan 2 (Eka, Fikri). `rank` = urutan prioritas backend.
 */
const RANKINGS = (
  [
    ["Ayu Larasati", 12, 84.5, true],
    ["Bima Pratama", 10, 90.2, false],
    ["Citra Dewi", 9, 96.5, false],
    ["Dodi Saputra", 2, 88, true],
    ["Fikri Hasan", 3, 97, false],
    ["Eka Putri", 1, 98, false],
  ] as const
).map(([nama, defects, score, hasCritical], index) => ({
  agentId: `agent-${index + 1}`,
  nama,
  batch: "Batch A",
  tim: "Tim Call",
  defects,
  score,
  hasCritical,
  criticalFindings: hasCritical ? 1 : 0,
  sessions: 5,
  parameterFindings: { "Akurasi Informasi": defects },
  rank: index + 1,
}));

const DECEMBER_HEATMAP = {
  ...HEATMAP_DATA,
  days: [
    { date: `${YEAR}-12-02`, count: 5 },
    { date: `${YEAR}-12-05`, count: 3 },
  ],
  totalFindings: 8,
};

const CALL_TIME_PROFILE = {
  year: YEAR,
  serviceType: "call",
  agentId: null,
  countBy: "parameter",
  hours: null,
  hoursByService: null,
  durations: {
    buckets: { singkat: 4, sedang: 9, panjang: 3, sangat_panjang: 1 },
    total: 17,
    missingDuration: 2,
    reviewBelowOneMinute: 1,
  },
  notApplicable: 0,
};

const CHAT_TIME_PROFILE = {
  year: YEAR,
  serviceType: "chat",
  agentId: null,
  countBy: "parameter",
  hours: {
    label: "Jam interaksi dimulai",
    cells: [{ weekday: 1, hour: 9, count: 6 }],
    buckets: { pagi: 6, siang: 3, sore: 1, luar: 0 },
    total: 10,
    missingTime: 1,
  },
  hoursByService: null,
  durations: null,
  notApplicable: 0,
};

function mocks(): ApiMock[] {
  return [
    {
      method: "GET",
      path: "/api/v1/me/access-status",
      body: { success: true, data: {} },
    },
    {
      method: "GET",
      path: "/api/v1/sidak/dashboard",
      body: { success: true, data: DASHBOARD },
    },
    {
      method: "POST",
      path: "/api/v1/sidak/dashboard/forecast",
      body: { success: true, data: { status: "fresh", snapshot: SNAPSHOT } },
    },
    {
      method: "GET",
      path: "/api/v1/sidak/heatmap",
      body: { success: true, data: DECEMBER_HEATMAP },
    },
    {
      method: "GET",
      path: /^\/api\/v1\/sidak\/heatmap\/time-profile\?(?=.*service_type=call)/,
      body: { success: true, data: CALL_TIME_PROFILE },
    },
    {
      method: "GET",
      path: /^\/api\/v1\/sidak\/heatmap\/time-profile\?(?=.*service_type=chat)/,
      body: { success: true, data: CHAT_TIME_PROFILE },
    },
    {
      method: "GET",
      path: /^\/api\/v1\/sidak\/heatmap\/time-profile\?(?=.*service_type=email)/,
      body: {
        success: true,
        data: emptyTimeProfile(
          new URLSearchParams("service_type=email&year=2026"),
        ),
      },
    },
    rankingMock(RANKINGS),
  ];
}

function rankingMock(rankings: readonly object[]): ApiMock {
  return {
    method: "GET",
    path: "/api/v1/sidak/ranking",
    body: {
      success: true,
      data: {
        rankings,
        periods: DASHBOARD.periods,
        folders: DASHBOARD.folders,
        availableYears: [YEAR],
        comparison: null,
        parameters: [{ name: "Akurasi Informasi", category: "critical" }],
      },
    },
  };
}

async function openDashboard(page: Page, search = ""): Promise<ShellAudit> {
  const audit = await openHermeticShell(page, {
    path: `/sidak/dashboard${search}`,
    apiMocks: mocks(),
    waitForUrl: /\/sidak\/dashboard(\?|$)/,
  });
  await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/ranking?"]);
  await expect(page.getByRole("region", { name: "Tren temuan" })).toBeVisible({
    timeout: 20000,
  });
  return audit;
}

const trend = (page: Page) => page.getByRole("region", { name: "Tren temuan" });
const quadrant = (page: Page) =>
  page.getByRole("region", { name: "Posisi agen" });
const timing = (page: Page) =>
  page.getByRole("region", { name: "Kapan temuan terjadi" });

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

test.describe("Redesign Dashboard SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
  });

  test("Tren: satu seri lewat Tampilkan dan periode berjalan seperti Forecast", async ({
    page,
  }) => {
    const audit = await openDashboard(page);
    const panel = trend(page);

    for (const removed of [
      "Total Temuan",
      "Garis proyeksi",
      "Sembunyikan Semua",
      "Tampilkan 2 Parameter",
    ]) {
      await expect(
        panel.getByRole("button", { name: removed, exact: true }),
      ).toHaveCount(0);
    }
    await expect(panel).not.toContainText("maksimal dua seri");

    const picker = panel.getByRole("combobox", { name: "Tampilkan" });
    await expect(picker).toHaveText(/Total temuan/);
    const plot = panel.locator(".recharts-wrapper");
    await expect(
      plot.getByText("Periode berjalan (Belum final)", { exact: true }),
    ).toBeVisible();
    await expect(
      plot.getByText("2 temuan berjalan", { exact: true }),
    ).toBeVisible();
    await expect(plot.getByText("Gap: −12,1", { exact: true })).toBeVisible();
    await expect(panel.locator("circle.sidak-chart-partial-dot")).toHaveCount(
      1,
    );

    await picker.click();
    await page.getByRole("option", { name: "Akurasi Informasi" }).click();
    await expect(picker).toHaveText(/Akurasi Informasi/);
    await expect(
      plot.getByText("1 temuan berjalan", { exact: true }),
    ).toBeVisible();
    await expect(plot.getByText("Gap: −7", { exact: true })).toBeVisible();
    await panel.getByRole("button", { name: "Kembali ke total" }).click();
    await expect(picker).toHaveText(/Total temuan/);
    expectHermetic(audit);
  });

  test("Posisi agen: kuadran dari seluruh ranking cakupan aktif, daftar menaut ke agen", async ({
    page,
  }) => {
    const audit = await openDashboard(page);
    const request = audit.mockedApi.find((entry) =>
      entry.includes("/sidak/ranking?"),
    )!;
    for (const part of [
      "period=range",
      "service_type=call",
      `year=${YEAR}`,
      "folder=team-call",
      "startMonth=1",
      "endMonth=12",
    ]) {
      expect(request).toContain(part);
    }

    await expect(
      page.getByRole("region", { name: "Agen dengan temuan terbanyak" }),
    ).toHaveCount(0);
    const panel = quadrant(page);
    const counts: [string, number][] = [
      ["Skor rendah, banyak temuan", 2],
      ["Kurangi Temuan", 1],
      ["Tingkatkan Skor", 1],
      ["Pertahankan", 2],
    ];
    for (const [title, count] of counts) {
      await expect(
        panel.getByRole("button", {
          name: new RegExp(`^${title}\\s*${count} agen`),
        }),
      ).toBeVisible();
    }
    const prioritas = panel.getByRole("button", {
      name: /^Skor rendah, banyak temuan/,
    });
    await expect(prioritas).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator("circle.matrix-dot")).toHaveCount(
      RANKINGS.length,
    );

    // Panel kanan: peringkat semua agen, urut rank seperti di Ranking.
    await expect(
      page.getByRole("region", { name: /^Agen di kuadran/ }),
    ).toHaveCount(0);
    const ranking = page.getByRole("region", { name: "Peringkat agen" });
    const links = ranking.getByRole("link");
    await expect(links).toHaveCount(RANKINGS.length);
    await expect(links.nth(0)).toHaveAttribute("href", "/sidak/agents/agent-1");
    for (const text of [
      "1",
      "Ayu Larasati",
      "Skor rendah, banyak temuan",
      "Skor 84,5",
      "12",
      "Ada temuan kritikal",
    ]) {
      await expect(links.nth(0)).toContainText(text);
    }
    expect(await links.allInnerTexts()).toEqual(
      RANKINGS.map((agent) => expect.stringContaining(agent.nama)),
    );
    await expect(links.nth(5)).toContainText("Pertahankan");

    await panel.getByRole("button", { name: /^Pertahankan/ }).click();
    await expect(prioritas).toHaveAttribute("aria-pressed", "false");
    // Memilih kuadran hanya menyorot titiknya; peringkat tetap semua agen.
    await expect(links).toHaveCount(RANKINGS.length);

    await expect(
      panel.getByRole("link", { name: "Lihat matriks lengkap di Ranking" }),
    ).toHaveAttribute("href", `/sidak/ranking?service_type=call&year=${YEAR}`);
    expectHermetic(audit);
  });

  test("Posisi agen: titik menampilkan rincian agen saat di-hover, klik menahan kartu", async ({
    page,
  }) => {
    const audit = await openDashboard(page);
    const panel = quadrant(page);
    const dot = panel.getByRole("button", {
      name: "Ayu Larasati: skor 84,5, 12 temuan",
    });
    const card = panel.getByRole("group", { name: "Rincian Ayu Larasati" });
    await expect(card).toHaveCount(0);

    await dot.hover();
    await expect(card).toBeVisible();
    for (const text of [
      "Tim Call",
      "Skor QA",
      "84,5",
      "Total temuan",
      "12",
      "Paling sering",
      "Akurasi Informasi",
    ]) {
      await expect(card).toContainText(text);
    }
    // Kartu di dalam panel, tidak keluar dari tepinya.
    const [cardBox, panelBox] = await Promise.all([
      card.boundingBox(),
      panel.boundingBox(),
    ]);
    expect(cardBox!.x).toBeGreaterThanOrEqual(panelBox!.x);
    expect(cardBox!.x + cardBox!.width).toBeLessThanOrEqual(
      panelBox!.x + panelBox!.width,
    );

    await page.getByRole("heading", { name: "Posisi agen" }).hover();
    await expect(card).toHaveCount(0);

    // Klik menahan kartu supaya tautannya bisa diklik.
    await dot.click();
    await page.getByRole("heading", { name: "Posisi agen" }).hover();
    await expect(card).toBeVisible();
    await expect(dot).toHaveAttribute("aria-pressed", "true");
    await expect(
      card.getByRole("link", { name: "Buka detail agen" }),
    ).toHaveAttribute("href", "/sidak/agents/agent-1");
    await dot.press("Escape");
    await expect(card).toHaveCount(0);

    // Keyboard: fokus pada titik juga menampilkan rincian.
    await panel
      .getByRole("button", { name: "Bima Pratama: skor 90,2, 10 temuan" })
      .focus();
    await expect(
      panel.getByRole("group", { name: "Rincian Bima Pratama" }),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("Peringkat agen: daftar panjang bergulir di dalam panel, setinggi Posisi agen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const many = Array.from({ length: 15 }, (_, index) => ({
      ...RANKINGS[index % RANKINGS.length],
      agentId: `agent-many-${index + 1}`,
      nama: `Agen Contoh ${index + 1}`,
      rank: index + 1,
    }));
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: mocks().map((mock) =>
        mock.path === "/api/v1/sidak/ranking" ? rankingMock(many) : mock,
      ),
      waitForUrl: /\/sidak\/dashboard(\?|$)/,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/ranking?"]);
    const ranking = page.getByRole("region", { name: "Peringkat agen" });
    await expect(ranking.getByRole("link")).toHaveCount(15);

    const position = quadrant(page);
    const [positionBox, rankingBox] = await Promise.all([
      position.boundingBox(),
      ranking.boundingBox(),
    ]);
    expect(Math.abs(positionBox!.y - rankingBox!.y)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(positionBox!.height - rankingBox!.height),
    ).toBeLessThanOrEqual(1);
    // Posisi agen yang menentukan tinggi: tidak ada ruang kosong di bawah plot.
    const emptyBelowPlot = await position.evaluate((panel) => {
      const content = panel.lastElementChild!;
      return (
        content.getBoundingClientRect().bottom -
        content.lastElementChild!.getBoundingClientRect().bottom
      );
    });
    expect(emptyBelowPlot).toBeLessThanOrEqual(1);
    // Daftar bergulir di dalam panel.
    const scroll = await ranking.locator("ol").evaluate((list) => {
      const scroller = list.parentElement!;
      return {
        overflow: getComputedStyle(scroller).overflowY,
        scrollable: scroller.scrollHeight > scroller.clientHeight,
      };
    });
    expect(scroll).toEqual({ overflow: "auto", scrollable: true });
    expectHermetic(audit);
  });

  test("Tata letak: tren selebar penuh setinggi tetap, Parameter teratas di samping Kapan temuan terjadi", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const audit = await openDashboard(page);
    const parameters = page.getByRole("region", { name: "Parameter teratas" });
    await expect(timing(page)).toBeVisible();
    const [trendBox, quadrantBox, paramBox, timingBox] = await Promise.all([
      trend(page).boundingBox(),
      quadrant(page).boundingBox(),
      parameters.boundingBox(),
      timing(page).boundingBox(),
    ]);
    // Tren punya baris sendiri: selebar Parameter + Kapan bersama jaraknya.
    expect(trendBox!.width).toBeGreaterThanOrEqual(
      timingBox!.x + timingBox!.width - paramBox!.x - 1,
    );
    // Parameter teratas di bawah Posisi agen, sebaris di kiri Kapan temuan terjadi.
    expect(paramBox!.y).toBeGreaterThan(quadrantBox!.y + quadrantBox!.height);
    expect(Math.abs(paramBox!.y - timingBox!.y)).toBeLessThanOrEqual(1);
    expect(paramBox!.x + paramBox!.width).toBeLessThan(timingBox!.x);
    // Garis antarbulan lurus: tidak ada kurva Bézier yang menebak nilai di antara bulan.
    const curves = await trend(page)
      .locator("path.recharts-area-curve")
      .evaluateAll((paths) => paths.map((p) => p.getAttribute("d") ?? ""));
    expect(curves.length).toBeGreaterThan(0);
    for (const d of curves) expect(d).not.toMatch(/C/);
    expectHermetic(audit);
  });

  test("Posisi agen: Kurangi Temuan biru (info), Tingkatkan Skor amber (warning)", async ({
    page,
  }) => {
    const audit = await openDashboard(page);
    const swatch = (title: string) =>
      quadrant(page)
        .getByRole("button", { name: new RegExp(`^${title}`) })
        .locator("span[aria-hidden='true']")
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    const token = (name: string) =>
      page.evaluate((n) => {
        const probe = document.createElement("span");
        probe.style.background = `var(${n})`;
        document.body.append(probe);
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      }, name);
    expect(await swatch("Kurangi Temuan")).toBe(await token("--info"));
    expect(await swatch("Tingkatkan Skor")).toBe(await token("--warning"));
    expectHermetic(audit);
  });

  test("Kapan temuan terjadi: Call punya tab hari dan durasi dengan filter yang sama", async ({
    page,
  }) => {
    const audit = await openDashboard(page);
    const panel = timing(page);
    const tabs = panel.getByRole("tab");
    await expect(tabs).toHaveText(["Per hari", "Durasi panggilan"]);
    await expect(panel.getByRole("tab", { name: "Per hari" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      panel.getByText(`Puncak: 2 Desember ${YEAR} · 5 temuan`),
    ).toBeVisible();
    expect(
      audit.mockedApi.some((entry) => entry.includes("/heatmap/time-profile")),
    ).toBe(false);

    await panel.getByRole("tab", { name: "Durasi panggilan" }).click();
    await waitForMockedApi(audit, ["/heatmap/time-profile?"]);
    const request = audit.mockedApi.find((entry) =>
      entry.includes("/heatmap/time-profile?"),
    )!;
    for (const part of [
      "service_type=call",
      "folder_ids=team-call",
      "start_month=1",
      "end_month=12",
      "count_by=parameter",
    ]) {
      expect(request).toContain(part);
    }
    const durations = panel.getByRole("list", {
      name: "Temuan per kategori durasi",
    });
    await expect(durations.getByRole("listitem")).toHaveCount(4);
    await expect(durations.getByRole("listitem").nth(1)).toContainText("9");
    await expect(panel).toContainText("Belum diisi: 2");
    // Panel sudah berbingkai; profil waktu tidak menambah kartu di dalamnya.
    await expect(
      panel.getByRole("group", { name: "Profil waktu temuan" }),
    ).toHaveCSS("border-top-width", "0px");
    expectHermetic(audit);
  });

  test("Kapan temuan terjadi: Chat memakai jam, Email hanya per hari dengan alasannya", async ({
    page,
  }) => {
    const audit = await openDashboard(page, `?layanan=chat&tahun=${YEAR}`);
    const panel = timing(page);
    await expect(panel.getByRole("tab")).toHaveText(["Per hari", "Per jam"]);
    await panel.getByRole("tab", { name: "Per jam" }).click();
    await expect(
      panel.getByRole("list", { name: "Temuan per kategori jam" }),
    ).toBeVisible();
    await expect(panel).toContainText("Jam interaksi dimulai");
    expectHermetic(audit);

    const emailAudit = await openDashboard(
      page,
      `?layanan=email&tahun=${YEAR}`,
    );
    const emailPanel = timing(page);
    await expect(emailPanel.getByRole("tab")).toHaveText(["Per hari"]);
    await expect(emailPanel).toContainText(
      "JAM email diisi dengan arti berbeda antar petugas QA",
    );
    expectHermetic(emailAudit);
  });

  test.describe("gerak", () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
    });

    test("normal: penanda tab bergeser, panel memudar, titik dan baris agen berurutan", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const audit = await openDashboard(page);

      const dots = quadrant(page).locator("circle.matrix-dot");
      await expect(dots).toHaveCount(RANKINGS.length);
      expect(await motionOf(dots.nth(0))).toMatchObject({
        name: "matrix-dot-in",
        delay: "0s",
      });
      expect(await motionOf(dots.nth(1))).toMatchObject({
        name: "matrix-dot-in",
        delay: "0.02s",
      });
      const rows = page
        .getByRole("region", { name: "Peringkat agen" })
        .getByRole("listitem");
      expect(await motionOf(rows.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      expect(await motionOf(rows.nth(1))).toMatchObject({
        name: "motion-rise",
        delay: "0.035s",
      });

      const panel = timing(page);
      const indicator = panel.locator('[data-slot="tabs-indicator"]');
      await expect(indicator).toHaveCount(1);
      expect((await motionOf(indicator)).transition).toContain("0.28s");
      await panel.getByRole("tab", { name: "Durasi panggilan" }).click();
      expect(
        await motionOf(
          panel.getByRole("tabpanel", { name: "Durasi panggilan" }),
        ),
      ).toMatchObject({ name: "motion-fade" });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        )
        .toBe(0);
      expectHermetic(audit);
    });

    test("reduced motion: tanpa animasi dan penanda tab tanpa transisi", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const audit = await openDashboard(page);

      const dot = quadrant(page).locator("circle.matrix-dot").first();
      await expect(dot).toBeAttached();
      expect((await motionOf(dot)).name).toBe("none");
      const row = page
        .getByRole("region", { name: "Peringkat agen" })
        .getByRole("listitem")
        .first();
      expect((await motionOf(row)).name).toBe("none");
      const panel = timing(page);
      expect(
        (await motionOf(panel.locator('[data-slot="tabs-indicator"]')))
          .transition,
      ).toBe("0s");
      await panel.getByRole("tab", { name: "Durasi panggilan" }).click();
      expect(
        (
          await motionOf(
            panel.getByRole("tabpanel", { name: "Durasi panggilan" }),
          )
        ).name,
      ).toBe("none");
      expectHermetic(audit);
    });
  });
});
