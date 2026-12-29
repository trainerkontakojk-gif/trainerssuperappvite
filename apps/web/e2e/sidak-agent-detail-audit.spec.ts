/**
 * E2E perbaikan hasil audit detail agen (`/sidak/agents/:id`), 29 Des 2026:
 * konfirmasi hapus temuan, periode berjalan yang belum final, tiket akar
 * masalah sesuai rentang, filter Simulasi, dan rincian tanggal Heatmap di HP,
 * lalu tampilan yang disetujui Fajar lewat mockup di hari yang sama.
 *
 * Hermetic: semua `/api` di-mock lewat harness detail agen, data sintetis.
 * Rencana: `plans/markdown/audit-detail-agen-sidak.md`.
 */

import { expect, test, type Page } from "@playwright/test";
import {
  AGENT_ID,
  openAgentDetail,
  type OpenAgentOptions,
} from "./helpers/sidakAgentDetailDatesHarness";
import {
  LAYOUT_FOLDERS,
  richAgentDetailPayload,
  richQuickviewPayload,
} from "./helpers/sidakAgentDetailLayoutFixture";

/** 12.00 WIB, 15 Juni 2026: Juni, bulan terakhir di fixture, masih berjalan. */
const JUNE_RUNNING = new Date("2026-06-15T05:00:00.000Z");
const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** Seperti API: label "Jun 26" dan deret per parameter. */
function trendPayload() {
  return {
    ...richAgentDetailPayload(),
    personalTrend: {
      labels: ["Jan 26", "Feb 26", "Mar 26", "Apr 26", "Mei 26", "Jun 26"],
      datasets: [
        { label: "Total Temuan", data: [1, 1, 3, 4, 7, 3], isTotal: true },
        { label: "Ketepatan Solusi", data: [1, 1, 1, 2, 3, 1], isTotal: false },
        { label: "Verifikasi Data", data: [0, 0, 2, 2, 4, 0], isTotal: false },
        { label: "Empati", data: [0, 0, 0, 0, 0, 2], isTotal: false },
      ],
    },
  };
}

async function open(page: Page, opts: Partial<OpenAgentOptions> = {}) {
  await openAgentDetail(
    page,
    { mockedApi: [], blockedApi: [], blockedExternal: [] },
    {
      detailPayload: richAgentDetailPayload,
      quickviewPayload: richQuickviewPayload(),
      folders: LAYOUT_FOLDERS,
      ...opts,
    },
  );
  // Timeout dinaikkan untuk cold-start Vite, bukan melonggarkan asersi.
  await expect(
    page.getByRole("heading", { name: "Rahmawati Kusumaningrum" }),
  ).toBeVisible({ timeout: 20000 });
}

const summaryOf = (page: Page) =>
  page.getByRole("tabpanel", { name: "Ringkasan" });

test.describe("Hapus temuan di tab Temuan", () => {
  test.slow();

  test("meminta konfirmasi dulu dan memberi tahu bila gagal", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(LAPTOP);
    await open(page);
    const deletes: string[] = [];
    let status = 500;
    await page.route(`**/api/v1/sidak/temuan/*`, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      deletes.push(route.request().url());
      await route.fulfill({
        status,
        json:
          status === 200
            ? { success: true, data: null }
            : {
                success: false,
                error: { code: "DELETE_ERROR", message: "relation qa_temuan" },
              },
      });
    });

    await page.getByRole("tab", { name: "Temuan" }).click();
    const panel = page.getByRole("tabpanel", { name: "Temuan" });
    const remove = panel
      .getByRole("button", { name: "Hapus temuan Ketepatan Solusi" })
      .first();
    const dialog = page.getByRole("dialog", { name: "Hapus temuan ini?" });

    await remove.click();
    await expect(dialog).toContainText("Ketepatan Solusi");
    await page.screenshot({ path: testInfo.outputPath("hapus-konfirmasi.png") });
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    expect(deletes).toHaveLength(0);

    await remove.click();
    await dialog.getByRole("button", { name: "Hapus temuan" }).click();
    await expect(page.getByText("Temuan belum dihapus")).toBeVisible();
    await expect(page.getByText("relation qa_temuan")).toHaveCount(0);
    expect(deletes).toHaveLength(1);

    status = 200;
    await remove.click();
    await dialog.getByRole("button", { name: "Hapus temuan" }).click();
    await expect(page.getByText("Temuan dihapus", { exact: true })).toBeVisible();
    expect(deletes).toHaveLength(2);
  });
});

test.describe("Periode QA berjalan belum final", () => {
  test.slow();

  test("Ringkasan tidak menilai bulan berjalan dan bahan coaching menyebutnya", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(LAPTOP);
    await open(page, { clockTime: JUNE_RUNNING });
    const summary = summaryOf(page);

    await expect(
      summary.getByText("4 dari 5 bulan di bawah target. Juni masih berjalan."),
    ).toBeVisible();
    await expect(
      summary.getByRole("button", {
        name: "Pilih bulan Jun 2026, skor 84,1 persen, 5 temuan, periode berjalan, belum final",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");

    const june = summary.getByRole("region", { name: "Detail Juni 2026" });
    await expect(june).toContainText("Berjalan, belum final");
    await expect(june).not.toContainText("Perlu perhatian");
    await expect(june).not.toContainText(/poin dari Mei/);

    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await june.getByRole("button", { name: "Salin bahan coaching" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("Skor sementara 84,1% (periode berjalan, belum final, target 95%).");
    await page.screenshot({
      path: testInfo.outputPath("berjalan-ringkasan.png"),
      fullPage: true,
    });

    // Bulan yang sudah selesai tetap dinilai seperti biasa.
    await summary.getByRole("button", { name: /^Pilih bulan Mei 2026/ }).click();
    const may = summary.getByRole("region", { name: "Detail Mei 2026" });
    await expect(may).toContainText(/poin dari April/);
    await expect(may).not.toContainText("belum final");
  });

  test("Tren memisahkan bulan berjalan dari garis dan dari kolom Arah", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(LAPTOP);
    await open(page, { clockTime: JUNE_RUNNING, detailPayload: trendPayload });
    await page.getByRole("tab", { name: "Tren" }).click();
    const panel = page.getByRole("tabpanel", { name: "Tren" });

    await expect(
      panel.getByText("6 bulan berdata, Jun 26 masih berjalan"),
    ).toBeVisible();
    await expect(panel.locator(".sidak-chart-partial-dot")).toHaveCount(1);
    const table = panel.getByRole("table", { name: "Temuan per parameter" });
    await expect(
      table.getByRole("columnheader", { name: "Jun 26 berjalan" }),
    ).toBeVisible();
    const row = (name: string) =>
      table.getByRole("row").filter({ hasText: name });
    // Tanpa Juni: 1, 2, 3 naik; dengan Juni (1) deretnya terbaca "Naik turun".
    await expect(row("Ketepatan Solusi")).toContainText(
      "Naik 3 bulan berturut-turut",
    );
    await expect(row("Empati")).toContainText("Baru ada di periode berjalan");
    await panel.screenshot({ path: testInfo.outputPath("berjalan-tren.png") });
  });

  test("16 Desember: Desember selesai, tidak lagi berjalan", async ({ page }) => {
    await page.setViewportSize(LAPTOP);
    await open(page, {
      clockTime: new Date("2026-12-16T05:00:00.000Z"),
      query: "?tahun=2026",
      detailPayload: () => {
        const payload = richAgentDetailPayload();
        return {
          ...payload,
          periodSummaries: payload.periodSummaries.map((period) =>
            period.month === 6
              ? { ...period, month: 12, label: "Desember 2026" }
              : period,
          ),
        };
      },
    });
    const summary = summaryOf(page);
    await expect(
      summary.getByText("5 dari 6 bulan di bawah target. Pilih bulan"),
    ).toBeVisible();
    await expect(summary.getByText(/masih berjalan/)).toHaveCount(0);
  });

  test(
    "HP: kotak angka menyebut skor bulan berjalan belum final",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize(PHONE);
      await open(page, { clockTime: JUNE_RUNNING });
      const strip = page.getByTestId("agent-stat-strip");
      await expect(strip).toContainText("84,1%");
      await expect(strip).toContainText("Berjalan");
      await expect(strip).not.toContainText("Perlu perhatian");
      await page.screenshot({
        path: testInfo.outputPath("berjalan-hp.png"),
        fullPage: true,
      });
    },
  );
});

test("tiket akar masalah hanya dari rentang bulan yang tertulis", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize(LAPTOP);
  await open(page, {
    detailPayload: () => {
      const payload = richAgentDetailPayload();
      const march = payload.periodSummaries.find((p) => p.month === 3)!;
      return {
        ...payload,
        rootCauses: payload.rootCauses.map((cause) => ({
          ...cause,
          ticketReferences: [
            ...cause.ticketReferences,
            {
              no_tiket: "TKT-2026-03-090",
              periodId: march.id,
              periodLabel: "Maret 2026",
              findingsCount: 1,
              criticalFindingsCount: 0,
            },
          ],
        })),
      };
    },
  });
  const summary = summaryOf(page);
  await summary.getByRole("button", { name: /^Pilih bulan Mar 2026/ }).click();
  const causes = summary.getByRole("region", { name: "Akar masalah" });
  await expect(causes.getByText("Jan–Mar 2026", { exact: true })).toBeVisible();
  await causes.getByRole("button", { name: "Tampilkan 1 tiket" }).click();
  await expect(causes.getByText("TKT-2026-03-090 (Maret)")).toBeVisible();
  await expect(causes.getByText(/\(Juni\)/)).toHaveCount(0);
});

test("filter modul Simulasi tampil utuh di laptop", async ({
  page,
}, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await page.route(
    (url) => url.pathname === `/api/v1/sidak/agents/${AGENT_ID}/simulations`,
    (route) =>
      route.fulfill({
        json: { success: true, data: { items: [], nextCursor: null } },
      }),
  );
  await page.getByRole("tab", { name: "Simulasi" }).click();
  const filter = page.getByRole("group", {
    name: "Filter modul riwayat simulasi",
  });
  await expect(filter.getByRole("button", { name: "Telefun" })).toBeVisible();
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await filter.evaluate((el) => el.scrollWidth - el.clientWidth),
      `sisa terpotong pada lebar ${width}`,
    ).toBeLessThanOrEqual(0);
  }
  await page.screenshot({ path: testInfo.outputPath("simulasi-filter.png") });
});

test.describe("Heatmap dengan sentuhan", () => {
  test.slow();
  test.use({ hasTouch: true, isMobile: true });

  test(
    "HP: rincian tanggal langsung terlihat setelah tanggal Heatmap diketuk",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize(PHONE);
      const date = "2026-03-10";
      await open(page, {
        heatmapCounts: { [date]: 2 },
        heatmapTickets: {
          [date]: [{ noTiket: "TKT-2026-03-090", month: 3, year: 2026 }],
        },
      });
      await page.getByRole("tab", { name: "Heatmap" }).click();
      await page.locator(`[data-date="${date}"]`).tap();
      await expect(page.getByTestId("agent-heatmap-selected-day")).toBeInViewport(
        { ratio: 1 },
      );
      await expect(
        page.getByRole("button", { name: "Buka TKT-2026-03-090 di tab Temuan" }),
      ).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath("heatmap-hp.png") });
    },
  );
});

test.describe("Tampilan ringkas", () => {
  test.slow();

  test("Temuan: bulan terbaru langsung terbuka dan bisa ditutup", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(LAPTOP);
    await open(page);
    await page.getByRole("tab", { name: "Temuan" }).click();
    const panel = page.getByRole("tabpanel", { name: "Temuan" });
    const month = (name: RegExp) => panel.getByRole("button", { name });
    await expect(month(/Juni 2026/)).toHaveAttribute("aria-expanded", "true");
    await expect(month(/Mei 2026/)).toHaveAttribute("aria-expanded", "false");
    await page.screenshot({ path: testInfo.outputPath("temuan.png") });

    await month(/Juni 2026/).click();
    await expect(month(/Juni 2026/)).toHaveAttribute("aria-expanded", "false");
    await month(/Mei 2026/).click();
    await expect(month(/Mei 2026/)).toHaveAttribute("aria-expanded", "true");
    await expect(month(/Juni 2026/)).toHaveAttribute("aria-expanded", "false");
  });

  test("Heatmap: tanpa data durasi, batang kosong tidak ditampilkan", async ({
    page,
  }) => {
    await page.setViewportSize(LAPTOP);
    await open(page);
    await page.getByRole("tab", { name: "Heatmap" }).click();
    const profile = page.getByRole("group", { name: "Profil waktu temuan" });
    await expect(
      profile.getByText(/Belum ada temuan dengan durasi/),
    ).toBeVisible();
    await expect(
      profile.getByRole("list", { name: "Temuan per kategori durasi" }),
    ).toHaveCount(0);
    await expect(profile.getByText(/perlu dicek/)).toHaveCount(0);
  });

  test(
    "HP: riwayat Simulasi berupa daftar yang muat dan bisa dibuka",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize(PHONE);
      await open(page);
      const detailRequests: string[] = [];
      await page.route(
        (url) =>
          url.pathname.startsWith(
            `/api/v1/sidak/agents/${AGENT_ID}/simulations`,
          ),
        async (route) => {
          const { pathname } = new URL(route.request().url());
          if (!pathname.endsWith("/simulations")) {
            detailRequests.push(pathname);
            await route.fulfill({
              status: 404,
              json: {
                success: false,
                error: { code: "NOT_FOUND", message: "Sesi tidak ditemukan" },
              },
            });
            return;
          }
          await route.fulfill({
            json: {
              success: true,
              data: {
                items: [
                  {
                    id: "s-1",
                    module: "ketik",
                    scenarioTitle: "Tagihan Kartu Kredit Ganda",
                    occurredAt: "2026-10-14T02:12:00.000Z",
                    durationSeconds: 300,
                    score: 82,
                    scoreScale: 100,
                    reviewStatus: "completed",
                    simulationSubject: {},
                    actor: {
                      userId: "u-1",
                      email: "trainer@example.test",
                      role: "trainer",
                    },
                  },
                ],
                nextCursor: null,
              },
            },
          });
        },
      );
      await page.getByRole("tab", { name: "Simulasi" }).click();
      const row = page
        .getByRole("list", { name: "Riwayat simulasi" })
        .getByRole("button", { name: /Tagihan Kartu Kredit Ganda/ });
      await expect(row).toContainText("82 / 100");
      await expect(row).toContainText("Selesai");
      await expect(
        page.getByRole("table", { name: "Riwayat simulasi" }),
      ).toBeHidden();
      const box = (await row.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      await page.screenshot({ path: testInfo.outputPath("simulasi-hp.png") });
      await row.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(detailRequests.length).toBeGreaterThan(0);
    },
  );
});
