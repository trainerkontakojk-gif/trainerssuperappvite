/**
 * E2E halaman Forecast SIDAK (`/sidak/forecast`) setelah disusun ulang.
 *
 * Hermetic: semua `/api` dijawab `helpers/hermeticShell` (fail-closed) dengan
 * fixture `helpers/sidakForecastFixture`; target dibuktikan dev-server lokal.
 * Kontrak: `docs/archive/plans/sidak-forecast-redesign.md`.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
  type ShellAudit,
} from "./helpers/hermeticShell";
import {
  AGENT_FORECAST_PATH,
  SERVICE_FORECAST,
  SERVICE_FORECAST_PATH,
  SERVICE_FORECAST_REFRESH_PATH,
  agentForecast,
  dashboardData,
  forecastMocks,
} from "./helpers/sidakForecastFixture";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import { findTextBelowFloor } from "./helpers/typographyFloor";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

type PostBody = Record<string, any>;

async function open(
  page: Page,
  mocks: readonly ApiMock[] = forecastMocks(),
  expectLanes = true,
): Promise<{
  audit: ShellAudit;
  service: PostBody[];
  agents: PostBody[];
  refreshAll: PostBody[];
}> {
  const service: PostBody[] = [];
  const agents: PostBody[] = [];
  const refreshAll: PostBody[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    const { pathname } = new URL(request.url());
    if (pathname === SERVICE_FORECAST_PATH) service.push(request.postDataJSON());
    if (pathname === AGENT_FORECAST_PATH) agents.push(request.postDataJSON());
    if (pathname === SERVICE_FORECAST_REFRESH_PATH)
      refreshAll.push(request.postDataJSON());
  });
  const audit = await openHermeticShell(page, {
    path: "/sidak/forecast",
    apiMocks: mocks,
  });
  await expect(
    page.getByRole("heading", { level: 1, name: "Forecast" }),
  ).toBeVisible({ timeout: 20000 });
  if (expectLanes) {
    // Penanda netral (tablist agen sudah dimuat), bukan kontrak baru, supaya
    // tiap test gagal pada asersinya sendiri.
    await expect(
      prioritySection(page).getByRole("tablist", { name: "Status agen" }),
    ).toBeVisible({ timeout: 15000 });
  }
  return { audit, service, agents, refreshAll };
}

const trendSection = (page: Page) =>
  page.getByRole("region", { name: "Tren layanan", exact: true });
async function pickSeries(page: Page, name: string) {
  await trendSection(page).getByRole("combobox", { name: "Tampilkan" }).click();
  await page.getByRole("option", { name, exact: true }).click();
}
const prioritySection = (page: Page) =>
  page.getByRole("region", { name: "Prioritas agen", exact: true });
const agentTabs = (page: Page) =>
  prioritySection(page).getByRole("tablist", { name: "Status agen" });
// Nama aksesibel tab: "<label> <jumlah>", mis. "Memburuk 1".
const agentTab = (page: Page, name: string) =>
  agentTabs(page).getByRole("tab", { name: new RegExp(`^${name} \\d+$`) });
const agentPanel = (page: Page) => prioritySection(page).getByRole("tabpanel");

const panelRegion = (page: Page) =>
  page.getByRole("region", { name: "Parameter yang bergerak", exact: true });
const panelRows = (page: Page) => panelRegion(page).getByTestId("forecast-param-row");

type MovingParam = { label: string; change: number; level: number };
// 5 naik, 4 turun, 3 hampir tetap; |perubahan| berbeda supaya urutan bisa dibuktikan.
const MOVING_PARAMS: MovingParam[] = [
  { label: "Empati", change: 3.2, level: 9 },
  { label: "Pilihan Kata", change: 7.4, level: 20 },
  { label: "Verifikasi", change: 0.8, level: 4 },
  { label: "Salam", change: 5, level: 11 },
  { label: "Ketepatan", change: 1.5, level: 6 },
  { label: "Nada Suara", change: -1.1, level: 3 },
  { label: "Etika Bertelepon", change: -12.2, level: 8 },
  { label: "Solusi", change: -2.5, level: 5 },
  { label: "Closing", change: -6.1, level: 7 },
  { label: "Durasi", change: 0, level: 5 },
  { label: "Greeting", change: 0.2, level: 4 },
  { label: "Critical", change: -0.1, level: 2 },
];

function movingParamMocks(params: MovingParam[] = MOVING_PARAMS): ApiMock[] {
  const base = SERVICE_FORECAST.snapshot.series.total;
  const parameters = Object.fromEntries(
    params.map(({ label, change, level }) => [
      label,
      {
        ...base,
        scope: { type: "parameter", parameterId: label, label },
        forecast: base.forecast.map((point) => ({
          ...point,
          value: level,
          expectedError: null,
        })),
        summary: {
          ...base.summary,
          direction: change > 0.5 ? "up" : change < -0.5 ? "down" : "stable",
          projectedChange: change,
        },
      },
    ]),
  );
  const dashboard = dashboardData({
    paramTrend: {
      labels: ["Jan 26", "Feb 26", "Mar 26"],
      datasets: [
        { label: "Total Temuan", data: [12, 10, 8], isTotal: true },
        ...params.map(({ label }) => ({ label, data: [4, 4, 3] })),
      ],
    },
  });
  return forecastMocks({
    dashboard,
    service: {
      ...SERVICE_FORECAST,
      snapshot: {
        ...SERVICE_FORECAST.snapshot,
        series: { ...SERVICE_FORECAST.snapshot.series, parameters },
      },
    },
  });
}
const TABS = ["Memburuk", "Membaik", "Stabil/stagnan", "Pantauan"] as const;

async function top(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("elemen tidak punya bounding box");
  return box.y;
}

test.describe("Forecast SIDAK (hermetic)", () => {
  const serviceWithErrors = (errors: (number | null)[]) => {
    const total = SERVICE_FORECAST.snapshot.series.total;
    return {
      ...SERVICE_FORECAST,
      snapshot: {
        ...SERVICE_FORECAST.snapshot,
        series: {
          ...SERVICE_FORECAST.snapshot.series,
          total: {
            ...total,
            forecast: total.forecast.map((point, index) => ({
              ...point,
              expectedError: errors[index],
            })),
          },
        },
      },
    };
  };

  test("a urutan: judul, filter, Tren layanan, lalu Prioritas agen; tanpa blok lama dan header sticky", async ({
    page,
  }) => {
    const { audit } = await open(page);

    await expect(
      page.getByRole("heading", { level: 2, name: "Tren layanan", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Prioritas agen", exact: true }),
    ).toBeVisible();

    const ys = [
      await top(page.getByRole("heading", { level: 1, name: "Forecast" })),
      await top(page.getByRole("combobox", { name: "Periode proyeksi" })),
      await top(page.getByRole("heading", { level: 2, name: "Tren layanan", exact: true })),
      await top(page.getByRole("heading", { level: 2, name: "Prioritas agen", exact: true })),
    ];
    expect(ys).toEqual([...ys].sort((a, b) => a - b));

    for (const gone of ["Proyeksi temuan", "Kecukupan data", "Filter forecast"]) {
      await expect(page.getByRole("heading", { name: gone })).toHaveCount(0);
    }

    const stickyAncestors = await page
      .getByRole("heading", { level: 1, name: "Forecast" })
      .evaluate((h1) => {
        const found: string[] = [];
        for (let el: Element | null = h1; el; el = el.parentElement) {
          const style = getComputedStyle(el);
          if (style.position === "sticky" || style.position === "fixed") {
            found.push(el.tagName);
          }
          if (style.backdropFilter && style.backdropFilter !== "none") {
            found.push(`${el.tagName}:backdrop`);
          }
        }
        return found;
      });
    // Layout aplikasi boleh punya sidebar fixed; header halaman tidak boleh.
    expect(stickyAncestors.filter((tag) => tag.includes("backdrop"))).toEqual([]);
    const headerSticky = await page
      .getByRole("heading", { level: 1, name: "Forecast" })
      .evaluate((h1) => {
        const header = h1.closest("header");
        return header ? getComputedStyle(header).position : "none";
      });
    expect(headerSticky).not.toBe("sticky");
    expectHermetic(audit);
  });

  test("b kesimpulan proyeksi di atas grafik; metode dan penjelasan AI langsung tampil tanpa details", async ({
    page,
  }) => {
    await open(page);
    const section = trendSection(page);

    await expect(section).toBeVisible();
    await expect(section.getByTestId("forecast-verdict")).toHaveText(
      "Temuan Call diperkirakan turun ke sekitar 5 per bulan hingga Jun 26.",
    );
    await expect(section.getByText("Data terbaru siap dipakai.")).toHaveCount(0);
    await expect(section.getByTestId("forecast-summary")).toHaveCount(0);
    await expect(section).not.toContainText("exponential-smoothing");
    await expect(section.locator("details")).toHaveCount(0);
    await expect(section).not.toContainText("Cara membaca perkiraan");
    await expect(
      section.getByText(/^Pemulusan eksponensial · 3 bulan data/),
    ).toBeVisible();
    await expect(section.getByTestId("forecast-insight-panel")).toBeVisible();
  });

  test("b6 di bawah grafik tertulis metode sekarang dan metode sebelumnya, di atas penjelasan proyeksi", async ({
    page,
  }) => {
    await open(page);
    const note = trendSection(page).getByTestId("forecast-method-note");
    await expect(note).toBeVisible();
    // Hanya nama metode sekarang dan sebelumnya, tanpa penjelasan panjang.
    await expect(note).toHaveText(
      "Metode: SES (Simple Exponential Smoothing) atau pemulusan eksponensial sederhana. Sebelum 8 Desember 2026: regresi linear sederhana.",
    );
    // Catatan ada di bawah grafik, di atas penjelasan proyeksi.
    const chart = await trendSection(page).locator(".recharts-wrapper").boundingBox();
    const noteBox = await note.boundingBox();
    const insight = await trendSection(page).getByTestId("forecast-insight-panel").boundingBox();
    expect(noteBox!.y).toBeGreaterThan(chart!.y + chart!.height);
    expect(noteBox!.y).toBeLessThan(insight!.y);
  });

  test("b2 kesimpulan memakai kisaran proyeksi ± expectedError titik terakhir, bawah tidak negatif", async ({
    page,
  }) => {
    await open(page, forecastMocks({ service: serviceWithErrors([1, 2, 7]) }));
    // Titik terakhir 5 ± 7: batas bawah dipangkas ke 0.
    await expect(trendSection(page).getByTestId("forecast-verdict")).toHaveText(
      "Temuan Call diperkirakan turun ke sekitar 0–12 per bulan hingga Jun 26.",
    );
  });

  test("b4 data stale tanpa kalimat status di bawah kesimpulan; label perkiraan memuat bulan akhir", async ({
    page,
  }) => {
    await open(page, forecastMocks({ service: { ...SERVICE_FORECAST, status: "stale" } }));
    const section = trendSection(page);
    await expect(section.getByTestId("forecast-verdict")).toBeVisible();
    await expect(section).not.toContainText("Data berubah sejak penjelasan AI terakhir");
    await expect(section.getByTestId("forecast-key-figures")).toContainText("Perkiraan (Jun 26)");
  });

  test("b5 tanpa snapshot (pindah layanan/tim): proyeksi tetap tampil, hanya penjelasan AI menunggu Perbarui", async ({
    page,
  }) => {
    await open(
      page,
      forecastMocks({
        service: {
          status: "missing",
          snapshot: null,
          series: SERVICE_FORECAST.snapshot.series,
        },
      }),
    );
    const section = trendSection(page);
    await expect(section.getByTestId("forecast-verdict")).toHaveText(
      "Temuan Call diperkirakan turun ke sekitar 5 per bulan hingga Jun 26.",
    );
    await expect(section).not.toContainText("Penjelasan AI belum dibuat untuk filter ini");
    await expect(section.getByTestId("forecast-month-value")).toHaveText("5");
    await expect(panelRows(page).first()).toBeVisible();
    await expect(
      section.getByText("Penjelasan AI belum tersedia untuk data ini. Tekan Perbarui."),
    ).toBeVisible();
  });

  test("b3 strip angka kunci: bulan selesai terakhir dan perkiraan per bulan; tanpa periode berjalan bila tidak ada", async ({
    page,
  }) => {
    await open(page);
    const strip = trendSection(page).getByTestId("forecast-key-figures");
    await expect(strip).toBeVisible();
    expect(await strip.evaluate((el) => el.tagName)).toBe("DL");
    await expect(strip).toContainText("Mar 26");
    await expect(strip).toContainText("Perkiraan (Jun 26)");
    await expect(strip).not.toContainText("Perkiraan per bulan");
    await expect(strip.getByTestId("forecast-last-value")).toHaveText("8");
    await expect(strip.getByTestId("forecast-month-value")).toHaveText("5");
    await expect(strip.getByTestId("forecast-running-value")).toHaveCount(0);
  });

  test("c jumlah status hanya di tab; ada satu baris ringkas agen siap", async ({
    page,
  }) => {
    await open(page);

    await expect(
      prioritySection(page).getByText("7 agen siap diproyeksikan · proyeksi 3 bulan ke depan"),
    ).toBeVisible();
    const counts = { Memburuk: 1, Membaik: 2, "Stabil/stagnan": 3, Pantauan: 1 };
    for (const name of TABS) {
      await expect(agentTab(page, name)).toHaveAccessibleName(`${name} ${counts[name]}`);
    }
    // Tidak ada metrik ringkasan ganda: jumlah hanya di tab, tanpa teks "N agen".
    await expect(page.getByText(/^\d+ agen$/)).toHaveCount(0);
    await expect(page.getByText(/agen siap diproyeksikan/i)).toHaveCount(1);
  });

  test("d istilah: Pantauan (bukan Watchlist), agen (bukan agent), satu ejaan Stabil/stagnan", async ({
    page,
  }) => {
    await open(page);

    const content = page.locator("main");
    await expect(content).not.toContainText(/watchlist/i);
    await expect(content).not.toContainText(/\bagents?\b/i);
    await expect(content).not.toContainText("Stabil/Stagnan");
    await expect(agentTab(page, "Pantauan")).toBeVisible();
    await expect(agentTab(page, "Stabil/stagnan")).toBeVisible();

    const labels = await content.evaluate((root) =>
      Array.from(root.querySelectorAll("[aria-label]")).map(
        (el) => el.getAttribute("aria-label") ?? "",
      ),
    );
    expect(labels.filter((label) => /\bagents?\b|watchlist/i.test(label))).toEqual([]);
    await agentTab(page, "Membaik").click();
    await expect(agentPanel(page)).toHaveAccessibleName(/^Membaik \d+$/);
    // Urutan judul: Prioritas agen (h2) lalu nama agen (h3).
    await expect(
      agentPanel(page).getByRole("heading", { level: 3, name: "Rina Nama 1", exact: true }),
    ).toBeVisible();
    await expect(agentPanel(page).getByRole("heading", { level: 4 })).toHaveCount(0);
  });

  test("e pemilih seri: satu pemilih Tampilkan berisi Total temuan dan semua parameter; chip, batas 2 seri, toggle prediksi hilang", async ({
    page,
  }) => {
    await open(page);
    const section = trendSection(page);
    const picker = section.getByRole("combobox", { name: "Tampilkan" });

    await expect(picker).toContainText("Total temuan");
    await picker.click();
    await expect(page.getByRole("option")).toHaveText([
      "Total temuan",
      "Greeting",
      "Critical",
      "Empati",
    ]);
    await page.keyboard.press("Escape");

    for (const gone of ["Total temuan", "Greeting", "Sembunyikan prediksi", "Tampilkan prediksi"]) {
      await expect(section.getByRole("button", { name: gone })).toHaveCount(0);
    }
    await expect(section.getByText(/Maksimal 2 data/)).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Kembali ke total" })).toHaveCount(0);
    // Prediksi selalu tampil bila snapshot ada.
    await expect(section.locator("[data-chart-label=forecast]").first()).toBeVisible();
  });

  test("e2 memilih parameter menampilkan hanya seri itu dengan proyeksi dan band; Kembali ke total memulihkan total", async ({
    page,
  }) => {
    await open(page);
    const section = trendSection(page);
    const actual = () =>
      section
        .locator('[data-chart-label="actual"]')
        .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
    const forecast = () =>
      section
        .locator('[data-chart-label="forecast"]')
        .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));

    await pickSeries(page, "Greeting");
    await expect(section.getByRole("combobox", { name: "Tampilkan" })).toContainText("Greeting");
    // Greeting [4,4,3]: terakhir 3, tertinggi 4; total (12, 8) tidak tampil.
    await expect.poll(actual).toEqual(["4", "3"]);
    await expect.poll(forecast).toEqual(["7", "6", "5"]);
    await expect(section.locator(".forecast-range-band")).toHaveCount(1);
    await expect(section.getByTestId("chart-legend")).toContainText("Kisaran perkiraan");

    const back = section.getByRole("button", { name: "Kembali ke total" });
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await back.click();
    await expect(back).toHaveCount(0);
    await expect(section.getByRole("combobox", { name: "Tampilkan" })).toContainText("Total temuan");
    await expect.poll(actual).toEqual(["12", "8"]);
  });

  test("e3 parameter terpilih kembali ke total saat filter berubah", async ({ page }) => {
    await open(page);
    const section = trendSection(page);
    await pickSeries(page, "Empati");
    await expect(section.getByRole("button", { name: "Kembali ke total" })).toBeVisible();
    await page.getByRole("combobox", { name: "Layanan" }).click();
    await page.getByRole("option", { name: "Chat", exact: true }).click();
    await expect(section.getByRole("combobox", { name: "Tampilkan" })).toContainText("Total temuan");
    await expect(section.getByRole("button", { name: "Kembali ke total" })).toHaveCount(0);
  });

  test("e4 metode, jumlah bulan data, dan penjelasan proyeksi langsung tampil tanpa tombol buka", async ({
    page,
  }) => {
    await open(page);
    const section = trendSection(page);
    await expect(section.locator("details, summary")).toHaveCount(0);
    await expect(section).toContainText(
      "Pemulusan eksponensial · 3 bulan data · proyeksi 3 bulan · periode terakhir Mar 26",
    );
    await expect(section.getByTestId("forecast-insight-panel")).toBeVisible();
    await expect(section.getByText("Penjelasan proyeksi")).toBeVisible();
  });

  test("f tab agen polos: tanpa titik warna status, label dan jumlah saja", async ({ page }) => {
    await open(page);
    await expect(agentTabs(page).getByRole("tab")).toHaveCount(4);
    await expect(agentTabs(page).locator(".rounded-full")).toHaveCount(0);
    await expect(agentTabs(page).getByTestId("forecast-tab-dot")).toHaveCount(0);
  });

  test("pa panel Parameter yang bergerak: ringkas bawaan, subline, urutan, format bertanda, kalimat hampir tetap", async ({
    page,
  }) => {
    await open(page, movingParamMocks());
    const panel = panelRegion(page);
    await expect(
      page.getByRole("heading", { level: 2, name: "Parameter yang bergerak", exact: true }),
    ).toBeVisible();
    // Di antara Tren layanan dan Prioritas agen.
    const ys = [
      await top(page.getByRole("heading", { level: 2, name: "Tren layanan", exact: true })),
      await top(page.getByRole("heading", { level: 2, name: "Parameter yang bergerak", exact: true })),
      await top(page.getByRole("heading", { level: 2, name: "Prioritas agen", exact: true })),
    ];
    expect(ys).toEqual([...ys].sort((a, b) => a - b));

    await expect(panel).toContainText("12 parameter · 5 naik · 4 turun · 3 hampir tetap");
    await expect(panel).toContainText(
      "Dibanding rata-rata bulan sebelumnya · klik parameter untuk melihat trennya",
    );
    await expect(panel.getByRole("heading", { level: 3, name: /^Naik, perlu perhatian/ })).toBeVisible();
    await expect(panel.getByRole("heading", { level: 3, name: /^Turun/ })).toBeVisible();
    await expect(panel.getByRole("heading", { level: 3, name: /^Hampir tetap/ })).toHaveCount(0);

    // 3 baris per kelompok, urut |perubahan| menurun.
    await expect(panelRows(page)).toHaveCount(6);
    await expect(panelRows(page).locator("[data-part='name']")).toHaveText([
      "Pilihan Kata",
      "Salam",
      "Empati",
      "Etika Bertelepon",
      "Closing",
      "Solusi",
    ]);
    await expect(panelRows(page).locator("[data-part='change']")).toHaveText([
      "+7,4",
      "+5",
      "+3,2",
      "−12,2",
      "−6,1",
      "−2,5",
    ]);
    // baseline = proyeksi − perubahan.
    await expect(panelRows(page).first().locator("[data-part='note']")).toHaveText(
      "rata-rata 12,6 → 20",
    );
    await expect(panel).toContainText("+2 lainnya: Ketepatan, Verifikasi");
    await expect(panel).toContainText("+1 lainnya: Nada Suara");
    await expect(panel).toContainText(
      "3 parameter hampir tidak berubah: Greeting, Critical, Durasi.",
    );

    const toggle = panel.getByRole("button", { name: "Lihat semua 12 parameter" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    const collapse = panel.getByRole("button", { name: "Ringkas daftar" });
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await expect(panelRows(page)).toHaveCount(12);
    await expect(panel.getByRole("heading", { level: 3, name: /^Hampir tetap/ })).toBeVisible();
    await expect(panel).not.toContainText("lainnya:");
    await expect(panel).not.toContainText("hampir tidak berubah:");
    await expect(panelRows(page).locator("[data-part='name']")).toHaveText([
      "Pilihan Kata",
      "Salam",
      "Empati",
      "Ketepatan",
      "Verifikasi",
      "Etika Bertelepon",
      "Closing",
      "Solusi",
      "Nada Suara",
      "Greeting",
      "Critical",
      "Durasi",
    ]);
    await collapse.click();
    await expect(panelRows(page)).toHaveCount(6);
  });

  test("pb klik baris memilih parameter di grafik, bertanda Di grafik, dan menggulir ke Tren layanan", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 700 });
    await open(page, movingParamMocks());
    const panel = panelRegion(page);
    const row = panel.getByRole("button", { name: /^Pilihan Kata/ });
    await expect(row).toHaveAttribute("aria-pressed", "false");
    await expect(panel.getByText("Di grafik")).toHaveCount(0);

    await panel.getByRole("heading", { level: 2 }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("heading", { level: 2, name: "Tren layanan", exact: true })).not.toBeInViewport();
    await row.click();

    await expect(row).toHaveAttribute("aria-pressed", "true");
    await expect(row).toContainText("Di grafik");
    await expect(panel.getByText("Di grafik")).toHaveCount(1);
    await expect(trendSection(page).getByRole("combobox", { name: "Tampilkan" })).toContainText(
      "Pilihan Kata",
    );
    await expect(
      page.getByRole("heading", { level: 2, name: "Tren layanan", exact: true }),
    ).toBeInViewport();
    await expect
      .poll(() =>
        trendSection(page)
          .locator('[data-chart-label="forecast"]')
          .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim())),
      )
      .toEqual(["20", "20", "20"]);
  });

  test("pc kelompok kosong dihilangkan; tanpa parameter panel tersembunyi; tanpa tombol bila tidak ada yang tersembunyi", async ({
    page,
  }) => {
    // Hanya 2 naik: tanpa Turun, tanpa kalimat hampir tetap, tanpa tombol.
    await open(
      page,
      movingParamMocks([
        { label: "Empati", change: 3.2, level: 9 },
        { label: "Salam", change: 5, level: 11 },
      ]),
    );
    const panel = panelRegion(page);
    await expect(panel).toContainText("2 parameter · 2 naik · 0 turun · 0 hampir tetap");
    await expect(panel.getByRole("heading", { level: 3, name: /^Turun/ })).toHaveCount(0);
    await expect(panel).not.toContainText("hampir tidak berubah");
    await expect(panel.getByRole("button", { name: /Lihat semua|Ringkas daftar/ })).toHaveCount(0);
    await expect(panelRows(page)).toHaveCount(2);
  });

  test("pf panel memakai lebar penuh di desktop: kolom mengikuti jumlah kelompok yang tampil", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const rightEdge = async (locator: Locator) => {
      const box = await locator.boundingBox();
      if (!box) throw new Error("elemen tidak punya bounding box");
      return box.x + box.width;
    };

    // Hanya kelompok Naik: barisnya dua kolom dan menjangkau sisi kanan panel.
    await open(
      page,
      movingParamMocks([
        { label: "P1", change: 9, level: 20 },
        { label: "P2", change: 8, level: 20 },
        { label: "P3", change: 7, level: 20 },
        { label: "P4", change: 6, level: 20 },
        { label: "P5", change: 5, level: 20 },
        { label: "P6", change: 4, level: 20 },
        { label: "P7", change: 3, level: 20 },
        { label: "P8", change: 2, level: 20 },
        { label: "Tetap", change: 0, level: 5 },
      ]),
    );
    const panel = panelRegion(page);
    await expect(panelRows(page)).toHaveCount(6);
    await expect(panel).toContainText("+2 lainnya: P7, P8");
    expect(await top(panelRows(page).nth(1))).toBe(await top(panelRows(page).nth(0)));
    expect(await rightEdge(panelRows(page).nth(1))).toBeGreaterThan(
      (await rightEdge(panel)) - 4,
    );

    // Naik dan Turun: dua kolom kelompok, Turun menjangkau sisi kanan panel.
    await open(page, movingParamMocks());
    await expect(panelRows(page)).toHaveCount(6);
    expect(await rightEdge(panelRows(page).nth(3))).toBeGreaterThan(
      (await rightEdge(panelRegion(page))) - 4,
    );
  });

  test("pd tanpa parameter di snapshot panel tidak tampil", async ({ page }) => {
    await open(
      page,
      forecastMocks({
        service: {
          ...SERVICE_FORECAST,
          snapshot: {
            ...SERVICE_FORECAST.snapshot,
            series: { ...SERVICE_FORECAST.snapshot.series, parameters: {} },
          },
        },
      }),
    );
    await expect(panelRegion(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 2, name: "Parameter yang bergerak" }),
    ).toHaveCount(0);
  });

  test("pe panel: tanpa overflow di 320/390 dan baris, tombol >= 44px, teks >= 12px", async ({
    page,
  }) => {
    await open(page, movingParamMocks());
    const panel = panelRegion(page);
    await panel.getByRole("button", { name: "Lihat semua 12 parameter" }).click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow di ${width}px`).toBeLessThanOrEqual(0);
      const buttons = panel.getByRole("button");
      const count = await buttons.count();
      expect(count).toBe(13);
      for (let i = 0; i < count; i += 1) {
        const box = await buttons.nth(i).boundingBox();
        expect(box, `tombol ${i} @${width}`).not.toBeNull();
        expect(box!.height, `tinggi tombol ${i} @${width}`).toBeGreaterThanOrEqual(43.5);
      }
    }
    expect(await findTextBelowFloor(panel)).toEqual([]);
  });

  test("g1 tanpa overflow horizontal di 320/390/768/1440", async ({ page }) => {
    await open(page);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(
        page.getByRole("heading", { level: 1, name: "Forecast" }),
      ).toBeVisible();
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow di ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test("g2 pemilih seri, bulan, dan aksi >= 44px, teks halaman >= 12px", async ({
    page,
  }) => {
    await open(page);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const controls: Locator[] = [
        page.getByRole("button", { name: "Perbarui" }),
        // Di HP filter (termasuk Periode proyeksi) ada di lembar filter;
        // yang tampil di halaman adalah tombol cakupannya.
        width < 1024
          ? page.getByRole("button", { name: /^Ubah filter:/ })
          : page.getByRole("combobox", { name: "Periode proyeksi" }),
        trendSection(page).getByRole("combobox", { name: "Tampilkan" }),
        panelRows(page).first(),
      ];
      for (const control of controls) {
        const box = await control.boundingBox();
        const name = (await control.textContent())?.trim();
        expect(box, `${name} @${width}`).not.toBeNull();
        expect(box!.height, `tinggi kontrol "${name}" @${width}`).toBeGreaterThanOrEqual(43.5);
      }
    }
    const small = await findTextBelowFloor(page.locator("main"));
    expect(small).toEqual([]);
  });

  test("g3 tab agen: satu baris berdampingan di 1440, di dalam layar di 390", async ({
    page,
  }) => {
    await open(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    const wide = await Promise.all(TABS.map((name) => agentTab(page, name).boundingBox()));
    wide.forEach((box) => expect(box).not.toBeNull());
    expect(new Set(wide.map((box) => Math.round(box!.y))).size).toBe(1);
    expect(new Set(wide.map((box) => Math.round(box!.x))).size).toBe(4);

    await page.setViewportSize({ width: 390, height: 900 });
    // Ubah ukuran memicu render ulang (filter HP pindah ke lembar); tunggu
    // sampai kotak daftar tab terbaca lagi, bukan mengukur elemen lama.
    await expect.poll(() => agentTabs(page).boundingBox()).not.toBeNull();
    const list = await agentTabs(page).boundingBox();
    expect(list!.x).toBeGreaterThanOrEqual(0);
    expect(list!.x + list!.width).toBeLessThanOrEqual(390);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("tab agen: empat tab berurutan dengan jumlah, Memburuk terpilih bawaan", async ({
    page,
  }) => {
    await open(page);

    const tabs = agentTabs(page).getByRole("tab");
    await expect(tabs).toHaveText([
      /^Memburuk\s*1$/,
      /^Membaik\s*2$/,
      /^Stabil\/stagnan\s*3$/,
      /^Pantauan\s*1$/,
    ]);
    await expect(agentTab(page, "Memburuk")).toHaveAttribute("aria-selected", "true");
    const panel = agentPanel(page);
    await expect(panel.getByRole("heading", { name: "Budi Nama 1", exact: true })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Rina Nama 1", exact: true })).toHaveCount(0);
    await expect(panel.getByText("Skor turun atau temuan naik.")).toBeVisible();
  });

  test("tab agen: klik dan panah kanan berpindah tab dan mengganti daftar", async ({
    page,
  }) => {
    await open(page);

    await agentTab(page, "Membaik").click();
    await expect(agentTab(page, "Membaik")).toHaveAttribute("aria-selected", "true");
    await expect(agentPanel(page).getByRole("heading", { name: "Rina Nama 1", exact: true })).toBeVisible();
    await expect(agentPanel(page).getByRole("heading", { name: "Rina Nama 2", exact: true })).toBeVisible();
    await expect(agentPanel(page).getByRole("heading", { name: "Budi Nama 1", exact: true })).toHaveCount(0);

    await agentTab(page, "Memburuk").focus();
    await page.keyboard.press("ArrowRight");
    await expect(agentTab(page, "Membaik")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await expect(agentTab(page, "Stabil/stagnan")).toHaveAttribute("aria-selected", "true");
    await expect(agentPanel(page).getByRole("heading", { name: "Sari Nama 1", exact: true })).toBeVisible();
  });

  test("tab agen: pemicu >= 44px dan tanpa overflow halaman di 320/390", async ({
    page,
  }) => {
    await open(page);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const name of TABS) {
        // Ubah ukuran memicu render ulang; boundingBox() pada elemen yang baru
        // diganti bernilai null, jadi tunggu sampai kotaknya terbaca.
        await expect
          .poll(() => agentTab(page, name).boundingBox(), {
            message: `tab ${name} @${width}`,
          })
          .not.toBeNull();
        const box = await agentTab(page, name).boundingBox();
        expect(box, `tab ${name} @${width}`).not.toBeNull();
        expect(box!.height, `tinggi tab ${name} @${width}`).toBeGreaterThanOrEqual(43.5);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `overflow di ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test("h warna status terbaca (kontras >= 4.5) di mode terang dan gelap", async ({
    page,
  }) => {
    await open(page);
    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      const low = await findLowContrastText(prioritySection(page), {
        selector: "h3, h4, span, p",
        leafOnly: true,
      });
      expect(low, `kontras ${theme}`).toEqual([]);
      await expect(agentTab(page, "Pantauan")).toBeVisible();
      await agentTab(page, "Membaik").click();
      // Label tab netral; tab aktif ditandai warna label dan garis bawah.
      await expect(agentTab(page, "Membaik")).toHaveAttribute("aria-selected", "true");
      // Warna tab bertransisi saat dipilih; poll sampai nilai akhirnya.
      const labelColors = () =>
        agentTabs(page)
          .getByRole("tab")
          .evaluateAll((tabs) =>
            tabs.map((tab) => ({
              selected: tab.getAttribute("aria-selected") === "true",
              color: getComputedStyle(tab.querySelector("span:not([data-testid])")!).color,
            })),
          );
      await expect
        .poll(
          async () =>
            new Set((await labelColors()).filter((label) => !label.selected).map((label) => label.color)).size,
          { message: `label tab tidak aktif satu warna netral (${theme})` },
        )
        .toBe(1);
      await expect
        .poll(
          async () => {
            const all = await labelColors();
            const idle = all.find((label) => !label.selected)!.color;
            return all.filter((label) => label.selected).map((label) => label.color !== idle);
          },
          { message: `label tab aktif beda dari tidak aktif (${theme})` },
        )
        .toEqual([true]);
      const row = page.getByRole("article").filter({ hasText: "Rina Nama 1" });
      await expect(row.getByText("Skor", { exact: false }).first()).toBeVisible();
    }
  });

  test("i state: data historis kurang dari 2 periode memakai teks baru", async ({
    page,
  }) => {
    await open(
      page,
      forecastMocks({
        dashboard: dashboardData({
          paramTrend: {
            labels: ["Jan 26"],
            datasets: [{ label: "Total Temuan", data: [3], isTotal: true }],
          },
        }),
      }),
    );
    await expect(
      trendSection(page).getByText("Data historis minimal 2 periode diperlukan."),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/service forecast/i);
  });

  test("j state: dashboard gagal memuat menampilkan Coba lagi yang memuat ulang", async ({
    page,
  }) => {
    let calls = 0;
    await open(
      page,
      forecastMocks({
        dashboardStatus: 500,
        dashboardBody: { success: false, error: { message: "boom" } },
      }),
      false,
    );
    page.on("request", (r) => {
      if (r.url().includes("/sidak/dashboard?")) calls += 1;
    });
    await expect(
      trendSection(page).getByText("Data dashboard gagal dimuat"),
    ).toBeVisible();
    await trendSection(page).getByRole("button", { name: "Coba lagi" }).click();
    await expect.poll(() => calls).toBeGreaterThan(0);
  });

  test("k state: semua agen Pantauan dan tab kosong memakai istilah baru", async ({
    page,
  }) => {
    await open(
      page,
      forecastMocks({
        agents: agentForecast({ improving: 0, declining: 0, stable: 0, watchlist: 2 }),
      }),
      false,
    );
    await expect(
      prioritySection(page).getByText(
        "Belum cukup periode audit untuk memproyeksikan agen.",
      ),
    ).toBeVisible();
    await expect(prioritySection(page)).toContainText("Pantauan");
    await expect(page.locator("main")).not.toContainText(/watchlist/i);
  });

  test("l state: tab kosong menampilkan pesan agen dan jumlah 0", async ({ page }) => {
    await open(
      page,
      forecastMocks({ agents: agentForecast({ declining: 0 }) }),
    );
    await expect(agentTab(page, "Memburuk")).toHaveAccessibleName("Memburuk 0");
    await expect(agentTab(page, "Memburuk")).toHaveAttribute("aria-selected", "true");
    await expect(
      agentPanel(page).getByText("Belum ada agen yang diproyeksikan memburuk."),
    ).toBeVisible();
  });

  test("m kontrak data: lookup cache, horizon, Perbarui mengisi semua layanan dan tim", async ({
    page,
  }) => {
    const { audit, service, agents, refreshAll } = await open(page);
    await waitForMockedApi(audit, [SERVICE_FORECAST_PATH, AGENT_FORECAST_PATH]);

    // Folder default (Tim Call) terpasang setelah dashboard pertama dimuat,
    // jadi request terakhir yang dipakai sebagai acuan.
    await expect
      .poll(() => service.at(-1)?.filters?.folderIds?.[0])
      .toBe("folder-call");
    expect(service.at(-1)).toMatchObject({
      horizonMonths: 3,
      cacheOnly: true,
      forceRefresh: false,
      filters: { serviceType: "call", folderIds: ["folder-call"] },
    });
    expect(agents.at(-1)).toMatchObject({ horizonMonths: 3, serviceType: "call" });

    const before = { service: service.length, agents: agents.length };
    await page.getByRole("button", { name: "Perbarui" }).click();
    await expect.poll(() => refreshAll.length).toBe(1);
    expect(refreshAll[0]).toEqual({
      filters: expect.objectContaining({
        serviceType: "call",
        folderIds: ["folder-call"],
      }),
      horizonMonths: 3,
    });
    await expect(
      page.getByText("Penjelasan AI siap untuk 4 kombinasi layanan dan tim."),
    ).toBeVisible();
    await expect.poll(() => agents.length).toBeGreaterThan(before.agents);
    // Lookup biasa tidak pernah memaksa pembuatan narasi.
    expect(service.every((body) => body.cacheOnly && !body.forceRefresh)).toBe(true);

    await page.getByRole("combobox", { name: "Periode proyeksi" }).click();
    await page.getByRole("option", { name: "6 bulan" }).click();
    await expect
      .poll(() => agents.some((body) => body.horizonMonths === 6))
      .toBe(true);
    await expect(
      prioritySection(page).getByText("7 agen siap diproyeksikan · proyeksi 6 bulan ke depan"),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("n layanan Call ke Chat mereset folder dan request; pemimpin chat terkunci", async ({
    page,
  }) => {
    const { service, agents } = await open(page);
    await page.getByRole("combobox", { name: "Layanan" }).click();
    await page.getByRole("option", { name: "Chat", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Tim" })).toContainText(
      "Tim Digital Chat",
    );
    await expect
      .poll(() =>
        service.some(
          (body) =>
            body.filters?.serviceType === "chat" &&
            body.filters?.folderIds?.[0] === "folder-chat",
        ),
      )
      .toBe(true);
    await expect
      .poll(() =>
        agents.some(
          (body) =>
            body.serviceType === "chat" && body.folderIds?.[0] === "folder-chat",
        ),
      )
      .toBe(true);
  });

  test("o pemimpin chat: layanan terkunci ke Chat", async ({ page }) => {
    const { service, agents } = await open(
      page,
      forecastMocks({ dashboard: dashboardData({ availableServices: ["chat"] }) }),
    );
    const select = page.getByRole("combobox", { name: "Layanan" });
    await expect(select).toBeDisabled();
    await expect(select).toContainText("Chat");
    await expect.poll(() => service.at(-1)?.filters?.serviceType).toBe("chat");
    await expect.poll(() => agents.at(-1)?.serviceType).toBe("chat");
  });

  // ---- Port kontrak dari test unit lama `src/__tests__/sidak-forecast.test.tsx`
  // (dihapus). Semuanya guard regresi untuk perilaku yang dipertahankan: lulus
  // sejak ditulis, bukan RED.

  test("p data forecast tetap tampil dan tidak ada request baru saat idle (rerender)", async ({
    page,
  }) => {
    const { service, agents } = await open(page);
    await expect.poll(() => service.length).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    const before = { service: service.length, agents: agents.length };

    await page.waitForTimeout(2000);
    await expect(page.getByText("Budi Nama 1", { exact: true })).toBeVisible();
    await expect(trendSection(page).getByTestId("forecast-insight-panel")).toBeVisible();
    expect({ service: service.length, agents: agents.length }).toEqual(before);
  });

  test("q opsi folder anak tetap tampil setelah dashboard dimuat ulang dengan folder terbatas", async ({
    page,
  }) => {
    // Start with a narrower range so "Semua bulan" always reloads the scope.
    await page.clock.setFixedTime(new Date("2026-10-05T05:00:00Z"));
    await open(page);
    const folder = page.getByRole("combobox", { name: "Tim", exact: true });
    const child = page.getByRole("option", { name: "↳ Tim Call - QA" });

    await folder.click();
    await expect(child).toBeVisible();
    await page.keyboard.press("Escape");

    let scopedLoads = 0;
    await page.route(/\/api\/v1\/sidak\/dashboard\?/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      scopedLoads += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: dashboardData({
            folders: [{ id: "folder-call", name: "Tim Call", parent_id: null }],
          }),
        }),
      });
    });
    await page.getByRole("button", { name: /^Rentang bulan/ }).click();
    await page.getByRole("button", { name: "Semua bulan", exact: true }).click();
    await expect.poll(() => scopedLoads).toBeGreaterThan(0);
    await expect(page.getByText("Budi Nama 1", { exact: true })).toBeVisible();

    await folder.click();
    await expect(child).toBeVisible();
  });

  test("r combobox Tim bisa dicari berdasarkan tim dan batch", async ({ page }) => {
    await open(page);
    const folder = page.getByRole("combobox", { name: "Tim", exact: true });
    await folder.click();
    await page.getByRole("combobox", { name: "Cari tim" }).fill("qa");

    const child = page.getByRole("option", { name: "↳ Tim Call - QA" });
    await expect(child).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Tim Call — Semua batch" }),
    ).toHaveCount(0);
    await child.click();
    await expect(folder).toContainText("↳ Tim Call - QA");
  });

  test("s alias layanan Chat dideduplikasi dengan nilai kanonik", async ({ page }) => {
    await open(
      page,
      forecastMocks({
        dashboard: dashboardData({
          availableServices: ["call", "Chat", "Digital Chat", "email"],
        }),
      }),
    );
    await page.getByRole("combobox", { name: "Layanan" }).click();
    await expect(page.getByRole("option")).toHaveText(["Call", "Chat", "Email"]);
  });

  test("t kontrol filter >= 44px dan rentang bulan satu kontrol berlabel", async ({
    page,
  }) => {
    await open(page);
    for (const control of [
      page.getByRole("button", { name: "Perbarui" }),
      page.getByRole("combobox", { name: "Periode proyeksi" }),
      page.getByRole("button", { name: /^Rentang bulan/ }),
    ]) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
    }

    await page.setViewportSize({ width: 390, height: 900 });
    const trigger = page.getByRole("button", { name: /^Ubah filter:/ });
    await expect(trigger).toContainText("proyeksi");
    expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await expect(
      sheet.getByTestId("sidak-filter-bar").getByText("Bulan", { exact: true }),
    ).toBeVisible();
    const horizon = sheet.getByRole("combobox", { name: "Periode proyeksi" });
    await expect(horizon).toBeVisible();
    expect((await horizon.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  });

  test("v2 baris agen di desktop: kolom sejajar dengan header dan grafik kecil tren temuan; di HP bertumpuk", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, forecastMocks({ agents: agentForecast({ declining: 3 }) }));
    const panel = agentPanel(page);

    const header = panel.getByTestId("agent-row-header");
    await expect(header).toBeVisible();
    await expect(header).toHaveText(/Agen.*Temuan.*vs rata-rata lama.*Skor.*Data.*Tren temuan$/);
    await expect(header).not.toContainText("vs biasanya");

    const rows = panel.getByRole("article");
    await expect(rows).toHaveCount(3);
    const findingsX: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const row = rows.nth(i);
      const box = (await row.boundingBox())!;
      expect(box.height, `tinggi baris ${i}`).toBeLessThan(72);
      findingsX.push((await row.getByTestId("agent-findings").boundingBox())!.x);
      // Satu seri: aktual per bulan lalu prediksi, dibacakan lewat label.
      await expect(
        row.getByRole("img", { name: "Tren temuan per bulan: 2, 4, 3; proyeksi 2" }),
      ).toBeVisible();
    }
    expect(new Set(findingsX).size, "kolom Temuan sejajar").toBe(1);
    // Terlihat "3 → 2"; pembaca layar mendengar "3 menjadi 2".
    await expect(rows.first().getByTestId("agent-findings")).toHaveText(
      /Temuan\s*3\s*→\s*menjadi\s*2/,
    );
    // Selisih dari rata-rata lama bersatuan temuan dan menjelaskan dirinya.
    const shift = rows.first().getByTestId("agent-findings-shift");
    await expect(shift).toContainText("+0,8 temuan");
    await expect(shift.locator("[title]")).toHaveAttribute(
      "title",
      "Rata-rata 3 bulan terakhir dibanding rata-rata bulan sebelumnya. Agen masuk tab Memburuk atau Membaik hanya bila selisih ini terlalu besar untuk kebetulan sampel.",
    );
    // Jumlah data disebut dalam bulan, bukan "titik".
    await expect(rows.first()).toContainText("3 bulan · s.d. Mar 26");
    await expect(rows.first()).not.toContainText("titik");
    // Sparkline mengisi ujung kanan, bukan sisa ruang kosong.
    const panelBox = (await panel.boundingBox())!;
    const spark = (await rows.first().getByRole("img", { name: /^Tren temuan/ }).boundingBox())!;
    expect(panelBox.x + panelBox.width - (spark.x + spark.width)).toBeLessThan(40);

    await page.setViewportSize({ width: 390, height: 900 });
    await expect(header).toBeHidden();
    await expect(rows.first().getByText("vs rata-rata lama", { exact: true })).toBeVisible();
  });

  test("u daftar agen penuh tanpa area gulir dalam, tanpa badge peringkat lokal", async ({
    page,
  }) => {
    await open(
      page,
      forecastMocks({ agents: agentForecast({ improving: 12 }) }),
    );
    await agentTab(page, "Membaik").click();
    await expect(page.locator("main [data-slot='scroll-area']")).toHaveCount(0);
    await expect(agentPanel(page).getByRole("article")).toHaveCount(12);

    const row = page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: "Rina Nama 1", exact: true }) });
    await expect(row.getByText("Membaik")).toHaveCount(0);
    await expect(row.getByText("#1")).toHaveCount(0);
  });

  test("w grafik menulis angka aktual kunci (terakhir, tertinggi, terendah) dan proyeksi, keterangan proyeksi hanya di legenda", async ({
    page,
  }) => {
    await open(page);
    const section = trendSection(page);
    const labels = (kind: string) =>
      section
        .locator(`[data-chart-label="${kind}"]`)
        .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));

    // Titik tengah (10) tanpa angka: hanya terakhir, tertinggi dan terendah.
    await expect.poll(() => labels("actual")).toEqual(["12", "8"]);
    await expect.poll(() => labels("forecast")).toEqual(["7", "6", "5"]);
    // Tanpa teks "Proyeksi" di dalam grafik: teks itu menumpuk dengan angka
    // titik proyeksi di pojok kanan atas. Area tetap diarsir.
    await expect(section.locator("svg text", { hasText: "Proyeksi" })).toHaveCount(0);
    await expect(section.locator(".recharts-reference-area")).toHaveCount(1);
    await expect(section.getByTestId("chart-legend")).toHaveText(
      /Aktual.*Proyeksi/,
    );
  });

  test("x bar filter: Periode proyeksi sejajar dengan filter cakupan di desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const bottom = async (name: string) => {
      const box = await page
        .getByRole("combobox", { name, exact: true })
        .boundingBox();
      if (!box) throw new Error(`${name} tidak terlihat`);
      return Math.round(box.y + box.height);
    };
    const layanan = await bottom("Layanan");
    expect(Math.abs((await bottom("Periode proyeksi")) - layanan)).toBeLessThanOrEqual(2);
    // Periode proyeksi berada di dalam bar filter yang sama, bukan di luarnya.
    const bar = page.getByTestId("sidak-filter-bar");
    await expect(
      bar.getByRole("combobox", { name: "Periode proyeksi", exact: true }),
    ).toBeVisible();
  });

  test("y Analisis Parameter: nama parameter dan angka perubahan terpisah, tanpa label status berulang", async ({
    page,
  }) => {
    const insight = [
      "### **Analisis Parameter**",
      "**Perbaikan Terbesar:**",
      "- Etika Bertelepon (-12,2): membaik",
      "**Risiko Terbesar:**",
      "- Pilihan Kata & Tata Bahasa (+7,4): berisiko",
      "- Kemampuan Menyimak (+3,2 temuan): berisiko karena sering terpotong",
    ].join("\n");
    await open(
      page,
      forecastMocks({
        service: {
          ...SERVICE_FORECAST,
          snapshot: {
            ...SERVICE_FORECAST.snapshot,
            insight: { text: insight, status: "generated" },
          },
        },
      }),
    );
    const rows = trendSection(page).getByTestId("insight-parameter-row");
    await expect(rows).toHaveCount(3);
    const read = (index: number) =>
      rows.nth(index).evaluate((row) => ({
        name: row.querySelector("[data-part='name']")?.textContent?.trim(),
        value: row.querySelector("[data-part='value']")?.textContent?.trim(),
        note: row.querySelector("[data-part='note']")?.textContent?.trim() ?? null,
      }));
    expect(await read(0)).toEqual({ name: "Etika Bertelepon", value: "−12,2", note: null });
    expect(await read(1)).toEqual({
      name: "Pilihan Kata & Tata Bahasa",
      value: "+7,4",
      note: null,
    });
    // Keterangan selain kata status tetap ditampilkan.
    expect(await read(2)).toEqual({
      name: "Kemampuan Menyimak",
      value: "+3,2",
      note: "berisiko karena sering terpotong",
    });
    // Angka rata kanan: tepi kanan semua nilai sama.
    const rights = await rows
      .locator("[data-part='value']")
      .evaluateAll((nodes) => nodes.map((n) => Math.round(n.getBoundingClientRect().right)));
    expect(new Set(rights.slice(1)).size).toBe(1);
  });

  test("y2 Analisis Parameter: Perbaikan dan Risiko sejajar, Stabil satu baris selebar penuh di bawahnya", async ({
    page,
  }) => {
    const insight = [
      "### **Analisis Parameter**",
      "**Perbaikan Terbesar:**",
      "- Etika Bertelepon (-12,2): membaik",
      "- Salam Pembuka (-3): membaik",
      "**Risiko Terbesar:**",
      "- Tidak ada parameter berisiko.",
      "**Stabil:**",
      "- Empati (0): stabil",
      "- Kemampuan Menyimak (0): stabil",
      "- Penutupan (0): stabil",
    ].join("\n");
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(
      page,
      forecastMocks({
        service: {
          ...SERVICE_FORECAST,
          snapshot: {
            ...SERVICE_FORECAST.snapshot,
            insight: { text: insight, status: "generated" },
          },
        },
      }),
    );
    const heading = trendSection(page).getByRole("heading", { name: "Analisis Parameter" });
    await heading.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("analisis-parameter-1440.png") });
    const groups = trendSection(page).getByTestId("insight-parameter-group");
    await expect(groups).toHaveCount(2);
    const improving = groups.filter({ hasText: "Perbaikan terbesar" });
    const risky = groups.filter({ hasText: "Risiko terbesar" });
    const stable = trendSection(page).getByTestId("insight-parameter-stable");

    // Dua kelompok utama berdampingan, judulnya sejajar.
    expect(await top(risky)).toBe(await top(improving));
    // Kelompok kosong berupa teks redup, bukan baris data bertitik.
    await expect(risky.getByTestId("insight-parameter-row")).toHaveCount(0);
    await expect(risky.getByTestId("insight-parameter-empty")).toHaveText(
      "Tidak ada parameter berisiko.",
    );

    // Stabil satu baris di bawah keduanya, selebar dua kolom, tanpa angka nol.
    const box = async (locator: Locator) => {
      const rect = await locator.boundingBox();
      if (!rect) throw new Error("elemen tidak punya bounding box");
      return rect;
    };
    const [left, right, row] = [await box(improving), await box(risky), await box(stable)];
    expect(row.y).toBeGreaterThanOrEqual(Math.max(left.y + left.height, right.y + right.height));
    expect(Math.abs(row.x - left.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(row.x + row.width - (right.x + right.width))).toBeLessThanOrEqual(2);
    await expect(stable).toHaveText(/^Stabil\s*Empati · Kemampuan Menyimak · Penutupan$/);

    // Di 390 kelompok bertumpuk tanpa overflow horizontal.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await top(risky)).toBeGreaterThan(await top(improving));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await stable.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("analisis-parameter-390.png") });
  });

  test("v permukaan datar: tanpa kartu atau ikon sparkles, penjelasan proyeksi tampil", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator("main [data-slot='card']")).toHaveCount(0);
    await expect(page.locator("main .lucide-sparkles")).toHaveCount(0);
    await expect(page.getByText("Penjelasan proyeksi")).toBeVisible();
  });

  async function hoverMonth(page: Page, label: string) {
    const chart = trendSection(page).locator(".recharts-wrapper");
    await chart.scrollIntoViewIfNeeded();
    const tick = chart.locator("svg text").filter({ hasText: new RegExp(`^${label}$`) });
    const box = await tick.boundingBox();
    if (!box) throw new Error(`tick ${label} tidak punya bounding box`);
    const plot = await chart.boundingBox();
    if (!plot) throw new Error("grafik tidak punya bounding box");
    await page.mouse.move(box.x + box.width / 2, plot.y + plot.height / 2);
  }

  test("z1 total menampilkan band Kisaran perkiraan dari expectedError dan tooltip lo–hi", async ({
    page,
  }) => {
    await open(page, forecastMocks({ service: serviceWithErrors([1, 2, 3]) }));
    const section = trendSection(page);
    await expect(section.locator(".forecast-range-band")).toHaveCount(1);
    await expect(section.getByTestId("chart-legend")).toContainText("Kisaran perkiraan");

    // Fixture total: Apr 7±1, Mei 6±2, Jun 5±3 (batas bawah tidak negatif).
    await hoverMonth(page, "Mei 26");
    const tooltip = section.locator(".recharts-tooltip-wrapper");
    await expect(tooltip).toContainText("Kisaran perkiraan");
    await expect(tooltip).toContainText("4–8");
    await hoverMonth(page, "Jun 26");
    await expect(tooltip).toContainText("2–8");
  });

  test("z3 parameter tanpa expectedError tidak diberi band", async ({ page }) => {
    const greeting = SERVICE_FORECAST.snapshot.series.parameters.Greeting;
    await open(
      page,
      forecastMocks({
        service: {
          ...SERVICE_FORECAST,
          snapshot: {
            ...SERVICE_FORECAST.snapshot,
            series: {
              ...SERVICE_FORECAST.snapshot.series,
              parameters: {
                ...SERVICE_FORECAST.snapshot.series.parameters,
                Greeting: {
                  ...greeting,
                  forecast: greeting.forecast.map((point) => ({ ...point, expectedError: null })),
                },
              },
            },
          },
        },
      }),
    );
    const section = trendSection(page);
    await pickSeries(page, "Greeting");
    await expect(section.locator("[data-chart-label=forecast]").first()).toBeVisible();
    await expect(section.locator(".forecast-range-band")).toHaveCount(0);
    await expect(section.getByTestId("chart-legend")).not.toContainText("Kisaran perkiraan");
  });

  test("z2 tanpa expectedError tidak ada band dan tidak ada baris Kisaran perkiraan", async ({
    page,
  }) => {
    await open(page, forecastMocks({ service: serviceWithErrors([null, null, null]) }));
    const section = trendSection(page);
    await expect(section.locator("[data-chart-label=forecast]").first()).toBeVisible();
    await expect(section.locator(".forecast-range-band")).toHaveCount(0);
    await hoverMonth(page, "Apr 26");
    await expect(section.locator(".recharts-tooltip-wrapper")).toContainText("Proyeksi");
    await expect(section.locator(".recharts-tooltip-wrapper")).not.toContainText("Kisaran perkiraan");
  });
});

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Kartu tidak menutupi titik, menempel dalam 24 px darinya, dan utuh di layar. */
async function expectCardBesideDot(card: Locator, dot: Locator, viewportWidth: number) {
  await expect(card).toBeVisible();
  const cardBox = (await card.boundingBox())!;
  const dotBox = (await dot.boundingBox())!;
  expect(overlaps(cardBox, dotBox)).toBe(false);
  const cx = dotBox.x + dotBox.width / 2;
  const cy = dotBox.y + dotBox.height / 2;
  const dx = Math.max(cardBox.x - cx, 0, cx - (cardBox.x + cardBox.width));
  const dy = Math.max(cardBox.y - cy, 0, cy - (cardBox.y + cardBox.height));
  expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(24);
  expect(cardBox.x).toBeGreaterThanOrEqual(0);
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(viewportWidth);
}

async function tapCenter(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("target tidak punya bounding box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

function runningForecastMocks(runningValue: number) {
  const total = SERVICE_FORECAST.snapshot.series.total;
  return forecastMocks({
    dashboard: dashboardData({
      paramTrend: {
        labels: ["Okt 26", "Nov 26", "Des 26"],
        datasets: [{ label: "Total Temuan", data: [10, 12, runningValue], isTotal: true }],
      },
    }),
    service: {
      ...SERVICE_FORECAST,
      snapshot: {
        ...SERVICE_FORECAST.snapshot,
        series: {
          parameters: {},
          total: {
            ...total,
            historical: [
              { ...total.historical[0], label: "Okt 26", value: 10 },
              { ...total.historical[1], label: "Nov 26", value: 12 },
            ],
            forecast: [
              { label: "Des 26", value: 14.1, expectedError: 2 },
              { label: "Jan 27", value: 16 },
              { label: "Feb 27", value: 18 },
            ],
            summary: {
              ...total.summary,
              direction: "up",
              projectedChange: 6,
              projectedChangePercent: 50,
              confidence: "low",
              sourcePointCount: 2,
            },
          },
        },
      },
    },
  });
}

test("grafik layanan menyorot periode berjalan dan selisih dari proyeksi", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-12-07T05:00:00Z"));
  const { audit } = await open(page, runningForecastMocks(2));

  const chart = trendSection(page);
  await expect(chart.getByText("Periode berjalan", { exact: true })).toBeVisible();
  await expect(chart.locator("circle.sidak-chart-partial-dot")).toHaveCount(1);
  await expect(chart.locator("circle.sidak-chart-partial-dot")).toHaveAttribute("stroke", "var(--warning)");
  await expect(chart.getByTestId("chart-legend").locator("span.border-warning")).toHaveCount(1);
  const strip = chart.getByTestId("forecast-key-figures");
  await expect(strip).toContainText("Nov 26");
  await expect(strip.getByTestId("forecast-last-value")).toHaveText("12");
  await expect(strip.getByTestId("forecast-running-value")).toHaveText("2");
  await expect(strip.locator("dt").filter({ hasText: /^Des 26$/ })).toHaveCount(1);
  await expect(strip.getByTestId("forecast-running-value")).toHaveClass(/text-warning/);
  await expect(strip.getByTestId("forecast-month-value")).toHaveText("18");
  await expect(chart.locator("svg text").filter({ hasText: /^Des 26$/ })).toHaveCount(1);
  await expect(chart.locator("[data-chart-label=actual]").filter({ hasText: /^2$/ })).toHaveCount(0);
  const runningBand = chart.locator(".forecast-running-band");
  await expect(runningBand).toBeVisible();
  const plot = chart.locator(".recharts-wrapper");
  await expect(plot.getByText("Periode berjalan (Belum final)", { exact: true })).toBeVisible();
  await expect(plot.getByText("Proyeksi SES: 14,1", { exact: true })).toBeVisible();
  await expect(plot.locator("[data-chart-label=forecast]").filter({ hasText: /14,1/ })).toHaveCount(0);
  await expect(plot.getByText("2 temuan berjalan", { exact: true })).toBeVisible();
  await expect(plot.getByText("Gap: −12,1", { exact: true })).toBeVisible();
  await expect(plot.getByText("Di bawah proyeksi", { exact: true })).toBeVisible();
  const gapLine = chart.locator(".forecast-gap-line line");
  const runningDot = chart.locator("circle.sidak-chart-partial-dot");
  await expect(gapLine).toHaveAttribute("x1", (await runningDot.getAttribute("cx"))!);
  await expect(gapLine).toHaveAttribute("y2", (await runningDot.getAttribute("cy"))!);
  await expect(chart.locator(".forecast-range-band")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(runningBand).toBeVisible();
  await expect(runningDot).toBeVisible();
  await expect(plot.getByText("Gap: −12,1", { exact: true })).toBeHidden();
  const mobileSummary = chart.getByTestId("forecast-running-summary");
  await expect(mobileSummary.getByText("Des 26 · Periode berjalan (Belum final)", { exact: true })).toBeVisible();
  await expect(mobileSummary.getByText("Gap: −12,1", { exact: true })).toBeVisible();
  await chart.locator(".recharts-wrapper").scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - window.innerWidth,
  )).toBe(0);
  expectHermetic(audit);
});

test("label titik grafik berhalo dan periode berjalan dibuka lewat kartu detail saat diklik", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-12-07T05:00:00Z"));
  // Berjalan (16) di atas proyeksi (14,1): kasus yang dulu menumpuk label.
  const { audit } = await open(page, runningForecastMocks(16));

  const chart = trendSection(page);
  const plot = chart.locator(".recharts-wrapper");
  const runningDot = chart.locator("circle.sidak-chart-partial-dot");
  await expect(runningDot).toBeVisible();
  await expect(plot.locator("[data-chart-label=forecast]").filter({ hasText: /^14,1$/ })).toHaveCount(0);
  const labels = plot.locator("[data-chart-label]");
  await expect(labels.first()).toBeVisible();
  for (const label of await labels.all()) {
    await expect(label).toHaveAttribute("stroke", "var(--card)");
    await expect(label).toHaveAttribute("paint-order", "stroke");
  }

  const card = chart.getByRole("group", { name: "Detail Des 26" });
  await expect(card).toHaveCount(0);
  await tapCenter(page, runningDot);
  await expect(card).toBeVisible();
  await expect(card).toContainText("Des 26 · Belum final");
  await expect(card).toContainText("16 temuan berjalan");
  await expect(card).toContainText("Proyeksi SES: 14,1");
  await expect(card).toContainText("Kisaran perkiraan: 12,1–16,1");
  await expect(card).toContainText("Gap: +1,9");
  await expect(card).toContainText("Di atas proyeksi");
  await expectCardBesideDot(card, runningDot, 390);
  const close = card.getByRole("button", { name: "Tutup detail Des 26" });
  const closeBox = await close.boundingBox();
  expect(closeBox!.width).toBeGreaterThanOrEqual(44);
  expect(closeBox!.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(card).toHaveCount(0);

  await tapCenter(page, runningDot);
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);

  // Keyboard: area klik bisa difokus dan dibuka dengan Enter.
  const trigger = plot.getByRole("button", { name: "Detail Des 26" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(card).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);

  // Klik bulan lain tidak membuka kartu.
  await tapCenter(page, plot.locator("svg text").filter({ hasText: /^Nov 26$/ }));
  await expect(card).toHaveCount(0);

  // Desktop: kartu di samping titik, tidak menutupi titik maupun kotak Gap.
  await page.setViewportSize({ width: 1440, height: 900 });
  await tapCenter(page, runningDot);
  await expectCardBesideDot(card, runningDot, 1440);
  const gapBox = await plot.getByText("Gap: +1,9", { exact: true }).boundingBox();
  const desktopCard = await card.boundingBox();
  expect(overlaps(desktopCard!, gapBox!)).toBe(false);
  expectHermetic(audit);
});

// 16 sedikit di atas proyeksi 14,1 (dulu bertabrakan), 2 jauh di bawahnya.
for (const [running, gap] of [[16, "Gap: +1,9"], [2, "Gap: −12,1"]] as const) {
  test(`desktop: label ${running} temuan berjalan tidak bertabrakan dengan kotak Gap`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(new Date("2026-12-07T05:00:00Z"));
    const { audit } = await open(page, runningForecastMocks(running));
    const plot = trendSection(page).locator(".recharts-wrapper");
    const count = plot.getByText(`${running} temuan berjalan`, { exact: true });
    await expect(count).toBeVisible();
    await expect(count).toHaveAttribute("stroke", "var(--card)");
    await expect(count).toHaveAttribute("paint-order", "stroke");
    await expect(plot.getByText(gap, { exact: true })).toBeVisible();
    const gapBox = (await plot.locator("rect.forecast-gap-box").boundingBox())!;
    expect(overlaps((await count.boundingBox())!, gapBox)).toBe(false);
    const runningDot = plot.locator("circle.sidak-chart-partial-dot");
    expect(overlaps((await runningDot.boundingBox())!, gapBox)).toBe(false);
    // Label juga tidak menutupi titik proyeksi di bulan yang sama.
    const projectionDot = plot.locator(`circle[cx="${await runningDot.getAttribute("cx")}"]:not(.sidak-chart-partial-dot)`);
    await expect(projectionDot).toHaveCount(1);
    expect(overlaps((await count.boundingBox())!, (await projectionDot.boundingBox())!)).toBe(false);
    // Kotak Gap digambar di depan garis proyeksi (lapisan Recharts mengikuti urutan dokumen).
    const boxAfterForecastLine = await plot.evaluate((root) => {
      const box = root.querySelector("rect.forecast-gap-box");
      const lines = [...root.querySelectorAll('path.recharts-curve[stroke-dasharray="5 5"]')];
      return box !== null && lines.length > 0 &&
        lines.every((line) => (line.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    });
    expect(boxAfterForecastLine).toBe(true);
    expectHermetic(audit);
  });
}

test("Forecast tetap menampilkan periode berjalan saat proyeksi belum tersedia", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-07T05:00:00Z"));
  const { audit, service } = await open(page, forecastMocks({
    dashboard: dashboardData({
      paramTrend: {
        labels: ["Des 26"],
        datasets: [{ label: "Total Temuan", data: [2], isTotal: true }],
      },
    }),
  }));

  const chart = trendSection(page);
  await expect(chart.getByText("Periode berjalan", { exact: true })).toBeVisible();
  await expect(chart.getByText("Proyeksi membutuhkan minimal 2 periode QA yang sudah selesai.")).toBeVisible();
  await expect(chart.locator("circle.sidak-chart-partial-dot")).toBeVisible();
  await expect(chart.locator("[data-chart-label=forecast]")).toHaveCount(0);
  await expect(chart.locator(".forecast-gap-line")).toHaveCount(0);
  expect(service).toHaveLength(0);
  expectHermetic(audit);
});
