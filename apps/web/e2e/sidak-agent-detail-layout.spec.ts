/**
 * E2E tata letak detail agent (`/sidak/agents/:id`) — sidebar profil.
 *
 * Hermetic: semua `/api` di-mock lewat harness detail agent (fail-closed),
 * dengan fixture sintetis enam bulan (`sidakAgentDetailLayoutFixture`). Spec
 * ini mengunci hierarki halaman: sidebar profil sticky dengan foto besar di
 * kiri, tab sebaris dengan tahun/layanan lalu isi di kanan, grafik skor dengan
 * garis target, satu blok bulan terpilih, satu pemilih agen, dan klik tiket
 * membuka tab Temuan.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openAgentDetail,
  type AgentAudit,
} from "./helpers/sidakAgentDetailDatesHarness";
import {
  LAYOUT_DIRECTORY_AGENTS,
  LAYOUT_FOLDER_AGENTS,
  LAYOUT_FOLDERS,
  richAgentDetailPayload,
  richQuickviewPayload,
} from "./helpers/sidakAgentDetailLayoutFixture";

const AGENT_NAME = "Rahmawati Kusumaningrum";

async function openRichDetail(
  page: Page,
  viewport: { width: number; height: number },
  query?: string,
) {
  await page.setViewportSize(viewport);
  const audit: AgentAudit = {
    mockedApi: [],
    blockedApi: [],
    blockedExternal: [],
  };
  await openAgentDetail(page, audit, {
    detailPayload: richAgentDetailPayload,
    quickviewPayload: richQuickviewPayload(),
    folders: LAYOUT_FOLDERS,
    folderAgents: LAYOUT_FOLDER_AGENTS,
    directoryAgents: LAYOUT_DIRECTORY_AGENTS,
    query,
  });
  // Timeout dinaikkan untuk cold-start Vite, bukan untuk melonggarkan asersi.
  await expect(page.getByRole("heading", { name: AGENT_NAME })).toBeVisible({
    timeout: 20000,
  });
  return audit;
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b, "elemen harus ter-render").not.toBeNull();
  return b!;
}

function sidebar(page: Page) {
  return page.getByRole("complementary", { name: "Profil agen" });
}

test.describe("Detail agen dengan sentuhan", () => {
  test.use({ hasTouch: true, isMobile: true, reducedMotion: "reduce" });

  test("target profil, filter, tab, toggle heatmap, dan batang bulan minimal 44×44 px", async ({ page }) => {
    await openRichDetail(page, { width: 375, height: 812 });
    expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
    const aside = sidebar(page);
    const tabs = page.getByRole("tablist", { name: "Bagian profil agen" });
    const months = page.getByRole("button", { name: /^Pilih bulan/ });

    const expectTouchSize = async (locator: Locator) => {
      const { width, height } = await box(locator);
      const name = (await locator.getAttribute("aria-label")) ?? await locator.innerText();
      expect(width, `${name}: lebar`).toBeGreaterThanOrEqual(44);
      expect(height, `${name}: tinggi`).toBeGreaterThanOrEqual(44);
    };
    for (const target of [
      aside.getByLabel("Kembali ke daftar agen"),
      aside.getByRole("combobox", { name: "Ganti agen" }),
      aside.getByRole("button", { name: "Input audit" }),
      aside.getByRole("button", { name: "Unduh laporan" }),
      aside.getByRole("button", { name: "Muat ulang profil agen" }),
      page.getByRole("combobox", { name: "Tahun audit" }),
      page.getByRole("combobox", { name: "Pilihan layanan audit" }),
      ...await tabs.getByRole("tab").all(),
    ]) {
      await expectTouchSize(target);
    }

    await expect(months).not.toHaveCount(0);
    for (const month of await months.all()) await expectTouchSize(month);
    const monthRail = page.locator('[data-scroll-x="agent-months"]');
    await monthRail.scrollIntoViewIfNeeded();
    const selectedMonth = months.and(page.getByRole("button", { pressed: true }));
    const selectedBeforeSwipe = await selectedMonth.getAttribute("aria-label");
    await swipe(page, monthRail, { x: -180, y: 0 });
    await expect.poll(() => monthRail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(selectedMonth).toHaveAttribute("aria-label", selectedBeforeSwipe!);
    const may = page.getByRole("button", { name: /^Pilih bulan Mei/ });
    await may.tap();
    await expect(may).toHaveAttribute("aria-pressed", "true");
    const railBox = await box(monthRail);
    const targetLabel = await box(monthRail.getByText("Target 95%", { exact: true }));
    expect(targetLabel.x).toBeGreaterThanOrEqual(railBox.x);
    expect(targetLabel.x + targetLabel.width).toBeLessThanOrEqual(railBox.x + railBox.width + 1);
    await monthRail.screenshot({ path: test.info().outputPath("month-rail-375.png") });

    await tabs.getByRole("tab", { name: "Temuan" }).tap();
    await expectTouchSize(page.getByRole("combobox", { name: "Bulan temuan" }));
    await expectTouchSize(page.getByRole("searchbox", { name: "Cari temuan" }));

    await tabs.getByRole("tab", { name: "Heatmap" }).tap();
    const units = page.getByRole("group", { name: "Hitung per" });
    await expectTouchSize(units.getByRole("button", { name: "Parameter" }));
    const tickets = units.getByRole("button", { name: "Tiket" });
    await expectTouchSize(tickets);
    await tickets.tap();
    await expect(tickets).toHaveAttribute("aria-pressed", "true");
  });

  test("MonthRail yang overflow dapat digulir dengan keyboard pada perangkat sentuh", async ({ page }) => {
    await openRichDetail(page, { width: 375, height: 812 });
    const rail = page.getByRole("region", { name: "Gulir grafik skor per bulan" });
    const firstMonth = rail.getByRole("button", { name: /^Pilih bulan Jan/ });
    await firstMonth.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(rail).toBeFocused();
    const before = await rail.evaluate((el) => el.scrollLeft);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => rail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(rail).not.toHaveAttribute("tabindex", "0");
  });

  test("strip tab: fade mengikuti overflow, swipe tidak memilih, dan tautan menampilkan tab aktif", async ({ page }) => {
    await openRichDetail(page, { width: 375, height: 812 }, "?tab=simulations");
    const strip = page.locator('[data-scroll-x="agent-tabs"]');
    const summary = page.getByRole("tab", { name: "Ringkasan" });
    const simulation = page.getByRole("tab", { name: "Simulasi" });
    const startFade = page.getByTestId("agent-tabs-fade-start");
    const endFade = page.getByTestId("agent-tabs-fade-end");
    const isFullyInStrip = async () => {
      const target = await box(simulation);
      const viewport = await box(strip);
      return target.x >= viewport.x - 1 && target.x + target.width <= viewport.x + viewport.width + 1;
    };

    await expect(simulation).toHaveAttribute("aria-selected", "true");
    await expect.poll(isFullyInStrip).toBe(true);
    await expect(sidebar(page).getByRole("heading", { level: 1 })).toBeInViewport();
    await strip.locator("..").screenshot({ path: test.info().outputPath("tab-strip-active-375.png") });

    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(summary).toHaveAttribute("aria-selected", "true");
    await expect(endFade).toBeVisible();
    await expect(startFade).toBeHidden();
    await expect.soft(strip).toHaveCSS("scrollbar-width", "auto");
    expect(await isFullyInStrip()).toBe(false);
    await strip.locator("..").screenshot({ path: test.info().outputPath("tab-strip-start-375.png") });
    await strip.scrollIntoViewIfNeeded();

    const beforeVerticalSwipe = (await box(strip)).y;
    await swipe(page, strip, { x: 0, y: -170 });
    await expect.poll(async () => (await box(strip)).y).toBeLessThan(beforeVerticalSwipe - 20);
    await expect(summary).toHaveAttribute("aria-selected", "true");
    expect(await strip.evaluate((el) => el.scrollLeft)).toBe(0);

    await strip.scrollIntoViewIfNeeded();
    await swipe(page, strip, { x: -170, y: 0 });
    await expect(startFade).toBeVisible();
    await expect(endFade).toBeHidden();
    await expect(summary).toHaveAttribute("aria-selected", "true");
    await expect.poll(isFullyInStrip).toBe(true);
    await simulation.tap();
    await expect(page).toHaveURL(/tab=simulations/);

    await page.setViewportSize({ width: 900, height: 812 });
    await expect(startFade).toBeHidden();
    await expect(endFade).toBeHidden();
  });
});

async function swipe(page: Page, locator: Locator, delta: { x: number; y: number }) {
  const anchor = await box(locator);
  const x = anchor.x + anchor.width * 0.75;
  const y = anchor.y + anchor.height * 0.5;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let step = 1; step <= 6; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + delta.x * step / 6, y: y + delta.y * step / 6 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

test.describe("Tata letak detail agent", () => {
  test.slow();

  test("desktop: sidebar profil di kiri dengan foto besar, tab di kanan", async ({
    page,
  }) => {
    const audit = await openRichDetail(page, { width: 1440, height: 1000 });
    const aside = sidebar(page);

    const asideBox = await box(aside);
    const avatar = await box(aside.locator("[data-slot=avatar]"));
    expect(avatar.width).toBeGreaterThanOrEqual(150);
    expect(asideBox.width).toBeLessThanOrEqual(300);

    // Identitas, aksi, pemilih agen, skor terbaru, dan peringkat ada di sidebar.
    await expect(
      aside.getByRole("heading", { level: 1, name: AGENT_NAME }),
    ).toBeVisible();
    // Info agen: dua baris teks tanpa ikon.
    await expect(aside.getByText("Agent Senior · Tim Kartu Kredit")).toBeVisible();
    await expect(aside.getByText(/^Batch Januari 2025 · /)).toBeVisible();
    await expect(aside.getByRole("list", { name: "Info agen" })).toHaveCount(0);
    await expect(
      aside.getByRole("button", { name: "Input audit" }),
    ).toBeVisible();
    await expect(
      aside.getByRole("button", { name: /Unduh laporan/ }),
    ).toBeVisible();
    await expect(
      aside.getByRole("button", { name: "Muat ulang profil agen" }),
    ).toBeVisible();
    await expect(
      aside.getByRole("combobox", { name: "Ganti agen" }),
    ).toBeVisible();
    await expect(aside.getByLabel("Kembali ke daftar agen")).toBeVisible();
    await expect(
      aside.getByRole("region", { name: /Performa tahun 2026/ }),
    ).toBeVisible();

    // Kolom kanan: tahun dan layanan sebaris di kanan tab; tanpa Folder/Agen.
    const tablist = await box(
      page.getByRole("tablist", { name: "Bagian profil agen" }),
    );
    const year = await box(page.getByRole("combobox", { name: "Tahun audit" }));
    expect(tablist.x).toBeGreaterThan(asideBox.x + asideBox.width);
    expect(year.x).toBeGreaterThan(tablist.x);
    expect(
      Math.abs(tablist.y + tablist.height / 2 - (year.y + year.height / 2)),
    ).toBeLessThanOrEqual(8);
    await expect(
      page.getByRole("combobox", { name: "Folder agen" }),
    ).toHaveCount(0);

    // Di layar setinggi ini seluruh sidebar muat, jadi ia menempel saat konten
    // kanan di-scroll.
    await expect(aside).toHaveAttribute("data-sticky", "true");
    // Gulir area konten sampai bawah. `scrollIntoViewIfNeeded` pada "Akar
    // masalah" tidak menggulir apa pun bila bagian itu sudah terlihat penuh.
    const content = page.getByRole("region", { name: "Konten halaman" });
    const tabsBottom = await box(
      page.getByRole("tablist", { name: "Bagian profil agen" }),
    ).then((b) => b.y + b.height);
    const contentTop = (await box(content)).y;
    const scrollRoom = await content.evaluate(
      (el) => el.scrollHeight - el.clientHeight,
    );
    expect(
      scrollRoom,
      "konten kanan terlalu pendek untuk menggulir daftar tab keluar layar",
    ).toBeGreaterThan(tabsBottom - contentTop);
    const asideTopBefore = (await box(aside)).y;
    await content.evaluate((el) =>
      el.scrollTo({ top: el.scrollHeight, behavior: "instant" }),
    );
    await expect
      .poll(() => content.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(tabsBottom - contentTop);
    // Menempel: sidebar tetap di tempat walau konten bergeser.
    expect(Math.abs((await box(aside)).y - asideTopBefore)).toBeLessThanOrEqual(1);
    await expect(
      page.getByRole("tablist", { name: "Bagian profil agen" }),
    ).not.toBeInViewport();
    await expect(aside.getByRole("heading", { level: 1 })).toBeInViewport();

    expect(audit.blockedApi).toEqual([]);
    expect(audit.blockedExternal).toEqual([]);
  });

  test("sidebar tidak pernah butuh scroll sendiri; layar pendek ikut scroll halaman", async ({
    page,
  }) => {
    for (const height of [600, 1100]) {
      await openRichDetail(page, { width: 1440, height });
      const aside = sidebar(page);
      const metrics = await aside.evaluate((el) => ({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        overflowY: getComputedStyle(el).overflowY,
      }));
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight);
      expect(metrics.overflowY).toBe("visible");
      await expect(aside).toHaveAttribute(
        "data-sticky",
        height === 600 ? "false" : "true",
      );
      // Isi paling bawah selalu bisa dicapai dengan scroll halaman biasa.
      const lastItem = aside.getByRole("group", { name: /^Forecast:/ });
      await lastItem.scrollIntoViewIfNeeded();
      await expect(lastItem).toBeInViewport();
    }
  });

  test("status skor mengikuti target 95%", async ({ page }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });

    // Skor terbaru Juni 84,1 < 85 → perlu perhatian. Hanya di blok bulan;
    // sidebar tidak mengulangnya.
    await expect(sidebar(page).getByText("84,1%")).toHaveCount(0);
    const latest = page.getByRole("region", { name: "Detail Juni 2026" });
    await expect(latest.getByText("84,1%", { exact: true })).toBeVisible();
    await expect(latest.getByText("Perlu perhatian")).toBeVisible();
    // Setiap skor bulanan punya ⓘ yang menjelaskan beda dengan Control Monitoring QA.
    await latest.getByRole("button", { name: "Tentang skor ini" }).click();
    await expect(
      page.getByRole("dialog", { name: "Tentang skor ini" }),
    ).toContainText("Skor Control Monitoring QA memakai tiket");
    await page.keyboard.press("Escape");

    const panel = page.getByRole("tabpanel", { name: "Ringkasan" });
    await panel.getByRole("button", { name: /^Pilih bulan Feb 2026/ }).click();
    await expect(
      panel
        .getByRole("region", { name: "Detail Februari 2026" })
        .getByText("Sedikit di bawah target"),
    ).toBeVisible();
    await panel.getByRole("button", { name: /^Pilih bulan Jan 2026/ }).click();
    await expect(
      panel
        .getByRole("region", { name: "Detail Januari 2026" })
        .getByText("Memenuhi target"),
    ).toBeVisible();
    await panel
      .getByRole("region", { name: "Detail Januari 2026" })
      .getByRole("button", { name: "Tentang skor ini" })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Tentang skor ini" }),
    ).toContainText("Skor Control Monitoring QA memakai tiket");
  });

  test("grafik skor: 12 slot bulan, garis target, bulan berdata bisa dipilih", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const panel = page.getByRole("tabpanel", { name: "Ringkasan" });

    await expect(
      panel.getByText(/^5 dari 6 bulan di bawah target\. Pilih bulan/),
    ).toBeVisible();
    await expect(panel.getByText("Target 95%")).toBeVisible();
    // Enam bulan berdata = enam tombol; Jul–Des bukan tombol.
    await expect(
      panel.getByRole("button", { name: /^Pilih bulan / }),
    ).toHaveCount(6);
    await expect(
      panel.getByRole("button", { name: /^Pilih bulan Jul/ }),
    ).toHaveCount(0);
    await expect(panel.getByText("Des", { exact: true })).toBeVisible();

    const june = panel.getByRole("button", { name: /^Pilih bulan Jun 2026/ });
    const jan = panel.getByRole("button", { name: /^Pilih bulan Jan 2026/ });
    const may = panel.getByRole("button", { name: /^Pilih bulan Mei 2026/ });
    await expect(june).toHaveAttribute("aria-pressed", "true");

    // Batang Jan (96.4) lebih tinggi dari Mei (79.8) dan melewati garis target.
    const bar = (button: Locator) => button.locator("[data-bar]");
    expect((await box(bar(jan))).height).toBeGreaterThan(
      (await box(bar(may))).height,
    );
    const targetLine = await box(panel.getByTestId("qa-target-line"));
    expect((await box(bar(jan))).y).toBeLessThan(targetLine.y);
    expect((await box(bar(may))).y).toBeGreaterThan(targetLine.y);

    await jan.focus();
    await jan.press("Enter");
    await expect(jan).toHaveAttribute("aria-pressed", "true");
    await expect(
      panel.getByRole("region", { name: "Detail Januari 2026" }),
    ).toBeVisible();
  });

  test("pemilih agen: cari lintas tim lalu pindah profil", async ({ page }) => {
    const audit = await openRichDetail(page, { width: 1440, height: 1000 });
    // Direktori baru dimuat saat pemilih dibuka.
    expect(audit.mockedApi).not.toContain("agent-directory");

    // Navigasi ke profil lain dibalas halaman kosong supaya tidak ada request
    // detail agent yang tidak di-mock.
    await page.route(
      (url) => url.pathname === "/sidak/agents/peer-2",
      (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<p>ok</p>",
        }),
    );

    await sidebar(page).getByRole("combobox", { name: "Ganti agen" }).click();
    await expect
      .poll(() => audit.directoryQueries?.at(-1) ?? "")
      .toContain("show_all=true");

    const search = page.getByRole("combobox", { name: "Cari agen" });
    await search.fill("tabungan");
    await expect(
      page.getByRole("option", { name: /Sari Wulandari/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: /Dimas Prakoso/ }),
    ).toHaveCount(0);
    // Agen yang sedang dibuka tidak ditawarkan.
    await search.fill("rahma");
    await expect(page.getByText("Tidak ada agen yang cocok.")).toBeVisible();

    await search.fill("sari");
    await page.getByRole("option", { name: /Sari Wulandari/ }).click();
    await page.waitForURL("**/sidak/agents/peer-2");
  });

  test("blok bulan terpilih memuat skor, bahan coaching, tiket, dan akar masalah", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const panel = page.getByRole("tabpanel", { name: "Ringkasan" });
    // Bahan coaching tidak lagi jadi blok terpisah.
    await expect(panel.getByRole("region", { name: "Bahan coaching" })).toHaveCount(0);
    const month = panel.getByRole("region", { name: "Detail Juni 2026" });
    await expect(month).toBeVisible();
    await expect(
      month.getByRole("heading", { level: 2, name: "Juni 2026" }),
    ).toBeVisible();
    await expect(month).toContainText("84,1%");
    await expect(month).toContainText("Perlu perhatian");
    await expect(month).toContainText("naik 4,3 poin dari Mei");
    await expect(month).toContainText("6 sesi audit, 5 temuan");
    // Skor dihitung aplikasi, jadi ada penjelasan bahwa angka bisa beda dari QA.
    const scoreInfo = month.getByRole("button", { name: "Tentang skor ini" });
    await scoreInfo.click();
    await expect(
      page.getByRole("dialog", { name: "Tentang skor ini" }),
    ).toContainText(
      "Skor ini dihitung SuperApp dari temuan SIDAK, yaitu rata-rata 5 tiket dengan pengurang skor terbesar di bulan itu. Skor Control Monitoring QA memakai tiket yang dipilih berdasarkan keputusan internal QA, jadi angkanya bisa berbeda.",
    );
    await page.keyboard.press("Escape");
    // Parameter paling sering muncul bulan ini: Kesesuaian Data, 2 dari 5.
    await expect(month).toContainText("Paling sering muncul: Kesesuaian Data, 2 dari 5 temuan.");

    // Grafik skor per bulan di atas blok bulan.
    const monthBox = await box(month);
    const chartBox = await box(
      panel.getByRole("heading", { name: "Skor per bulan" }),
    );
    expect(chartBox.y).toBeLessThan(monthBox.y);

    // Tiga tiket pengurang terbesar, sekali saja; klik membuka tab Temuan.
    await expect(
      panel.getByRole("region", { name: "Tiket pengurang skor terbesar" }),
    ).toHaveCount(1);
    const tickets = month.getByRole("button", { name: /TKT-2026-06-/ });
    await expect(tickets).toHaveCount(3);
    await month.getByRole("button", { name: /TKT-2026-06-118/ }).click();
    await expect(page.getByRole("tab", { name: "Temuan" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page
        .getByRole("tabpanel", { name: "Temuan" })
        .getByRole("region", { name: "Tiket TKT-2026-06-118" }),
    ).toBeFocused();

    // Pindah bulan: blok ikut bulan terpilih.
    await page.getByRole("tab", { name: "Ringkasan" }).click();
    await panel.getByRole("button", { name: /^Pilih bulan Jan 2026/ }).click();
    const jan = panel.getByRole("region", { name: "Detail Januari 2026" });
    await expect(jan).toContainText("Memenuhi target");
    await expect(jan).toContainText("belum ada bulan pembanding");
  });

  test("blok bulan menampilkan hingga lima tiket dan mengganti pengurang terkecil", async ({
    page,
  }, testInfo) => {
    const payload = richAgentDetailPayload();
    const june = payload.periodSummaries.find((period) => period.month === 6)!;
    const addTicket = (ticket: string, indicator: number, nilai: number) => {
      payload.temuan.push({
        id: `temuan-${ticket}`,
        peserta_id: payload.peserta.id,
        period_id: june.id,
        indicator_id: payload.indicators[indicator]!.id,
        service_type: "call",
        no_tiket: ticket,
        nilai,
        ketidaksesuaian: "Temuan sintetis untuk urutan tiket coaching.",
        sebaiknya: "Ikuti standar layanan.",
        is_phantom_padding: false,
      });
    };
    // Empat tiket harus terlihat, bukan hanya tiga terbesar.
    addTicket("TKT-FOURTH", 0, 2);
    const audit: AgentAudit = {
      mockedApi: [],
      blockedApi: [],
      blockedExternal: [],
    };
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openAgentDetail(page, audit, {
      detailPayload: () => payload,
      quickviewPayload: richQuickviewPayload(),
    });
    const brief = page.getByRole("region", { name: "Detail Juni 2026" });
    const tickets = brief
      .getByRole("region", { name: "Tiket pengurang skor terbesar" })
      .getByRole("button", { name: /TKT-/ });
    await expect(tickets).toHaveText([
      /TKT-2026-06-118/,
      /TKT-2026-06-142/,
      /TKT-2026-06-177/,
      /TKT-FOURTH/,
    ], { timeout: 20000 });

    // Tiket kelima lebih berat: masuk sesuai pengurang, bukan urutan input.
    addTicket("TKT-FIFTH", 1, 0);
    await sidebar(page).getByRole("button", { name: "Muat ulang profil agen" }).click();
    await expect(tickets).toHaveText([
      /TKT-2026-06-118/,
      /TKT-FIFTH/,
      /TKT-2026-06-142/,
      /TKT-2026-06-177/,
      /TKT-FOURTH/,
    ]);

    // Tiket keenam menggantikan TKT-FOURTH yang pengurangnya paling kecil.
    addTicket("TKT-SIXTH", 0, 0);
    await sidebar(page).getByRole("button", { name: "Muat ulang profil agen" }).click();
    await expect(tickets).toHaveText([
      /TKT-2026-06-118/,
      /TKT-FIFTH/,
      /TKT-2026-06-142/,
      /TKT-SIXTH/,
      /TKT-2026-06-177/,
    ]);
    await expect(brief.getByRole("button", { name: /TKT-FOURTH/ })).toHaveCount(0);

    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await brief.getByRole("button", { name: "Salin bahan coaching" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("TKT-SIXTH");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("TKT-2026-06-177");
    expect(copied).not.toContain("TKT-FOURTH");

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect(tickets).toHaveCount(5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      for (const ticket of await tickets.all()) {
        expect(await ticket.evaluate((el) => (el as HTMLElement).offsetHeight))
          .toBeGreaterThanOrEqual(44);
      }
      await brief.screenshot({ path: testInfo.outputPath(`coaching-five-${width}.png`) });
    }
    await tickets.filter({ hasText: "TKT-SIXTH" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("tabpanel", { name: "Temuan" })
        .getByRole("region", { name: "Tiket TKT-SIXTH", exact: true }),
    ).toBeFocused();
    expect(audit.mockedApi).toContain("agent-detail");
    expect(audit.blockedApi).toEqual([]);
    expect(audit.blockedExternal).toEqual([]);
  });

  test("klik tiket pengurang membuka tab Temuan pada grup tiket itu", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const tickets = page
      .getByRole("tabpanel", { name: "Ringkasan" })
      .getByRole("region", { name: "Tiket pengurang skor terbesar" });

    await tickets.getByRole("button", { name: /TKT-2026-06-142/ }).click();

    await expect(page.getByRole("tab", { name: "Temuan" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const temuan = page.getByRole("tabpanel", { name: "Temuan" });
    const group = temuan.getByRole("region", { name: "Tiket TKT-2026-06-142" });
    await expect(group).toBeVisible();
    await expect(group).toBeFocused();
    await expect(
      group.getByText("Verifikasi Identitas", { exact: true }),
    ).toBeVisible();
    await expect(group).toBeInViewport();
  });

  test("sidebar ringkas: dua peringkat, forecast sebaris, tanpa catatan peringkat", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const aside = sidebar(page);
    const sameRow = async (label: Locator, value: Locator) => {
      const a = await box(label);
      const b = await box(value);
      expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThanOrEqual(4);
      expect(b.x).toBeGreaterThan(a.x + a.width);
    };
    const combined = aside.getByRole("group", { name: "Tim Gabungan: peringkat 7" });
    await sameRow(combined.getByText("Peringkat tim gabungan"), combined.getByText("7 dari 42"));
    const leader = aside.getByRole("group", { name: "Tim Leader: peringkat 3" });
    await sameRow(leader.getByText("Peringkat Tim Leader Andika"), leader.getByText("3 dari 12"));
    const forecast = aside.getByRole("group", { name: "Forecast: Memburuk" });
    await sameRow(forecast.getByText("Forecast 3 bulan"), forecast.getByText("Memburuk", { exact: true }));
    // Catatan dasar peringkat sudah dihapus dari sidebar.
    await expect(aside.getByText(/Semakin tinggi peringkat/)).toHaveCount(0);
    await expect(aside.getByRole("button", { name: "Cara membaca peringkat" })).toHaveCount(0);
  });

  test(
    "HP: durasi yang belum diisi ditulis sekali per tiket di tab Temuan",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await openRichDetail(page, { width: 390, height: 844 });
      await page.getByRole("tab", { name: "Temuan" }).click();
      const panel = page.getByRole("tabpanel", { name: "Temuan" });
      await panel.getByRole("button", { name: /Juni 2026/ }).click();
      const ticket = panel.getByRole("region", {
        name: "Tiket TKT-2026-06-118",
      });
      await expect(ticket.getByRole("article")).toHaveCount(2);
      await expect(ticket.getByText(/belum diisi/i)).toHaveCount(1);
      await expect(
        ticket.getByText("2 temuan · durasi panggilan belum diisi"),
      ).toBeVisible();
      await expect(ticket.getByText("No. tiket")).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath("temuan-hp.png") });
    },
  );

  test("tab Temuan menyebut jumlah temuan; Bulan dan Cari menyaring daftar", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const tab = page.getByRole("tab", { name: "Temuan" });
    await expect(tab).toHaveAccessibleName("Temuan 8");
    await tab.click();
    const panel = page.getByRole("tabpanel", { name: "Temuan" });

    // Bulan: hanya bulan yang punya temuan, plus Semua bulan.
    await page.getByRole("combobox", { name: "Bulan temuan" }).click();
    await expect(page.getByRole("option")).toHaveText([
      "Semua bulan",
      "Juni",
      "Mei",
      "Maret",
    ]);
    await page.getByRole("option", { name: "Mei", exact: true }).click();
    await expect(panel.getByText("Juni 2026")).toHaveCount(0);
    await expect(panel.getByText(/Mei 2026/).first()).toBeVisible();

    // Cari: nomor tiket atau parameter, tanpa membedakan huruf besar.
    await page.getByRole("combobox", { name: "Bulan temuan" }).click();
    await page.getByRole("option", { name: "Semua bulan", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Cari temuan" });
    await expect(search).toHaveAttribute("placeholder", "No. tiket atau parameter");
    await search.fill("tkt-2026-03");
    await expect(panel.getByText(/Maret 2026/).first()).toBeVisible();
    await expect(panel.getByText("Juni 2026")).toHaveCount(0);
    await search.fill("tidak ada yang cocok");
    await expect(panel.getByText("Tidak ada temuan yang cocok")).toBeVisible();
    // Jumlah di tab tetap total cakupan, bukan hasil saring.
    await expect(tab).toHaveAccessibleName("Temuan 8");
  });

  test("tab aktif masuk ke alamat dan bertahan setelah muat ulang", async ({
    page,
  }) => {
    await openRichDetail(page, { width: 1440, height: 1000 });
    const temuan = page.getByRole("tab", { name: "Temuan" });
    await temuan.click();
    await expect(page).toHaveURL(/[?&]tab=temuan\b/);

    await page.reload();
    await expect(page.getByRole("tab", { name: "Temuan" })).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 20000 },
    );

    await page.getByRole("tab", { name: "Ringkasan" }).click();
    await expect(page).not.toHaveURL(/[?&]tab=/);
  });

  test("mobile: kepala ringkas (foto 80, aksi ikon sebaris, tiga angka), tahun dan layanan di atas tab, tanpa scroll horizontal", async ({
    page,
  }, testInfo) => {
    await openRichDetail(page, { width: 390, height: 900 });
    const aside = sidebar(page);

    const avatar = await box(aside.locator("[data-slot=avatar]"));
    const name = await box(aside.getByRole("heading", { level: 1 }));
    expect(avatar.width).toBeGreaterThanOrEqual(72);
    expect(avatar.width).toBeLessThanOrEqual(84);
    expect(name.x).toBeGreaterThan(avatar.x + avatar.width);

    // Aksi jadi tombol ikon sebaris dengan tombol kembali, di atas foto.
    const back = await box(aside.getByLabel("Kembali ke daftar agen"));
    for (const action of ["Input audit", "Unduh laporan", "Muat ulang profil agen"]) {
      const b = await box(aside.getByRole("button", { name: action, exact: true }));
      expect(Math.abs(b.y - back.y), action).toBeLessThanOrEqual(2);
      expect(b.width, action).toBeLessThanOrEqual(48);
      expect(b.y + b.height, action).toBeLessThanOrEqual(avatar.y);
    }

    // Tiga angka ringkas: skor terbaru, peringkat tim gabungan, forecast.
    const stats = aside.getByTestId("agent-stat-strip");
    await expect(stats).toBeVisible();
    await expect(stats.getByRole("term")).toHaveText(["Skor Jun", "Peringkat", "Forecast"]);
    await expect(stats.getByText("84,1%", { exact: true })).toBeVisible();
    await expect(stats.getByText("7/42", { exact: true })).toBeVisible();
    await expect(stats.getByText("Memburuk", { exact: true })).toBeVisible();
    // Angka besar Forecast berisi statusnya, bukan teks tetap "3 bln"
    // (review desain 12 Des, temuan 8); horizon pindah ke teks kecil.
    await expect(stats.getByRole("definition").nth(4)).toHaveText("Memburuk");
    await expect(stats.getByText("3 bln ke depan", { exact: true })).toBeVisible();
    const statsBox = await box(stats);
    expect(statsBox.y).toBeGreaterThan(avatar.y + avatar.height - 1);
    expect(statsBox.height).toBeLessThanOrEqual(96);
    await aside.screenshot({ path: testInfo.outputPath("agent-header-390.png") });

    const asideBox = await box(aside);
    const tablist = await box(
      page.getByRole("tablist", { name: "Bagian profil agen" }),
    );
    expect(tablist.y).toBeGreaterThan(asideBox.y + asideBox.height - 1);

    const year = await box(page.getByRole("combobox", { name: "Tahun audit" }));
    const service = await box(
      page.getByRole("combobox", { name: "Pilihan layanan audit" }),
    );
    expect(Math.abs(year.y - service.y)).toBeLessThanOrEqual(2);
    expect(year.y + year.height).toBeLessThanOrEqual(tablist.y);

    // Skor, peringkat tim gabungan, dan forecast sudah ada di kotak atas, jadi
    // Ringkasan hanya menambah peringkat tim leader.
    const position = page
      .getByRole("tabpanel", { name: "Ringkasan" })
      .getByRole("region", { name: "Posisi agen" });
    await expect(
      position.getByRole("group", { name: "Tim Leader: peringkat 3" }),
    ).toBeVisible();
    await expect(position.getByRole("group")).toHaveCount(1);

    const overflow = await page.evaluate(() => {
      const main = document.querySelector("main") ?? document.body;
      return Array.from(main.querySelectorAll<HTMLElement>("*"))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0) return false;
          // Strip yang memang scroll horizontal (tab) dikecualikan.
          if (el.closest("[data-scroll-x]")) return false;
          return r.right > window.innerWidth + 1;
        })
        .map((el) => el.tagName + "." + el.className.toString().slice(0, 60));
    });
    expect(overflow).toEqual([]);
  });
});
