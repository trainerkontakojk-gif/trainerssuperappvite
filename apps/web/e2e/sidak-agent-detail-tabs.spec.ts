/**
 * Tab Tren, Heatmap, dan Simulasi di detail agen sesuai mockup "Halaman SIDAK".
 *
 * Hermetic: `/api` di-mock lewat harness detail agen; riwayat simulasi
 * di-mock di spec ini. Plan: plans/markdown/sidak-redesign.md.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  AGENT_ID,
  openAgentDetail,
  type AgentAudit,
} from "./helpers/sidakAgentDetailDatesHarness";
import {
  LAYOUT_FOLDERS,
  richAgentDetailPayload,
  richQuickviewPayload,
} from "./helpers/sidakAgentDetailLayoutFixture";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

const AGENT_NAME = "Rahmawati Kusumaningrum";

const TREND = {
  labels: ["Jun", "Jul", "Agu", "Sep", "Okt"],
  datasets: [
    { label: "Total temuan", data: [2, 2, 4, 3, 6], isTotal: true },
    { label: "Verifikasi data", data: [0, 1, 1, 2, 3], isTotal: false },
    { label: "Informasi tidak lengkap", data: [1, 1, 2, 0, 1], isTotal: false },
    { label: "Hold tanpa izin", data: [0, 0, 1, 1, 1], isTotal: false },
    { label: "Salam penutup", data: [1, 0, 0, 0, 1], isTotal: false },
  ],
};

const COMPARISON = {
  scope: {
    year: 2026,
    serviceType: "call",
    startMonth: 6,
    endMonth: 10,
    teamLabel: "Tim Kartu Kredit",
    serviceLabel: "Call",
  },
  rows: [
    ["total", "Total Temuan", 17, 11.5, 14],
    ["p1", "Verifikasi data", 7, 4, 4.5],
    ["p2", "Informasi tidak lengkap", 5, 3, 3.5],
  ].map(([key, label, agentCount, teamAverage, serviceAverage]) => ({
    key,
    label,
    agentCount,
    teamAverage,
    serviceAverage,
    teamAgentCount: 12,
    serviceAgentCount: 42,
  })),
};

function simulation(
  id: string,
  module: "ketik" | "pdkt" | "telefun",
  scenarioTitle: string,
  occurredAt: string,
  score: number | null,
  reviewStatus: string,
) {
  return {
    id,
    module,
    scenarioTitle,
    occurredAt,
    durationSeconds: 300,
    score,
    scoreScale: module === "telefun" ? 10 : 100,
    reviewStatus,
    simulationSubject: {},
    actor: { userId: "u-1", email: "trainer@example.test", role: "trainer" },
  };
}

const SIMULATIONS = [
  simulation(
    "s-1",
    "ketik",
    "Pinjol Ilegal",
    "2026-10-14T02:12:00.000Z",
    82,
    "completed",
  ),
  simulation(
    "s-2",
    "telefun",
    "Klaim Asuransi Ditolak",
    "2026-10-10T07:30:00.000Z",
    7.4,
    "completed",
  ),
  simulation(
    "s-3",
    "pdkt",
    "Pengecekan SLIK",
    "2026-10-02T03:05:00.000Z",
    null,
    "not_started",
  ),
];

async function open(
  page: Page,
  heatmapCounts: Record<string, number> = { "2026-10-06": 2, "2026-10-09": 1 },
) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const audit: AgentAudit = {
    mockedApi: [],
    blockedApi: [],
    blockedExternal: [],
  };
  await openAgentDetail(page, audit, {
    detailPayload: () => ({
      ...(richAgentDetailPayload() as Record<string, unknown>),
      personalTrend: TREND,
      comparisonTable: COMPARISON,
    }),
    quickviewPayload: richQuickviewPayload(),
    folders: LAYOUT_FOLDERS,
    heatmapCounts,
  });
  const simulationQueries: string[] = [];
  await page.route(
    (url) => url.pathname === `/api/v1/sidak/agents/${AGENT_ID}/simulations`,
    async (route) => {
      const url = new URL(route.request().url());
      simulationQueries.push(url.search);
      const moduleFilter = url.searchParams.get("module");
      const items =
        moduleFilter && moduleFilter !== "all"
          ? SIMULATIONS.filter((item) => item.module === moduleFilter)
          : SIMULATIONS;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { items, nextCursor: null },
        }),
      });
    },
  );
  await expect(page.getByRole("heading", { name: AGENT_NAME })).toBeVisible({
    timeout: 20000,
  });
  return { simulationQueries };
}

const cellsOf = (page: Page, tableName: string) =>
  page
    .getByRole("table", { name: tableName })
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        Array.from(row.querySelectorAll("th, td")).map(
          (cell) => cell.textContent?.replace(/\s+/g, " ").trim() ?? "",
        ),
      ),
    );

async function expectKeyboardScrollable(wrapper: Locator, tableName: string) {
  await expect(wrapper).toBeFocused();
  const table = wrapper.getByRole("table", { name: tableName });
  await expect.soft(table.locator("caption")).toHaveText(tableName);
  await expect(table.locator('thead th:not([scope="col"])')).toHaveCount(0);
  const start = await wrapper.evaluate((element) => element.scrollLeft);
  await wrapper.press("ArrowRight");
  await expect.poll(() => wrapper.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(start);
}

test.describe("Aksesibilitas detail agen", () => {
  test("panah memindahkan fokus; Enter dan Spasi memilih tab dan memperbarui URL", async ({
    page,
  }) => {
    const { simulationQueries } = await open(page);
    const list = page.getByRole("tablist", { name: "Bagian profil agen" });
    const summary = list.getByRole("tab", { name: "Ringkasan" });
    const trend = list.getByRole("tab", { name: "Tren" });
    const simulation = list.getByRole("tab", { name: "Simulasi" });
    const initialUrl = page.url();

    await summary.focus();
    await page.keyboard.press("ArrowRight");
    await expect(trend).toBeFocused();
    await expect(trend).toHaveAttribute("aria-selected", "false");
    await expect(page.getByRole("tabpanel", { name: "Ringkasan" })).toBeVisible();
    await expect(page).toHaveURL(initialUrl);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/tab=trend/);
    await expect(page.getByRole("tabpanel", { name: "Tren" })).toBeVisible();

    await page.keyboard.press("End");
    await expect(simulation).toBeFocused();
    await page.keyboard.press("Home");
    await expect(summary).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(simulation).toBeFocused();
    await expect(page).toHaveURL(/tab=trend/);
    expect(simulationQueries).toEqual([]);
    await page.keyboard.press("Space");
    await expect(page).toHaveURL(/tab=simulations/);
    await expect(page.getByRole("tabpanel", { name: "Simulasi" })).toBeVisible();
  });

  test("Tab keluar dari daftar dan Shift+Tab kembali ke tab aktif", async ({ page }) => {
    await open(page);
    const list = page.getByRole("tablist", { name: "Bagian profil agen" });
    const summary = list.getByRole("tab", { name: "Ringkasan" });
    const trend = list.getByRole("tab", { name: "Tren" });
    const auditYear = page.getByRole("combobox", { name: "Tahun audit" });

    await summary.focus();
    await page.keyboard.press("ArrowRight");
    await expect(trend).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(auditYear).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(summary).toBeFocused();

    await trend.click();
    await page.keyboard.press("ArrowLeft");
    await expect(summary).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(auditYear).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(trend).toBeFocused();
    await expect(page).toHaveURL(/tab=trend/);
  });

  test("tab aktif tetap punya garis bawah yang terlihat dalam forced colors", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await open(page);
    const active = page.getByRole("tab", { selected: true });
    const inactive = page.getByRole("tab", { name: "Tren" });
    const underline = await active.evaluate((tab) => {
      const style = getComputedStyle(tab, "::after");
      return {
        width: parseFloat(style.borderBottomWidth),
        style: style.borderBottomStyle,
        opacity: style.opacity,
      };
    });
    expect(underline).toMatchObject({ style: "solid", opacity: "1" });
    expect(underline.width).toBeGreaterThanOrEqual(1);
    await expect.poll(() => inactive.evaluate((tab) => getComputedStyle(tab, "::after").opacity)).toBe("0");
  });

  test("setiap tab menunjuk panel yang ada, termasuk panel yang belum dibuka", async ({ page }) => {
    await open(page);
    const tabs = page.getByRole("tablist", { name: "Bagian profil agen" }).getByRole("tab");
    await expect(tabs).toHaveCount(6);
    for (const tab of await tabs.all()) {
      await expect(tab).toHaveAttribute("aria-controls", /.+/);
      const id = await tab.getAttribute("aria-controls");
      const panel = page.locator(`[id="${id}"]`);
      await expect(panel).toHaveAttribute("role", "tabpanel");
      await expect(panel).toHaveAttribute("aria-labelledby", (await tab.getAttribute("id"))!);
      await expect(panel.and(page.locator("[aria-label]"))).toHaveCount(0);
      if ((await tab.getAttribute("aria-selected")) === "false") {
        await expect(panel).toBeHidden();
      }
    }
    await expect(page.locator('[aria-label="Peringkat dan forecast"]:not([role])')).toHaveCount(0);
  });

  test("grafik Tren memiliki nama dan alternatif data tanpa role application", async ({ page }) => {
    await open(page);
    await page.getByRole("tab", { name: "Tren" }).click();
    const panel = page.getByRole("tabpanel", { name: "Tren" });
    const chart = panel.getByRole("img", {
      name: "Grafik tren temuan per bulan: Total temuan",
    });
    const monthlyTotals = /Total temuan: Jun 2, Jul 2, Agu 4, Sep 3, Okt 6/;
    await expect(chart).toHaveAccessibleDescription(monthlyTotals);
    // Hanya untuk pembaca layar: angkanya sudah ada di grafik.
    await expect(panel.getByText(monthlyTotals)).toHaveClass("sr-only");
    await expect(panel.locator('svg[role="application"]')).toHaveCount(0);

    await panel.getByRole("combobox", { name: "Tampilkan" }).click();
    await page.getByRole("option", { name: "Verifikasi data" }).click();
    await expect(panel.getByRole("img", {
      name: "Grafik tren temuan per bulan: Verifikasi data",
    })).toHaveAccessibleDescription(/Temuan per parameter/);
  });

  test("tabel Tren dan Simulasi dapat dicapai dengan Tab dan digulir dengan panah", async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole("tab", { name: "Tren" }).click();
    await page.getByRole("combobox", { name: "Garis pembanding" }).focus();
    await page.keyboard.press("Tab");
    await expectKeyboardScrollable(
      page.getByRole("region", { name: "Gulir tabel temuan per parameter" }),
      "Temuan per parameter",
    );

    // Di bawah 640px riwayat berupa daftar, jadi tabelnya diuji di lebar tablet.
    await page.setViewportSize({ width: 660, height: 812 });
    await page.getByRole("tab", { name: "Simulasi" }).click();
    await expect(page.getByRole("table", { name: "Riwayat simulasi" })).toBeVisible();
    const modules = page.getByRole("group", { name: "Filter modul riwayat simulasi" });
    await modules.getByRole("button", { name: "Telefun" }).focus();
    await page.keyboard.press("Tab");
    await expectKeyboardScrollable(
      page.getByRole("region", { name: "Gulir tabel riwayat simulasi" }),
      "Riwayat simulasi",
    );
  });
});

test.describe("Tab detail agen sesuai mockup (hermetic)", () => {
  test.slow();

  test("Tren: dropdown seri dan garis pembanding, lalu tabel temuan per parameter dengan Arah", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("tab", { name: "Tren" }).click();
    const panel = page.getByRole("tabpanel", { name: "Tren" });

    // Bawaan: Total temuan dengan garis putus-putus rata-rata tim per bulan
    // (rata-rata tim 11,5 temuan selama 5 bulan = 2,3 per bulan).
    const series = panel.getByRole("combobox", { name: "Tampilkan" });
    const cohort = panel.getByRole("combobox", { name: "Garis pembanding" });
    await expect(series).toContainText("Total temuan");
    await expect(cohort).toContainText("Rata-rata tim");
    await expect(
      panel.getByText("Rata-rata tim (Tim Kartu Kredit) per bulan: 2,3"),
    ).toBeVisible();
    await expect(panel.locator(".trend-average-line")).toHaveCount(1);
    await expect(panel.getByRole("button", { name: "Total saja" })).toHaveCount(0);

    await series.click();
    await expect(page.getByRole("option")).toHaveText([
      "Total temuan",
      "Total + semua parameter",
      "Verifikasi data",
      "Informasi tidak lengkap",
      "Hold tanpa izin",
      "Salam penutup",
    ]);
    await page.getByRole("option", { name: "Verifikasi data" }).click();
    await cohort.click();
    await page.getByRole("option", { name: "Rata-rata layanan" }).click();
    // Rata-rata layanan untuk Verifikasi data 4,5 temuan / 5 bulan.
    await expect(
      panel.getByText("Rata-rata layanan Call per bulan: 0,9"),
    ).toBeVisible();

    await cohort.click();
    await page.getByRole("option", { name: "Tanpa garis" }).click();
    await expect(panel.getByText(/per bulan: /)).toHaveCount(0);
    await expect(panel.locator(".trend-average-line")).toHaveCount(0);

    const table = page.getByRole("table", { name: "Temuan per parameter" });
    await expect(table).toBeVisible();
    await expect(table.locator("thead th")).toHaveText([
      "Parameter",
      "Jun",
      "Jul",
      "Agu",
      "Sep",
      "Okt",
      "Total",
      "Arah",
    ]);
    // Diurutkan menurut total terbanyak.
    expect(await cellsOf(page, "Temuan per parameter")).toEqual([
      [
        "Verifikasi data",
        "0",
        "1",
        "1",
        "2",
        "3",
        "7",
        "Naik 3 bulan berturut-turut",
      ],
      ["Informasi tidak lengkap", "1", "1", "2", "0", "1", "5", "Naik turun"],
      ["Hold tanpa izin", "0", "0", "1", "1", "1", "3", "Stabil"],
      ["Salam penutup", "1", "0", "0", "0", "1", "2", "Muncul lagi"],
    ]);
  });

  test("Heatmap: kalender di kiri, tanggal terpilih dan fakta singkat di kanan", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("tab", { name: "Heatmap" }).click();
    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    await expect(calendar).toBeVisible();

    const aside = page.getByRole("complementary", {
      name: "Ringkasan heatmap agen",
    });
    await expect(aside).toBeVisible();
    const calendarBox = await page
      .getByTestId("agent-heatmap-calendar")
      .boundingBox();
    const asideBox = await aside.boundingBox();
    if (!calendarBox || !asideBox) throw new Error("heatmap tidak ter-render");
    expect(asideBox.x).toBeGreaterThanOrEqual(
      calendarBox.x + calendarBox.width - 1,
    );
    expect(Math.abs(asideBox.y - calendarBox.y)).toBeLessThanOrEqual(40);

    await expect(aside.getByText("Hari dengan temuan")).toBeVisible();
    await expect(aside.getByTestId("agent-heatmap-fact-days")).toHaveText("2");
    await expect(aside.getByTestId("agent-heatmap-fact-peak")).toHaveText(
      "6 Okt",
    );

    await page.getByRole("button", { name: /^06\/10\/2026:/ }).click();
    await expect(aside.getByTestId("agent-heatmap-selected-day")).toHaveText(
      "Selasa, 6 Oktober 2026",
    );
  });

  test("Heatmap: bar hari di bawah kalender agen", async ({ page }) => {
    await open(page);
    await page.getByRole("tab", { name: "Heatmap" }).click();
    const panel = page.getByRole("tabpanel", { name: "Heatmap" });
    const bars = panel.getByRole("group", { name: "Per hari" });
    await expect(bars).toBeVisible();
    // 6 Okt (Selasa) = 2, 9 Okt (Jumat) = 1.
    const days = bars.getByRole("listitem");
    await expect(days.filter({ hasText: "Selasa" })).toContainText("2 temuan");
    await expect(days.filter({ hasText: "Jumat" })).toContainText("1 temuan");
    const calBox = await page.getByTestId("agent-heatmap-calendar").boundingBox();
    const barBox = await bars.boundingBox();
    expect(barBox!.y).toBeGreaterThan(calBox!.y);
  });

  test("Simulasi: tabel Modul, Skenario, Tanggal, Telaah, Skor dengan filter modul", async ({
    page,
  }) => {
    const { simulationQueries } = await open(page);
    await page.getByRole("tab", { name: "Simulasi" }).click();

    const table = page.getByRole("table", { name: "Riwayat simulasi" });
    await expect(table).toBeVisible();
    await expect(table.locator("thead th")).toHaveText([
      "Modul",
      "Skenario",
      "Tanggal",
      "Telaah",
      "Skor",
      "Aksi",
    ]);
    const rows = await cellsOf(page, "Riwayat simulasi");
    expect(rows.map((row) => [row[0], row[1], row[3], row[4]])).toEqual([
      ["KETIK", "Pinjol Ilegal", "Selesai", "82 / 100"],
      ["Telefun", "Klaim Asuransi Ditolak", "Selesai", "7,4 / 10"],
      ["PDKT", "Pengecekan SLIK", "Belum ditelaah", "—"],
    ]);
    await expect(
      table.getByRole("button", { name: "Lihat telaah Pinjol Ilegal" }),
    ).toBeVisible();
    await expect(
      table.getByRole("button", { name: "Lihat sesi Pengecekan SLIK" }),
    ).toBeVisible();

    const filter = page.getByRole("group", {
      name: "Filter modul riwayat simulasi",
    });
    await filter.getByRole("button", { name: "Telefun" }).click();
    await expect(
      filter.getByRole("button", { name: "Telefun" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    expect(
      simulationQueries.some((query) => query.includes("module=telefun")),
    ).toBe(true);
    await expect(
      page.getByText("Skala skor: KETIK dan PDKT 0–100, Telefun 0–10."),
    ).toBeVisible();
  });
});

test.describe("Simulasi: detail telaah", () => {
  test("Lihat telaah membuka tampilan sesi yang sama dengan Monitoring", async ({
    page,
  }) => {
    await open(page);
    await page.route(
      (url) =>
        url.pathname === `/api/v1/sidak/agents/${AGENT_ID}/simulations/ketik/s-1`,
      (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: {
              module: "ketik",
              header: {
                scenario_title: "Pinjol Ilegal",
                occurred_at: "2026-10-14T02:12:00.000Z",
                actor_name: "Trainer",
                duration_seconds: 300,
              },
              user_email: "trainer@example.test",
              user_role: "trainer",
              simulationSubject: null,
              review_status: "completed",
              scores: { final: 82, empathy: 80, probing: 75, typo: 90, compliance: 85 },
              session: {
                consumerName: "Bu Sri",
                consumerPhone: null,
                consumerCity: null,
                simulationDuration: 10,
                messages: [
                  {
                    id: "m1",
                    sender: "consumer",
                    text: "Saya ditagih pinjol yang tidak saya kenal.",
                    timestamp: "2026-10-14T02:12:00.000Z",
                  },
                ],
              },
              review: {
                id: "r-1",
                sessionId: "s-1",
                aiSummary: "Agen tenang dan jelas.",
                strengths: [],
                weaknesses: [],
                coachingFocus: [],
                education: null,
                createdAt: "2026-10-14T02:20:00.000Z",
              },
              typos: [],
            },
          }),
        }),
    );
    await page.getByRole("tab", { name: "Simulasi" }).click();
    const trigger = page
      .getByRole("table", { name: "Riwayat simulasi" })
      .getByRole("button", { name: "Lihat telaah Pinjol Ilegal" });
    await trigger.click();

    const dialog = page.getByRole("dialog", { name: "Pinjol Ilegal" });
    await expect(dialog.getByRole("region", { name: "Penilaian AI" })).toContainText(
      "82 / 100",
    );
    await expect(dialog.getByRole("region", { name: "Transkrip chat" })).toContainText(
      "Saya ditagih pinjol yang tidak saya kenal.",
    );
    await expect(dialog).toContainText("Agen tenang dan jelas.");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});

test("audit #12: heading mengikuti tingkat bagian dan memakai ukuran serta font yang sama", async ({ page }) => {
  await open(page);
  const summary = page.getByRole("tabpanel", { name: "Ringkasan" });
  const readHeadingStyle = (heading: Locator) => heading.evaluate((node) => {
    const { fontFamily, fontSize } = getComputedStyle(node);
    return { fontFamily, fontSize };
  });
  const sectionStyle = await readHeadingStyle(summary.getByRole("heading", { level: 2, name: "Skor per bulan" }));

  for (const [tab, title] of [
    ["Tren", "Tren temuan per bulan"],
    ["Simulasi", "Riwayat simulasi"],
    ["Heatmap", "Heatmap temuan"],
  ]) {
    await page.getByRole("tab", { name: tab }).click();
    const heading = page.getByRole("tabpanel", { name: tab }).getByRole("heading", { level: 2, name: title });
    await expect(heading).toBeVisible();
    expect(await readHeadingStyle(heading)).toEqual(sectionStyle);
    if (tab === "Heatmap") {
      await expect(
        page.getByText(
          "Jumlah temuan per tanggal layanan, bukan tingkat kesalahan.",
        ),
      ).toBeVisible();
    }
  }

  // Tab Temuan: nama tab sudah menyebut isinya, jadi judulnya hanya untuk
  // pembaca layar.
  await page.getByRole("tab", { name: "Temuan" }).click();
  const findings = page.getByRole("tabpanel", { name: "Temuan" });
  await expect(findings.getByRole("heading", { level: 2, name: "Temuan audit" })).toHaveClass("sr-only");
  await expect(findings.getByRole("heading", { level: 3, name: /Juni 2026/ })).toBeVisible();
  const ticket = findings.getByRole("region", { name: "Tiket TKT-2026-06-118" });
  await expect(ticket.getByRole("heading", { level: 4, name: "TKT-2026-06-118" })).toBeVisible();
  await expect(ticket.getByRole("heading", { level: 5 })).toHaveCount(2);
});

test("audit #8/#15: dialog mengelompokkan tanggal dan mengembalikan fokus", async ({ page }, testInfo) => {
  await open(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.getByRole("tab", { name: "Temuan" }).click();
  const findings = page.getByRole("tabpanel", { name: "Temuan" });
  const ticket = findings.getByRole("region", { name: "Tiket TKT-2026-06-118" });
  const edit = ticket.getByRole("button", { name: /^Edit temuan/ }).first();
  await edit.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
  const close = dialog.getByRole("button", { name: "Tutup edit temuan" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Simpan perubahan" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  const dates = dialog.getByRole("group", { name: "Tanggal temuan" });
  await expect(dates.getByLabel("Tanggal layanan")).toHaveValue("2026-06-11");
  await expect(dates.getByLabel("Tanggal sampel")).toHaveAccessibleDescription("Belum diisi");
  await expect(dialog.getByText("2026-06-11", { exact: true })).toHaveCount(0);
  await dates.scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: testInfo.outputPath("edit-temuan-375.png") });

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
});

test("audit #9/#14: status tanggal dan loading heatmap diumumkan tanpa memindahkan fokus", async ({ page }, testInfo) => {
  await open(page);
  await page.getByRole("tab", { name: "Heatmap" }).click();
  const panel = page.getByRole("tabpanel", { name: "Heatmap" });
  const calendar = panel.getByRole("grid", { name: "Kalender temuan 2026" });
  const aside = panel.getByRole("complementary", { name: "Ringkasan heatmap agen" });
  const selection = aside.getByRole("status");
  await expect(calendar).toBeVisible();
  await expect.soft(selection).toContainText("Pilih tanggal di kalender");
  const day = calendar.getByRole("button", { name: "06/10/2026: 2 temuan" });
  await day.click();
  await expect.soft(selection).toContainText("2 temuan");
  await expect(aside.getByTestId("agent-heatmap-selected-day")).toBeVisible();
  await expect(day).toBeFocused();

  let releaseRequest!: () => void;
  const pending = new Promise<void>((resolve) => { releaseRequest = resolve; });
  await page.route((url) => url.pathname === "/api/v1/sidak/heatmap" && url.searchParams.get("count_by") === "tiket", async (route) => {
    await pending;
    await route.fallback();
  });
  const ticket = panel.getByRole("button", { name: "Tiket", exact: true });
  await ticket.click();
  try {
    await expect(panel.getByRole("status").filter({ hasText: "Memuat heatmap per tiket" })).toBeVisible();
    await expect(calendar).toHaveCount(0);
    await expect(ticket).toBeFocused();
    await panel.screenshot({ path: testInfo.outputPath("heatmap-loading.png") });
  } finally {
    releaseRequest();
  }
  await expect(calendar).toBeVisible();
  await expect(panel.getByText("Memuat heatmap per tiket…")).toHaveCount(0);
  await expect(panel.getByRole("status").filter({ hasText: "Heatmap per tiket sudah dimuat." })).toHaveCount(1);
  await expect(ticket).toBeFocused();
});

test("token warna detail agen mengikuti tema dan angka heatmap tetap terbaca", async ({
  page,
}, testInfo) => {
  await open(page, {
    "2026-10-01": 1,
    "2026-10-02": 2,
    "2026-10-03": 3,
    "2026-10-04": 4,
    "2026-10-05": 5,
    "2026-10-06": 6,
  });
  const forecast = page
    .getByRole("group", { name: "Forecast: Memburuk" })
    .getByText("Memburuk", { exact: true });
  await expect(forecast).toBeVisible();
  const override = await page.addStyleTag({
    content: ":root { --destructive-text: #654321; }",
  });
  await expect.soft(forecast).toHaveCSS("color", "rgb(101, 67, 33)");
  await override.evaluate((style) => {
    style.parentNode?.removeChild(style);
  });

  await page.getByRole("tab", { name: "Heatmap" }).click();
  await page.getByRole("switch", { name: "Tampilkan tanggal" }).click();
  const calendar = page.getByTestId("agent-heatmap-calendar");
  const cells = calendar.locator("[data-intensity]");
  const peak = calendar.locator('[data-date="2026-10-06"]');
  const contrastOptions = { selector: "[data-intensity]" };
  let lightPeak: string | undefined;
  for (const [theme, width] of [["light", 1440], ["dark", 375]] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await setDocumentTheme(page, theme);
    const colors = await cells.evaluateAll((days) => [
      ...new Set(days.map((day) => getComputedStyle(day).backgroundColor)),
    ]);
    expect(colors).toHaveLength(5);
    const peakColor = await peak.evaluate((day) => getComputedStyle(day).backgroundColor);
    if (theme === "light") lightPeak = peakColor;
    else expect(peakColor).not.toBe(lightPeak);
    expect.soft(await findLowContrastText(calendar, contrastOptions), theme).toEqual([]);
    await peak.scrollIntoViewIfNeeded();
    await calendar.screenshot({ path: testInfo.outputPath(`heatmap-${theme}.png`) });
  }

  await page.emulateMedia({ forcedColors: "active" });
  expect.soft(await findLowContrastText(calendar, contrastOptions), "forced colors").toEqual([]);
  await page.addStyleTag({ content: ":root { --sidak-heatmap-4: #765432; }" });
  await expect(peak).toHaveCSS("background-color", "rgb(118, 84, 50)");
});

test.describe("Heatmap detail agen ke tab Temuan", () => {
  test("tanggal terpilih menyebut tiketnya dan membuka grup tiket di tab Temuan", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const audit: AgentAudit = {
      mockedApi: [],
      blockedApi: [],
      blockedExternal: [],
    };
    await openAgentDetail(page, audit, {
      detailPayload: () => ({
        ...(richAgentDetailPayload() as Record<string, unknown>),
        personalTrend: TREND,
      }),
      quickviewPayload: richQuickviewPayload(),
      folders: LAYOUT_FOLDERS,
      heatmapCounts: { "2026-06-12": 2 },
      heatmapTickets: {
        "2026-06-12": [{ noTiket: "TKT-2026-06-142", month: 6, year: 2026 }],
      },
    });
    await expect(page.getByRole("heading", { name: AGENT_NAME })).toBeVisible({
      timeout: 20000,
    });
    await page.getByRole("tab", { name: "Heatmap" }).click();
    await page.getByRole("button", { name: "12/06/2026: 2 temuan" }).click();

    const aside = page.getByRole("complementary", {
      name: "Ringkasan heatmap agen",
    });
    await expect(aside).toContainText("TKT-2026-06-142");
    await aside
      .getByRole("button", { name: "Buka TKT-2026-06-142 di tab Temuan" })
      .click();

    await expect(page.getByRole("tab", { name: "Temuan" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const group = page
      .getByRole("tabpanel", { name: "Temuan" })
      .getByRole("region", { name: "Tiket TKT-2026-06-142" });
    await expect(group).toBeFocused();
  });
});

test.describe("Detail agen mengikuti cakupan bersama", () => {
  test("layanan, tahun, dan bulan dari alamat dipakai request dan tetap saat ganti tab", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const audit: AgentAudit = {
      mockedApi: [],
      blockedApi: [],
      blockedExternal: [],
    };
    await openAgentDetail(page, audit, {
      detailPayload: () => ({
        ...(richAgentDetailPayload() as Record<string, unknown>),
        personalTrend: TREND,
      }),
      quickviewPayload: richQuickviewPayload(),
      folders: LAYOUT_FOLDERS,
      query: "?layanan=call&tahun=2025&dari=3&sampai=6",
    });
    await expect
      .poll(() => audit.detailQueries?.[0] ?? "")
      .toContain("year=2025");
    const first = new URLSearchParams(audit.detailQueries![0]);
    // Layanan awal = layanan terbaru agen, bukan layanan dari alamat: request
    // pertama tanpa filter layanan, lalu difilter ke layanan terbaru (call).
    expect(first.get("service_type")).toBeNull();
    expect(first.get("startMonth")).toBe("3");
    expect(first.get("endMonth")).toBe("6");
    await expect
      .poll(() => audit.detailQueries?.at(-1) ?? "")
      .toContain("service_type=call");

    await page.getByRole("tab", { name: "Tren" }).click();
    await expect(page).toHaveURL(/tab=trend/);
    await expect(page).toHaveURL(/tahun=2025/);
    await expect(page).toHaveURL(/dari=3/);
    await expect(page).toHaveURL(/sampai=6/);
  });
});
