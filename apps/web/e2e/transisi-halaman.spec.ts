import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  KETIK_EXPECTED_ASSET_HOSTS,
  ketikMocks,
} from "./helpers/ketikFlowHarness";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { SIDAK_HOME_MOCKS } from "./helpers/sidakHomeFixture";

/**
 * Transisi antar halaman (rencana `plans/markdown/transisi-halaman.md`).
 *
 * Kontrak:
 * - Isi halaman baru memudar masuk (0.18s, naik 6px) saat path berganti,
 *   di HP dan desktop, tanpa memuat ulang halaman (Web Animations API pada
 *   elemen teratas halaman di `#konten-halaman`, bukan `key` yang me-mount
 *   ulang dan tanpa pembungkus tambahan yang mengubah tata letak).
 * - Tab bawah HP punya satu penanda (`.mobile-tab-indicator`) yang bergeser
 *   ke tab aktif (0.28s, `--ease-sheet`); ikon tab tidak lagi punya latar
 *   sendiri. Menu samping desktop punya padanannya
 *   (`.sidebar-active-indicator`), yang bergeser ke item aktif.
 * - Saat halaman baru masih dimuat, garis tipis `.page-load-bar` muncul di
 *   bawah header setelah jeda 0.15s, lalu hilang begitu halaman tampil.
 * - Halaman yang dibuka pertama kali menampilkan kerangka (`role=status`,
 *   "Memuat halaman") yang muncul setelah 0.15s, bukan ikon berputar.
 * - `prefers-reduced-motion: reduce`: tidak ada animasi masuk, penanda tab
 *   pindah tanpa transisi.
 * Semua `/api` di-mock.
 */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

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
  {
    method: "POST",
    path: "/api/v1/sidak/dashboard/forecast",
    body: { success: true, data: { status: "missing", snapshot: null } },
  },
  ...PROFILER_MOCKS,
  ...SIDAK_HOME_MOCKS,
];

type PageEnterCall = { duration: number; easing: string };

/** Catat setiap animasi masuk halaman (`Element.animate` pada isi `#konten-halaman`). */
async function recordPageEnter(page: Page) {
  await page.addInitScript(() => {
    const calls: { duration: number; easing: string }[] = [];
    (window as unknown as { __pageEnter: typeof calls }).__pageEnter = calls;
    const original = Element.prototype.animate;
    Element.prototype.animate = function animate(
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions,
    ) {
      if (this.parentElement?.id === "konten-halaman") {
        const opts =
          typeof options === "number" ? { duration: options } : options;
        calls.push({
          duration: Number(opts?.duration ?? 0),
          easing: String(opts?.easing ?? ""),
        });
      }
      return original.call(this, keyframes, options);
    };
  });
}

function pageEnterCalls(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { __pageEnter: PageEnterCall[] }).__pageEnter
        .length,
  );
}

function tabBar(page: Page) {
  return page.getByRole("navigation", { name: "Navigasi utama" });
}

/** Jarak horizontal pusat penanda ke pusat ikon tab aktif. */
async function indicatorOffset(page: Page) {
  const bar = tabBar(page);
  const pill = bar.locator(".mobile-tab-indicator-pill");
  const icon = bar.locator('a[aria-current="page"] .mobile-tab-icon');
  const [pillBox, iconBox] = await Promise.all([
    pill.boundingBox(),
    icon.boundingBox(),
  ]);
  if (!pillBox || !iconBox) return Number.POSITIVE_INFINITY;
  return Math.abs(
    pillBox.x + pillBox.width / 2 - (iconBox.x + iconBox.width / 2),
  );
}

/** Selisih posisi dan ukuran penanda menu samping terhadap item aktif. */
async function sidebarIndicatorOffset(page: Page) {
  const nav = page.locator("aside nav");
  const [marker, active] = await Promise.all([
    nav.locator(".sidebar-active-indicator").boundingBox(),
    nav
      .locator('.nav-item[aria-current="page"], .nav-item[data-current]')
      .first()
      .boundingBox(),
  ]);
  if (!marker || !active) return Number.POSITIVE_INFINITY;
  return Math.max(
    Math.abs(marker.x - active.x),
    Math.abs(marker.y - active.y),
    Math.abs(marker.width - active.width),
    Math.abs(marker.height - active.height),
  );
}

/**
 * Tunggu halaman yang sedang dibuka selesai dimuat (judul halaman tampil,
 * kerangka hilang) sebelum pindah halaman. Kalau tes pindah saat halaman
 * lama masih memuat modulnya, isi halaman lama yang baru tiba bisa dikira
 * isi halaman baru, dan yang diuji bukan lagi transisi dari halaman yang
 * sudah tampil.
 */
async function expectPageShown(page: Page) {
  const content = page.locator("#konten-halaman");
  await expect(content.getByRole("heading", { level: 1 }).first()).toBeVisible({
    timeout: 20000,
  });
  await expect(content.locator(".page-skeleton")).toHaveCount(0);
}

test.describe("transisi antar halaman", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("HP: isi halaman memudar masuk dan penanda tab bergeser", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await recordPageEnter(page);
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });

    const bar = tabBar(page);
    await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible({
      timeout: 20000,
    });

    // Satu penanda untuk semua tab, sejajar dengan ikon Beranda.
    const indicator = bar.locator(".mobile-tab-indicator");
    await expect(indicator).toHaveCount(1);
    await expect.poll(() => indicatorOffset(page)).toBeLessThan(2);
    const motion = await indicator.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        duration: style.transitionDuration,
        property: style.transitionProperty,
      };
    });
    expect(motion.duration).toBe("0.28s");
    expect(motion.property).toContain("transform");
    // Ikon tab aktif tidak lagi punya latar sendiri.
    expect(
      await bar
        .locator('a[aria-current="page"] .mobile-tab-icon')
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");

    const before = await pageEnterCalls(page);
    await bar.getByRole("link", { name: /SIDAK/ }).click();
    await page.waitForURL(/\/sidak\/dashboard/);
    await expect(bar.getByRole("link", { name: /SIDAK/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Penanda bergeser ke tab SIDAK.
    await expect.poll(() => indicatorOffset(page)).toBeLessThan(2);

    // Isi halaman baru memudar masuk, 180 ms.
    await expect.poll(() => pageEnterCalls(page)).toBeGreaterThan(before);
    const last = await page.evaluate(() => {
      const calls = (window as unknown as { __pageEnter: PageEnterCall[] })
        .__pageEnter;
      return calls[calls.length - 1];
    });
    expect(last.duration).toBe(180);
    expectHermetic(audit);
  });

  test("desktop: isi halaman juga memudar masuk", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await recordPageEnter(page);
    const audit = await openHermeticShell(page, {
      path: "/sidak/dashboard",
      apiMocks: MOCKS,
    });
    const home = page
      .locator("aside nav")
      .getByRole("link", { name: /^Beranda/ })
      .first();
    await expect(home).toBeVisible({ timeout: 20000 });

    // Satu penanda di menu samping, di belakang item SIDAK yang aktif.
    const marker = page.locator("aside nav .sidebar-active-indicator");
    await expect(marker).toHaveCount(1);
    await expect(marker).toBeVisible();
    await expect.poll(() => sidebarIndicatorOffset(page)).toBeLessThan(2);
    await expect
      .poll(() =>
        marker.evaluate((el) => getComputedStyle(el).transitionDuration),
      )
      .toContain("0.28s");
    const startY = (await marker.boundingBox())?.y ?? 0;
    await expectPageShown(page);

    const before = await pageEnterCalls(page);
    await home.click();
    await page.waitForURL((url) => url.pathname === "/dashboard");
    await expect.poll(() => pageEnterCalls(page)).toBeGreaterThan(before);

    // Penanda bergeser ke Beranda (di atas SIDAK).
    await expect.poll(() => sidebarIndicatorOffset(page)).toBeLessThan(2);
    expect((await marker.boundingBox())?.y ?? 0).toBeLessThan(startY);
    expectHermetic(audit);
  });

  test("garis tipis saat halaman baru masih dimuat", async ({ page }) => {
    await page.setViewportSize(PHONE);
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
    });
    const bar = tabBar(page);
    await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible({
      timeout: 20000,
    });
    await expectPageShown(page);

    // Tahan modul halaman SIDAK supaya halaman baru belum siap.
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.route(
      /\/src\/routes\/sidak\/(index|dashboard)\.tsx(\.js)?(\?|$)/,
      async (route) => {
        held += 1;
        await gate;
        await route.fallback();
      },
    );

    await bar.getByRole("link", { name: /SIDAK/ }).click();
    const loadBar = page.locator(".page-load-bar");
    await expect(loadBar).toHaveCount(1, { timeout: 10000 });
    expect(held).toBeGreaterThan(0);
    // Muncul setelah jeda 150 ms, supaya pindah halaman yang cepat tidak berkedip.
    expect(
      await loadBar.evaluate((el) => getComputedStyle(el).animationDelay),
    ).toContain("0.15s");

    release();
    await page.waitForURL(/\/sidak\/dashboard/);
    await expect(
      page.getByRole("navigation", { name: "Halaman SIDAK" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(loadBar).toHaveCount(0);
    expectHermetic(audit);
  });

  test("garis tipis tetap tampil saat pindah lagi sebelum halaman pertama selesai dimuat", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: [...MOCKS, ...ketikMocks([])],
      expectedThirdPartyHosts: KETIK_EXPECTED_ASSET_HOSTS,
    });
    const bar = tabBar(page);
    await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible({
      timeout: 20000,
    });
    await expectPageShown(page);

    // Catat setiap kali garis tipis hilang, beserta apakah halaman KETIK
    // sudah tampil saat itu.
    await page.evaluate(() => {
      const log: { path: string; ketikShown: boolean }[] = [];
      (window as unknown as { __barHidden: typeof log }).__barHidden = log;
      let shown = Boolean(document.querySelector(".page-load-bar"));
      new MutationObserver(() => {
        const now = Boolean(document.querySelector(".page-load-bar"));
        if (shown && !now) {
          log.push({
            path: location.pathname,
            ketikShown: Boolean(
              document.querySelector(`nav[aria-label="Menu KETIK"]`),
            ),
          });
        }
        shown = now;
      }).observe(document.body, { childList: true, subtree: true });
    });

    // Tahan modul SIDAK dan modul KETIK, supaya ketuk kedua terjadi saat
    // halaman pertama belum siap, lalu lepas SIDAK lebih dulu.
    let releaseSidak = () => {};
    const sidakGate = new Promise<void>((resolve) => {
      releaseSidak = resolve;
    });
    let releaseKetik = () => {};
    const ketikGate = new Promise<void>((resolve) => {
      releaseKetik = resolve;
    });
    const sidakModule =
      /\/src\/routes\/sidak\/(index|dashboard)\.tsx(\.js)?(\?|$)/;
    let heldSidak = 0;
    let doneSidak = 0;
    let heldKetik = 0;
    page.on("requestfinished", (request) => {
      if (sidakModule.test(request.url())) doneSidak += 1;
    });
    await page.route(sidakModule, async (route) => {
      heldSidak += 1;
      await sidakGate;
      await route.fallback();
    });
    await page.route(
      /\/src\/routes\/ketik\/index\.tsx(\.js)?(\?|$)/,
      async (route) => {
        heldKetik += 1;
        await ketikGate;
        await route.fallback();
      },
    );

    const loadBar = page.locator(".page-load-bar");
    await bar.getByRole("link", { name: /SIDAK/ }).click();
    await expect(loadBar).toHaveCount(1, { timeout: 10000 });
    await bar.getByRole("link", { name: /KETIK/ }).click();
    await page.waitForURL((url) => url.pathname === "/ketik");
    await expect.poll(() => heldKetik).toBeGreaterThan(0);
    expect(heldSidak).toBeGreaterThan(0);

    // Modul SIDAK tiba belakangan, saat halaman tujuan (KETIK) masih dimuat.
    releaseSidak();
    await expect.poll(() => doneSidak).toBe(heldSidak);
    await expect(loadBar).toHaveCount(1);

    // Baru setelah itu KETIK tiba. Garis tipis hanya boleh hilang setelah
    // halaman KETIK tampil.
    releaseKetik();
    await expect(
      page.getByRole("navigation", { name: "Menu KETIK" }),
    ).toBeVisible({
      timeout: 20000,
    });
    await expect(loadBar).toHaveCount(0);
    const hidden = await page.evaluate(
      () =>
        (
          window as unknown as {
            __barHidden: { path: string; ketikShown: boolean }[];
          }
        ).__barHidden,
    );
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden).toEqual(
      hidden.map(() => ({ path: "/ketik", ketikShown: true })),
    );
    expectHermetic(audit);
  });

  test("kerangka, bukan ikon berputar, saat halaman pertama dimuat", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: MOCKS,
      beforeNavigate: async (p) => {
        await p.route(
          /\/src\/routes\/dashboard\.tsx(\.js)?(\?|$)/,
          async (route) => {
            await gate;
            await route.fallback();
          },
        );
      },
    });

    const skeleton = page.getByRole("status", { name: "Memuat halaman" });
    await expect(skeleton).toBeVisible({ timeout: 20000 });
    expect(
      await skeleton.evaluate((el) => getComputedStyle(el).animationDelay),
    ).toContain("0.15s");
    await expect(page.locator("#konten-halaman .animate-spin")).toHaveCount(0);

    release();
    await expect(skeleton).toHaveCount(0, { timeout: 20000 });
    expectHermetic(audit);
  });

  test.describe("prefers-reduced-motion: reduce", () => {
    test.use({ reducedMotion: "reduce" });

    test("tanpa animasi masuk, penanda pindah tanpa transisi", async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await recordPageEnter(page);
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: MOCKS,
      });
      const bar = tabBar(page);
      await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible({
        timeout: 20000,
      });
      const indicator = bar.locator(".mobile-tab-indicator");
      await expect(indicator).toHaveCount(1);
      expect(
        await indicator.evaluate(
          (el) => getComputedStyle(el).transitionDuration,
        ),
      ).toBe("0s");

      await bar.getByRole("link", { name: /SIDAK/ }).click();
      await page.waitForURL(/\/sidak\/dashboard/);
      await expect(
        page.getByRole("navigation", { name: "Halaman SIDAK" }),
      ).toBeVisible({ timeout: 20000 });
      await expect.poll(() => indicatorOffset(page)).toBeLessThan(2);
      expect(await pageEnterCalls(page)).toBe(0);
      expectHermetic(audit);
    });

    test("desktop: penanda menu samping pindah tanpa transisi", async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: MOCKS,
      });
      const marker = page.locator("aside nav .sidebar-active-indicator");
      await expect(marker).toBeVisible({ timeout: 20000 });
      await expect.poll(() => sidebarIndicatorOffset(page)).toBeLessThan(2);
      expect(
        await marker.evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toBe("0s");
      expectHermetic(audit);
    });
  });
});
