import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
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

// DIAG SEMENTARA
async function diagInit(page: Page) {
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __diag: string[] }).__diag = log;
    const t0 = performance.now();
    const note = (m: string) =>
      log.push(
        `${Math.round(performance.now() - t0)} ${location.pathname} ${m}`,
      );
    const start = () => {
      new MutationObserver((records) => {
        for (const r of records) {
          for (const n of Array.from(r.addedNodes)) {
            if (!(n instanceof HTMLElement)) continue;
            if (n.matches(".page-load-bar")) note("bar+");
            if (n.parentElement?.id === "konten-halaman")
              note(`child+ ${n.tagName}.${n.className.slice(0, 40)}`);
          }
          for (const n of Array.from(r.removedNodes)) {
            if (!(n instanceof HTMLElement)) continue;
            if (n.matches(".page-load-bar")) note("bar-");
            if ((r.target as HTMLElement).id === "konten-halaman")
              note(`child- ${n.tagName}.${n.className.slice(0, 40)}`);
          }
          if (
            r.type === "attributes" &&
            (r.target as HTMLElement).matches?.(".nav-item")
          )
            note(
              `nav ${(r.target as HTMLElement).textContent?.slice(0, 12)} ${r.attributeName} ${r.oldValue} -> ${(r.target as HTMLElement).getAttribute(r.attributeName!)} href=${location.href}`,
            );
        }
      }).observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeOldValue: true,
        attributeFilter: [
          "aria-current",
          "data-current",
          "data-status",
          "href",
        ],
      });
    };
    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start);
  });
}
async function diagDump(page: Page, label: string) {
  const data = await page.evaluate(() => {
    const nav = document.querySelector("aside nav") as HTMLElement | null;
    const marker = nav?.querySelector(
      ".sidebar-active-indicator",
    ) as HTMLElement | null;
    const actives = Array.from(
      nav?.querySelectorAll<HTMLElement>(
        '.nav-item[aria-current="page"], .nav-item[data-current]',
      ) ?? [],
    ).map((el) => ({
      text: el.textContent?.slice(0, 20),
      rect: el.getBoundingClientRect().toJSON(),
    }));
    return {
      url: location.href,
      beranda: Array.from(nav?.querySelectorAll("a.nav-item") ?? [])
        .slice(0, 3)
        .map((a) => a.outerHTML.slice(0, 300)),
      log: (window as unknown as { __diag?: string[] }).__diag?.slice(-60),
      marker: marker
        ? {
            hidden: marker.hidden,
            style: marker.getAttribute("style"),
            rect: marker.getBoundingClientRect().toJSON(),
            ready: marker.hasAttribute("data-ready"),
          }
        : null,
      nav: nav
        ? {
            scrollTop: nav.scrollTop,
            rect: nav.getBoundingClientRect().toJSON(),
          }
        : null,
      actives,
      kids: Array.from(
        document.getElementById("konten-halaman")?.children ?? [],
      ).map(
        (c) =>
          `${c.tagName}.${(c as HTMLElement).className.slice(0, 40)} display=${(c as HTMLElement).style.display}`,
      ),
    };
  });
  console.log(`DIAG ${label} ${JSON.stringify(data)}`);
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
    await diagInit(page);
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
    try {
      await expect.poll(() => sidebarIndicatorOffset(page)).toBeLessThan(2);
    } catch (e) {
      await diagDump(page, "sidebar");
      throw e;
    }
    expect((await marker.boundingBox())?.y ?? 0).toBeLessThan(startY);
    expectHermetic(audit);
  });

  test("garis tipis saat halaman baru masih dimuat", async ({ page }) => {
    await diagInit(page);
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
      /\/src\/routes\/sidak\/(index|dashboard)\.tsx(\?|$)/,
      async (route) => {
        held += 1;
        await gate;
        await route.fallback();
      },
    );

    await bar.getByRole("link", { name: /SIDAK/ }).click();
    const loadBar = page.locator(".page-load-bar");
    try {
      await expect(loadBar).toHaveCount(1, { timeout: 10000 });
    } catch (e) {
      console.log(`DIAG held=${held}`);
      await diagDump(page, "loadbar");
      throw e;
    }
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
        await p.route(/\/src\/routes\/dashboard\.tsx(\?|$)/, async (route) => {
          await gate;
          await route.fallback();
        });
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
