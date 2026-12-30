import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { SIDAK_HOME_MOCKS } from "./helpers/sidakHomeFixture";
import { settleFiniteAnimations } from "./helpers/settleAnimations";

/**
 * Shell ponsel hasil redesign mobile (`plans/markdown/mobile-redesign.md`,
 * tahap 1) — hermetic, 390x844.
 *
 * - Tab bawah setinggi ≥ 56px, tab aktif `aria-current="page"`, tombol
 *   terakhir "Menu".
 * - Menu layar penuh: judul "Menu", cari halaman, tautan akun, tema, Keluar.
 * - Header ponsel tanpa ikon menu kiri; avatar membuka Menu.
 * - Halaman SIDAK punya strip tab sub-halaman.
 */

const EMPTY_TREND = {
  labels: [],
  totalData: [],
  serviceData: {},
  activeServices: [],
  serviceSummary: {},
  totalSummary: { totalDefects: 0, auditedAgents: 0, activeServiceCount: 0 },
};

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/sidak/dashboard/available-years",
    body: { success: true, data: [2026] },
  },
  {
    method: "GET",
    path: "/api/v1/sidak/dashboard/trend",
    body: { success: true, data: EMPTY_TREND },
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
  ...PROFILER_MOCKS,
  ...SIDAK_HOME_MOCKS,
];

test.describe("shell ponsel (redesign mobile)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test("tab bawah: tinggi, tab aktif, tombol Menu", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });
    const tabBar = page.getByRole("navigation", { name: "Navigasi utama" });
    const menuButton = tabBar.getByRole("button", { name: "Menu" });
    await expect(menuButton).toBeVisible({ timeout: 20000 });
    await expect(tabBar.getByRole("button", { name: "Lainnya" })).toHaveCount(0);
    await expect(
      tabBar.getByRole("link", { name: /Beranda/ }),
    ).toHaveAttribute("aria-current", "page");
    const box = await tabBar.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    expectHermetic(audit);
  });

  test("header ponsel: tanpa ikon menu kiri, avatar membuka Menu", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });
    const header = page.locator("header").first();
    const opener = header.getByRole("button", { name: "Buka menu navigasi" });
    await expect(opener).toBeVisible({ timeout: 20000 });
    const openerBox = await opener.boundingBox();
    // Avatar ada di sisi kanan header, bukan ikon di kiri.
    expect(openerBox?.x ?? 0).toBeGreaterThan(300);
    await opener.click();
    const menu = page.getByRole("dialog", { name: "Menu navigasi" });
    await expect(menu.getByRole("heading", { name: "Menu" })).toBeVisible();
    expectHermetic(audit);
  });

  test("Menu layar penuh: cari, akun, tema, keluar", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });
    await page
      .getByRole("navigation", { name: "Navigasi utama" })
      .getByRole("button", { name: "Menu" })
      .click({ timeout: 20000 });
    const menu = page.getByRole("dialog", { name: "Menu navigasi" });
    await expect(menu).toBeVisible();
    await settleFiniteAnimations(page);
    const menuBox = await menu.boundingBox();
    expect(menuBox?.height ?? 0).toBeGreaterThanOrEqual(800);

    await expect(
      menu.getByRole("link", { name: "KETIK", exact: true }),
    ).toHaveAccessibleDescription("Simulasi chat");
    await expect(
      menu.getByRole("link", { name: "Ruang nonton", exact: true }),
    ).toHaveAccessibleDescription("Tonton latihan");
    await expect(menu.getByRole("link", { name: /Pengaturan akun/ })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Keluar" })).toBeVisible();
    const light = menu.getByRole("button", { name: "Terang" });
    const dark = menu.getByRole("button", { name: "Gelap" });
    await expect(light).toBeVisible();
    await dark.click();
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await light.click();
    await page.screenshot({ path: testInfo.outputPath("menu-390.png") });

    const search = menu.getByRole("searchbox", { name: "Cari halaman" });
    await search.fill("rank");
    await expect(menu.getByRole("link", { name: "Ranking" })).toBeVisible();
    await expect(
      menu.getByRole("link", { name: "KETIK", exact: true }),
    ).toHaveCount(0);
    await search.fill("zzzz");
    await expect(menu.getByText("Tidak ada halaman yang cocok")).toBeVisible();

    await search.fill("rank");
    await menu.getByRole("link", { name: "Ranking" }).click();
    await expect(page).toHaveURL(/\/sidak\/ranking/);
    await expect(menu).toBeHidden();
    expectHermetic(audit);
  });

  test("SIDAK: strip tab sub-halaman di ponsel", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: MOCKS,
    });
    const strip = page.getByRole("navigation", { name: "Halaman SIDAK" });
    await expect(strip).toBeVisible({ timeout: 20000 });
    await expect(
      strip.getByRole("link", { name: "Dashboard" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(strip.getByRole("link", { name: "Ranking" })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("sidak-tabs-390.png") });

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(strip).toBeHidden();
    expectHermetic(audit);
  });

  // Temuan review desain PR #178–#185 (12 Des).
  test("review desain: target 44px, aria-expanded, safe area, umpan balik tekan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });
    // viewport-fit=cover membuat env(safe-area-inset-*) terisi di HP berponi.
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /viewport-fit=cover/,
    );

    const tabBar = page.getByRole("navigation", { name: "Navigasi utama" });
    const menuButton = tabBar.getByRole("button", { name: "Menu" });
    await expect(menuButton).toBeVisible({ timeout: 20000 });
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    // Sorotan biru bawaan diganti umpan balik tekan sendiri.
    expect(
      await menuButton.evaluate(
        (el) =>
          getComputedStyle(el).getPropertyValue("-webkit-tap-highlight-color"),
      ),
    ).toBe("rgba(0, 0, 0, 0)");

    await menuButton.click();
    const menu = page.getByRole("dialog", { name: "Menu navigasi" });
    await expect(menu).toBeVisible();
    // Menu adalah dialog modal: Base UI memberi aria-hidden pada isi di
    // luarnya, jadi tombol tidak terjangkau lewat role selama Menu terbuka.
    // Atributnya dibaca lewat CSS, lalu dicek lagi lewat role setelah ditutup.
    await expect(
      page.locator('nav[aria-label="Navigasi utama"] button', {
        hasText: "Menu",
      }),
    ).toHaveAttribute("aria-expanded", "true");

    // Chip halaman SIDAK di Menu setinggi minimal 44px. Ukur setelah drawer
    // selesai bergeser masuk: selama transform berjalan, tinggi terukur bisa
    // 43.9999 karena pembulatan, bukan karena chip kurang tinggi.
    await menu.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    const chips = menu.locator(".menu-chip");
    expect(await chips.count()).toBeGreaterThan(0);
    for (const height of await chips.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    )) {
      expect(height).toBeGreaterThanOrEqual(44);
    }

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expectHermetic(audit);
  });

  test("review desain: tab aktif tidak mengubah tebal huruf", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: MOCKS,
    });
    const strip = page.getByRole("navigation", { name: "Halaman SIDAK" });
    await expect(strip).toBeVisible({ timeout: 20000 });

    const weights = (scope: ReturnType<typeof page.getByRole>) =>
      scope.getByRole("link").evaluateAll((els) =>
        els.map((el) => {
          const label = el.querySelector(":scope > span:last-child") ?? el;
          return getComputedStyle(label).fontWeight;
        }),
      );
    // Strip tab SIDAK: tab aktif dan tidak aktif sama tebal, jadi lebar tab
    // tidak berubah saat berpindah halaman.
    expect(new Set(await weights(strip)).size).toBe(1);
    // Tab bawah juga sama tebal.
    const tabBar = page.getByRole("navigation", { name: "Navigasi utama" });
    expect(new Set(await weights(tabBar)).size).toBe(1);
    expectHermetic(audit);
  });

  test("review desain: strip tab SIDAK memudar di tepi yang masih berisi tab", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: MOCKS,
    });
    const strip = page.getByRole("navigation", { name: "Halaman SIDAK" });
    await expect(strip).toBeVisible({ timeout: 20000 });
    const list = strip.locator('[data-scroll-x="sidak-pages"]');
    expect(
      await list.evaluate((el) => el.scrollWidth > el.clientWidth),
    ).toBe(true);

    await expect(strip.getByTestId("sidak-tabs-fade-start")).toHaveCount(0);
    await expect(strip.getByTestId("sidak-tabs-fade-end")).toBeVisible();
    expect(
      await list.evaluate((el) => getComputedStyle(el).scrollSnapType),
    ).toContain("x");

    await list.evaluate((el) => {
      el.style.scrollSnapType = "none";
      el.scrollLeft = el.scrollWidth;
    });
    await expect(strip.getByTestId("sidak-tabs-fade-start")).toBeVisible();
    await expect(strip.getByTestId("sidak-tabs-fade-end")).toHaveCount(0);
    expectHermetic(audit);
  });
});
