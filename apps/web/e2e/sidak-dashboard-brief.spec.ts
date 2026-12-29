import { expect, test } from "@playwright/test";
import { openSelect, pickSelect, selectTrigger } from "./helpers/pickSelect";
import type { DashboardInsights } from "@trainers/types";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { ACCESS_MOCK, homeDashboardData } from "./helpers/sidakHomeFixture";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

const YEAR = new Date().getFullYear();
const FOCUS = "Akurasi informasi";
const RECOMMENDATION =
  "Fokuskan coaching pada validasi aturan dan akurasi informasi sebelum jawaban final.";
const insights: DashboardInsights = {
  latestLabel: "Okt 26",
  previousLabel: "Sep 26",
  what: {
    headline: "Temuan naik 30% dari Sep 26",
    text: "Rata-rata temuan per agen diaudit juga naik (2 → 2,6), jadi kualitas memang menurun.",
    tone: "bad",
    findingsChangePct: 30,
    perAuditedLatest: 2.6,
    perAuditedPrevious: 2,
  },
  soWhat: {
    headline: "Kurang 5 poin dari target 95",
    text: "Skor rata-rata 90% di Okt 26, 5 poin di bawah target 95; 2 agen masih di bawah 95.",
    tone: "bad",
    scoreGapToTarget: 5,
    belowTargetCount: 2,
  },
  focusParameter: {
    name: FOCUS,
    category: "critical",
    latestCount: 12,
    change: 6,
    recommendation: RECOMMENDATION,
    agents: [
      { agentId: "agent-a", nama: "Ayu Larasati", tim: "Tim Call", count: 8 },
      { agentId: "agent-b", nama: "Dimas", tim: null, count: 4 },
    ],
  },
  nowWhat: {
    headline: `Coaching 2 agen untuk ${FOCUS}`,
    text: RECOMMENDATION,
    action: "coach_focus_agents",
  },
  runningPeriod: null,
  parameterChanges: [
    { name: "Verifikasi data", latestCount: 40, change: -3 },
    { name: FOCUS, latestCount: 12, change: 6 },
  ],
};
const TWO_PERIOD_TREND = {
  labels: ["Sep 26", "Okt 26"],
  datasets: [
    { label: "Total Temuan", data: [20, 26], isTotal: true },
    { label: "Verifikasi data", data: [43, 40], isTotal: false },
    { label: FOCUS, data: [6, 12], isTotal: false },
  ],
};
function mocks(
  value: DashboardInsights | null,
  paramTrend: typeof TWO_PERIOD_TREND = TWO_PERIOD_TREND,
): ApiMock[] {
  return [
    {
      ...ACCESS_MOCK,
      body: {
        success: true,
        data: {
          sidak: { status: "approved", module: "sidak", created_at: null },
        },
      },
    },
    {
      method: "GET",
      path: "/api/v1/sidak/dashboard",
      body: {
        success: true,
        data: homeDashboardData({
          insights: value,
          paretoData: [
            ...Array.from({ length: 13 }, (_, index) => ({
              name: index === 0 ? "Verifikasi data" : `Parameter ${index}`,
              fullName: index === 0 ? "Verifikasi data" : `Parameter ${index}`,
              count: 80 - index * 5,
              cumulative: 0,
              category: "non_critical",
            })),
            {
              name: FOCUS,
              fullName: FOCUS,
              count: 12,
              cumulative: 92,
              category: "critical",
            },
          ],
          paramTrend,
        }),
      },
    },
    {
      method: "POST",
      path: "/api/v1/sidak/dashboard/forecast",
      body: { success: true, data: { status: "missing", snapshot: null } },
    },
    {
      method: "GET",
      path: "/api/v1/sidak/heatmap",
      body: {
        success: true,
        data: {
          mode: "agent",
          year: YEAR,
          serviceType: "call",
          dateBasis: "tanggal_layanan",
          countBy: "parameter",
          agentId: null,
          days: [],
          totalFindings: 0,
          missingDateFindingsAllPeriods: 0,
        },
      },
    },
    // Kuadran "Posisi agen" membaca seluruh ranking cakupan.
    {
      method: "GET",
      path: "/api/v1/sidak/ranking",
      body: {
        success: true,
        data: {
          rankings: [],
          periods: [],
          folders: [],
          availableYears: [YEAR],
          comparison: null,
          parameters: [],
        },
      },
    },
  ];
}
test.beforeAll(assertLocalDevOnlyTarget);

test(
  "Buka TNA tanpa panah dan label atur ulang filter",
  { tag: "@hp" },
  async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&dari=9&sampai=10&tim=ALL`,
      apiMocks: mocks(insights),
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
    const link = page.getByRole("link", { name: "Buka TNA", exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/tna");
    await expect(link.locator("svg")).toHaveCount(0);
    const toggle = page.getByRole("button", { name: /^Ubah filter:/ });
    const phone = (page.viewportSize()?.width ?? 1280) < 1024;
    if (phone) await toggle.click();
    await expect(
      page.getByRole("button", { name: "Atur ulang filter", exact: true }),
    ).toBeVisible();
    if (phone) await page.getByRole("button", { name: "Tutup filter" }).click();
    await expect(link).toBeVisible();
    expectHermetic(audit);
  },
);

const LONG_SERIES = [
  "Kesesuaian dan kelengkapan pengiriman hasil iDeb kepada pemohon (Layanan Penarikan)",
  "Kesesuaian Input Data Pendaftaran (Layanan Pendaftaran) — Kesalahan penulisan identitas",
  "Kesesuaian Input Data Pendaftaran (Layanan Pendaftaran) — Kesalahan pemilihan jenis pemohon",
];

test(
  "Lihat ranking tanpa panah; pilihan Tampilkan terbaca utuh di bawah kolomnya",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&dari=9&sampai=10&tim=ALL`,
      apiMocks: mocks(
        {
          ...insights,
          focusParameter: null,
          nowWhat: { ...insights.nowWhat, action: "open_ranking" },
        },
        {
          labels: TWO_PERIOD_TREND.labels,
          datasets: [
            TWO_PERIOD_TREND.datasets[0],
            ...LONG_SERIES.map((label) => ({
              label,
              data: [6, 12],
              isTotal: false,
            })),
          ],
        },
      ),
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
    const link = page.getByRole("link", { name: "Lihat ranking", exact: true });
    await expect(link).toBeVisible();
    await expect(link.locator("svg")).toHaveCount(0);

    const trigger = selectTrigger(page, "Tampilkan");
    // Sisakan ruang di bawah kolom supaya daftar tidak perlu membuka ke atas.
    await trigger.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const listbox = await openSelect(trigger);
    await expect(listbox.getByRole("option")).toHaveCount(4);
    const popup = page.locator('[data-slot="select-content"]');
    // Daftar tidak menutupi kolomnya dan tidak keluar layar.
    await expect
      .poll(async () => {
        const field = (await trigger.boundingBox())!;
        const list = (await popup.boundingBox())!;
        return list.y >= field.y + field.height;
      })
      .toBe(true);
    for (const name of LONG_SERIES) {
      const clipped = await listbox
        .getByRole("option", { name, exact: true })
        .evaluate((option) => {
          const text = document.createRange();
          text.selectNodeContents(option);
          const box = option
            .closest('[data-slot="select-content"]')!
            .getBoundingClientRect();
          const edge = Math.min(box.right, window.innerWidth);
          return [...text.getClientRects()].some(
            (rect) => rect.right > edge + 1 || rect.left < box.left - 1,
          );
        });
      expect(clipped, name).toBe(false);
    }
    await page.screenshot({ path: testInfo.outputPath("tampilkan-buka.png") });

    await listbox
      .getByRole("option", { name: LONG_SERIES[1], exact: true })
      .click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    // Nama panjang yang terpilih tetap di dalam kotaknya.
    const overflow = await trigger.evaluate((field) => {
      const value = field
        .querySelector('[data-slot="select-value"]')!
        .getBoundingClientRect();
      const box = field.getBoundingClientRect();
      return Math.max(box.top - value.top, value.bottom - box.bottom);
    });
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: testInfo.outputPath("tampilkan-terpilih.png"),
    });
    expectHermetic(audit);
  },
);

test(
  "Periode berjalan tidak ikut dinilai; tiap fakta sekali; angka grafik tetap di layar",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-11-10T05:00:00Z"));
    const points = (values: number[]) =>
      ["Sep 26", "Okt 26", "Nov 26"].map((label, i) => ({
        label,
        value: values[i],
      }));
    const base = mocks(
      { ...insights, runningPeriod: { label: "Nov 26", total: 3 } },
      {
        labels: ["Sep 26", "Okt 26", "Nov 26"],
        datasets: [
          { label: "Total Temuan", data: [20, 26, 3], isTotal: true },
          { label: LONG_SERIES[1], data: [6, 12, 1], isTotal: false },
        ],
      },
    ).map((mock) => {
      if (mock.path !== "/api/v1/sidak/dashboard") return mock;
      const body = mock.body as { success: true; data: object };
      return {
        ...mock,
        body: {
          ...body,
          data: { ...body.data, sparklines: { "total-defects": points([20, 26, 3]) } },
        },
      };
    });
    const audit = await openHermeticShell(page, {
      path: `/sidak/dashboard?layanan=call&tahun=2026&dari=9&sampai=11&tim=ALL`,
      apiMocks: base,
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);

    const brief = page.getByRole("region", { name: "Kesimpulan", exact: true });
    await expect(brief).toContainText("Okt 26 memburuk");
    await expect(brief).toContainText(
      "Nov 26 masih berjalan, 3 temuan sejauh ini.",
    );
    // 20 → 26, bukan 26 → 3 dari periode yang belum penuh.
    const kpis = page.getByRole("region", { name: "Indikator utama" });
    await expect(kpis.getByRole("article").first()).toContainText("Naik 30,0%");
    await expect(
      kpis.getByText("Perubahan: Okt 26 dibanding Sep 26"),
    ).toBeVisible();
    await expect(page.getByText(/vs Sep 26/)).toHaveCount(0);

    await pickSelect(page, "Tampilkan", LONG_SERIES[1]);
    const trend = page.getByRole("region", { name: "Tren temuan", exact: true });
    await expect(trend.getByText(/Belum ada proyeksi/)).toHaveCount(0);
    // Satu gaya dengan Beranda: judul Outfit 16px, tautan bergaris bawah,
    // garis tanpa isian, penanda kotak, periode berjalan kotak kosong.
    const title = trend.getByRole("heading", { name: "Tren temuan" });
    await expect(title).toHaveCSS("font-family", /Outfit/);
    await expect(title).toHaveCSS("font-size", "16px");
    await expect(
      trend.getByRole("link", { name: "Analisis lengkap" }),
    ).toHaveCSS("text-decoration-line", "underline");
    await expect(trend.locator("rect.sidak-chart-partial-dot")).toHaveCount(1);
    await expect(
      trend.locator("rect.sidak-chart-actual-dot").first(),
    ).toBeVisible();
    const plot = trend.locator("svg.recharts-surface").first();
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    const tooltip = trend.locator(".recharts-default-tooltip");
    for (const part of [0.15, 0.5, 0.85]) {
      await page.mouse.move(box.x + box.width * part, box.y + box.height / 2);
      await expect(tooltip).toBeVisible();
      await expect
        .poll(async () => {
          const tip = (await tooltip.boundingBox())!;
          return tip.x >= 0 && tip.x + tip.width <= page.viewportSize()!.width;
        })
        .toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath("periode-berjalan.png") });
    expectHermetic(audit);
  },
);

test("Kesimpulan tampil sebagai strip ringkas dengan aksi coaching; responsif light/dark", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const audit = await openHermeticShell(page, {
    path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&dari=9&sampai=10&tim=ALL`,
    apiMocks: mocks(insights),
  });
  await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
  const brief = page.getByRole("region", { name: "Kesimpulan", exact: true });
  await expect(brief).toBeVisible();
  await expect(
    brief.getByRole("heading", { name: "Kesimpulan" }),
  ).toBeAttached();
  await expect(brief.getByRole("heading")).toHaveCount(1);
  await expect(brief).toContainText("Okt 26 memburuk");
  // Besar perubahannya cukup di kartu Total temuan.
  await expect(brief).not.toContainText("Temuan naik 30%");
  await expect(brief).toContainText(
    "Skor rata-rata 90% di Okt 26, 5 poin di bawah target 95; 2 agen masih di bawah 95.",
  );
  await expect(brief).toContainText(
    `Parameter yang paling naik: ${FOCUS} (+6 temuan); 2 agen dengan temuan ${FOCUS}.`,
  );
  await expect(brief).not.toContainText("Target 95 tercapai");
  await expect(brief.getByRole("link", { name: "Buka TNA" })).toHaveAttribute(
    "href",
    "/tna",
  );
  await expect(brief.getByRole("list")).toHaveCount(0);
  await expect(
    brief.getByRole("link", { name: /Ayu Larasati|Dimas/ }),
  ).toHaveCount(0);
  await expect(brief.getByRole("button", { name: /agen lainnya/ })).toHaveCount(
    0,
  );
  await expect(brief.locator("summary")).toHaveCount(0);
  const parameters = page.getByRole("region", { name: "Parameter teratas" });
  // The coaching suggestion lives in Kesimpulan only; the ranking stays a ranking.
  await expect(
    parameters.getByText(RECOMMENDATION, { exact: true }),
  ).toHaveCount(0);
  await expect(parameters).not.toContainText("Saran coaching");
  await expect(
    parameters.getByText("Tanda + dan − dibanding Sep 26"),
  ).toBeVisible();
  await expect(parameters.getByText("+6", { exact: true })).toBeVisible();
  await expect(parameters.getByText("−3", { exact: true })).toBeVisible();
  // Agent names belong in TNA, not the summary or parameter ranking.
  await expect(
    parameters.getByRole("link", { name: /Ayu Larasati/ }),
  ).toHaveCount(0);
  const trend = page.getByRole("region", { name: "Tren temuan", exact: true });
  const series = trend.getByRole("combobox", { name: "Tampilkan" });
  await expect(series).toHaveText(/Total temuan/);
  // Kenaikan parameter fokus sudah disebut di Kesimpulan, tidak diulang di sini.
  await expect(trend).not.toContainText("Kenaikan Okt 26");
  // Parameter fokus bisa dibuka sebagai satu seri, lalu kembali ke total.
  await pickSelect(page, "Tampilkan", FOCUS);
  await expect(series).toContainText(FOCUS);
  await trend.getByRole("button", { name: "Kembali ke total" }).click();
  await expect(series).toHaveText(/Total temuan/);
  // Desktop keeps the action beside the content in one compact card.
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktopCard = await brief.boundingBox();
  const actionBox = await brief
    .getByRole("link", { name: "Buka TNA" })
    .boundingBox();
  expect(desktopCard?.height).toBeLessThan(120);
  expect(actionBox?.height).toBeGreaterThanOrEqual(44);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      await brief.scrollIntoViewIfNeeded();
      expect(
        await findLowContrastText(brief, {
          selector: "p,span,h3,a,summary",
          leafOnly: true,
        }),
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`brief-${width}-${theme}.png`),
      });
    }
  }
  expectHermetic(audit);
});

test("leader has no TNA action; ranking fallback carries the same context; null insight stays absent", async ({
  page,
}) => {
  test.setTimeout(60_000);
  for (const value of [
    insights,
    {
      ...insights,
      focusParameter: null,
      nowWhat: {
        headline: "Mulai dari agen dengan temuan terbanyak",
        text: "Tidak ada parameter yang naik 5 temuan atau lebih dari Sep 26.",
        action: "open_ranking" as const,
      },
    },
    null,
  ]) {
    const audit = await openHermeticShell(page, {
      path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&tim=ALL`,
      auth: { role: "leader" },
      apiMocks: mocks(value),
    });
    await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
    const brief = page.getByRole("region", { name: "Kesimpulan", exact: true });
    if (value === null) await expect(brief).toHaveCount(0);
    else {
      await expect(brief).toBeVisible();
      await expect(brief.getByRole("link", { name: "Buka TNA" })).toHaveCount(
        0,
      );
      if (value.nowWhat.action === "open_ranking")
        await expect(
          brief.getByRole("link", { name: "Lihat ranking" }),
        ).toHaveAttribute(
          "href",
          `/sidak/ranking?service_type=call&year=${YEAR}`,
        );
    }
    expectHermetic(audit);
  }
});

test("agent count stays in the strip without exposing names or a disclosure", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const many = ["Ayu", "Bima", "Citra", "Dewi", "Eko"].map((nama, n) => ({
    agentId: `agent-${n}`,
    nama,
    tim: "Tim Call",
    count: 5 - n,
  }));
  const audit = await openHermeticShell(page, {
    path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&tim=ALL`,
    apiMocks: mocks({
      ...insights,
      focusParameter: { ...insights.focusParameter!, agents: many },
      nowWhat: {
        ...insights.nowWhat,
        headline: `Coaching 5 agen untuk ${FOCUS}`,
      },
    }),
  });
  await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
  const brief = page.getByRole("region", { name: "Kesimpulan", exact: true });
  await expect(brief).toContainText(
    `Parameter yang paling naik: ${FOCUS} (+6 temuan); 5 agen dengan temuan ${FOCUS}.`,
  );
  await expect(brief.getByRole("list")).toHaveCount(0);
  await expect(
    brief.getByRole("link", { name: /Ayu|Bima|Citra|Dewi|Eko/ }),
  ).toHaveCount(0);
  await expect(brief.getByRole("button", { name: /agen lainnya/ })).toHaveCount(
    0,
  );
  expectHermetic(audit);
});

test("trend chart labels only the latest, highest and lowest actual points", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const audit = await openHermeticShell(page, {
    path: `/sidak/dashboard?layanan=call&tahun=${YEAR}&tim=ALL`,
    apiMocks: mocks(insights, {
      labels: ["Mei 26", "Jun 26", "Jul 26", "Agt 26", "Sep 26", "Okt 26"],
      datasets: [
        { label: "Total Temuan", data: [10, 30, 20, 5, 15, 25], isTotal: true },
        { label: "Verifikasi data", data: [1, 2, 3, 4, 5, 6], isTotal: false },
        { label: FOCUS, data: [6, 7, 8, 9, 10, 12], isTotal: false },
      ],
    }),
  });
  await waitForMockedApi(audit, ["/sidak/dashboard?", "/sidak/heatmap?"]);
  const trend = page.getByRole("region", { name: "Tren temuan", exact: true });
  await expect
    .poll(() =>
      trend
        .locator('[data-chart-label="actual"]')
        .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim())),
    )
    .toEqual(["30", "5", "25"]);
  expectHermetic(audit);
});
