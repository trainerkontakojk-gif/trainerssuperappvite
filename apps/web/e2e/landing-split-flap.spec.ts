import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Landing publik split-flap (hermetic, mode tamu).
 *
 * Hero hanya berisi wordmark pada papan split-flap; papan lain (kode modul,
 * footer) mendarat saat terlihat; langkah modul menggerakkan panggung contoh.
 * Papan merender karakter lewat `data-ch`, jadi spec membaca atribut itu.
 */

const MODULES = ["ketik", "pdkt", "telefun", "ktp", "sidak", "tna"] as const;

/** Karakter diam papan, baris digabung "|". */
const boardText = (board: Locator) =>
  board.evaluate((element) =>
    [...element.querySelectorAll(".flap-row")]
      .map((row) =>
        [...row.querySelectorAll<HTMLElement>(".flap")]
          .map((flap) => flap.dataset.ch)
          .join("")
          .trim(),
      )
      .join("|"),
  );

/** Gulir pusat langkah ke garis aktivasi dan tunggu panggung mengikuti. */
async function activateStep(page: Page, name: string) {
  await page.locator(`[data-step="${name}"]`).evaluate((step) => {
    // Diukur dua kali: di mobile panggung baru menempel setelah gulir pertama.
    for (let pass = 0; pass < 2; pass += 1) {
      const stage = document.querySelector(".stage")!.getBoundingClientRect();
      const narrow = matchMedia("(max-width: 900px)").matches;
      const visibleTop = narrow ? stage.bottom : 0;
      const box = step.getBoundingClientRect();
      const middle = visibleTop + (innerHeight - visibleTop) / 2;
      scrollTo({
        top: scrollY + box.top + box.height / 2 - middle,
        behavior: "instant",
      });
    }
  });
  await expect(page.locator(".stage")).toHaveAttribute("data-active", name);
}

async function openGuestLanding(
  page: Page,
  reducedMotion: "reduce" | "no-preference",
  apiMocks: Parameters<typeof openHermeticShell>[1]["apiMocks"] = [],
) {
  await page.emulateMedia({ reducedMotion });
  const audit = await openHermeticShell(page, {
    path: "/",
    auth: false,
    apiMocks,
  });
  console.log("[audit]", formatAudit(audit));
  return audit;
}

test.describe("Landing publik — split-flap", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("@hp baris modul tanpa panah menuju nama lengkap dan contoh yang sesuai", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");
    const rows = page.locator(".departures a");
    await expect(rows).toHaveCount(MODULES.length);
    await expect(rows.locator("svg")).toHaveCount(0);
    for (const name of MODULES) {
      const link = page.locator(`.departures a[href="#modul-${name}"]`);
      const fullName = await link.locator(".dep-name").innerText();
      await link.click();
      const step = page.locator(`#modul-${name}`);
      await expect(step.locator("h3")).toBeInViewport();
      await expect(step.locator(".step-full")).toHaveText(fullName);
      await expect(
        page.locator(`.stage[data-active="${name}"]`),
      ).toBeInViewport();
    }
    await page.locator(".departures").scrollIntoViewIfNeeded();
    expectHermetic(audit);
  });

  test("hero hanya wordmark: intro melewati nama modul, lalu mendarat; hover mengocok ulang", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const frames: string[] = [];
      (window as unknown as { __frames: string[] }).__frames = frames;
      new MutationObserver((records) => {
        for (const record of records) {
          const target = record.target as HTMLElement;
          if (target.matches?.(".hero .flapboard") && target.dataset.frame)
            frames.push(target.dataset.frame);
        }
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-frame"],
      });
    });
    const audit = await openGuestLanding(page, "no-preference");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Trainers SuperApp",
    );
    const hero = page.locator(".hero");
    await expect(hero.locator("p, h2, button, a:not(.hero-cue)")).toHaveCount(
      0,
    );
    const board = hero.locator(".flapboard");
    await expect(board.locator(".flap")).toHaveCount(16);
    await expect(board).toHaveAttribute("data-state", "idle", {
      timeout: 10000,
    });
    expect(await boardText(board)).toBe("Trainers|SuperApp");
    expect(
      await page.evaluate(
        () => (window as unknown as { __frames: string[] }).__frames,
      ),
    ).toEqual(["modul-1", "modul-2", "modul-3", "wordmark"]);

    await board.hover();
    await expect(board).toHaveAttribute("data-state", "shuffling");
    await expect(board).toHaveAttribute("data-state", "idle", {
      timeout: 10000,
    });
    expect(await boardText(board)).toBe("Trainers|SuperApp");
    expectHermetic(audit);
  });

  test("papan modul dan footer mendarat saat terlihat; langkah dan tautan footer menggerakkan panggung", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "no-preference");

    const departures = page.locator(".departures .flapboard");
    await expect(departures).toHaveCount(6);
    await expect(page.locator(".departures li").last()).toContainText(
      "Training Needs Analysis",
    );
    await departures.first().scrollIntoViewIfNeeded();
    await expect(departures.nth(2)).toHaveAttribute("data-state", "idle", {
      timeout: 10000,
    });
    expect(await boardText(departures.nth(2))).toBe("TELEFUN");

    for (const name of MODULES) await activateStep(page, name);
    await expect(page.locator(".scene.is-on")).toHaveCount(1);
    await expect(page.locator('.scene[data-scene="tna"]')).toHaveClass(/is-on/);

    const footer = page.locator(".site-footer");
    await footer.scrollIntoViewIfNeeded();
    const footerBoard = footer.locator(".flapboard");
    await expect(footerBoard).toHaveAttribute("data-state", "idle", {
      timeout: 10000,
    });
    expect(await boardText(footerBoard)).toBe("Trainers|SuperApp");
    const footerNav = page.getByRole("navigation", { name: "Navigasi footer" });
    await expect(footerNav.getByRole("link")).toHaveCount(7);
    await activateStep(page, "ketik");
    await footerNav.getByRole("link", { name: "TNA", exact: true }).click();
    await expect(page.locator(".stage")).toHaveAttribute("data-active", "tna");
    expectHermetic(audit);
  });

  test("reduced motion: semua papan langsung menampilkan teks akhir", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");

    const hero = page.locator(".hero .flapboard");
    await expect(hero).toHaveAttribute("data-frame", "wordmark");
    await expect(hero).toHaveAttribute("data-state", "idle");
    expect(await boardText(hero)).toBe("Trainers|SuperApp");
    expect(await boardText(page.locator(".departures .flapboard").last())).toBe(
      "TNA",
    );
    expect(await boardText(page.locator(".site-footer .flapboard"))).toBe(
      "Trainers|SuperApp",
    );
    await activateStep(page, "sidak");
    await expect(page.locator(".score-value")).toHaveText("92,4");
    expectHermetic(audit);
  });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    test(`panggung KETIK menampilkan umpan balik utuh di ${viewport.width}×${viewport.height} px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const audit = await openGuestLanding(page, "reduce");
      await page.evaluate(() => document.fonts.ready);
      const scene = page.locator('.scene.is-on[data-scene="ketik"]');
      await scene.evaluate((element) =>
        element.closest(".stage")!.scrollIntoView({ block: "center" }),
      );
      const layout = await scene.evaluate((element) => {
        const stage = element.closest(".stage")!.getBoundingClientRect();
        const feedback = element
          .querySelector(".feedback")!
          .getBoundingClientRect();
        return {
          previewBottom: stage.bottom,
          feedbackBottom: feedback.bottom,
          viewportBottom: innerHeight,
        };
      });

      expect(layout.feedbackBottom).toBeLessThanOrEqual(layout.previewBottom);
      expect(layout.feedbackBottom).toBeLessThanOrEqual(layout.viewportBottom);
      expectHermetic(audit);
    });
  }

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
  ]) {
    test(`tautan footer menampilkan judul modul di ${viewport.width}×${viewport.height} px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const audit = await openGuestLanding(page, "reduce");
      const footer = page.getByRole("navigation", { name: "Navigasi footer" });
      await footer.getByRole("link", { name: "TELEFUN", exact: true }).click();
      await expect(page).toHaveURL(/#modul-telefun$/);

      const heading = page.locator("#modul-telefun h3");
      const headingVisible = await heading.evaluate((element) => {
        const { left, top, width, height, bottom } =
          element.getBoundingClientRect();
        const front = document.elementFromPoint(
          left + width / 2,
          top + height / 2,
        );
        return top >= 0 && bottom <= innerHeight && element.contains(front);
      });

      expect(headingVisible).toBe(true);
      expectHermetic(audit);
    });
  }

  for (const motion of ["reduce", "no-preference"] as const) {
    test(`timer contoh Telefun berhenti dalam lima detik (${motion})`, async ({
      page,
    }) => {
      await page.clock.install();
      const audit = await openGuestLanding(page, motion);
      await activateStep(page, "telefun");
      const clock = page.locator(
        '.scene[data-scene="telefun"] .call-time span',
      );
      const start = await clock.innerText();

      await page.clock.runFor(5000);
      const settled = await clock.innerText();
      await page.clock.runFor(6000);
      await expect(clock).toHaveText(settled);

      if (motion === "reduce") expect(settled).toBe(start);
      else expect(settled).not.toBe(start);
      expectHermetic(audit);
    });
  }

  test("tombol tamu membuka AuthModal mode masuk dan ajukan akses", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");

    await page.getByRole("button", { name: "Masuk ke platform" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Masuk" })).toBeVisible();

    const reopened = await openGuestLanding(page, "reduce");
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Ajukan akses" })
      .click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: "Minta akses baru" }),
    ).toBeVisible();
    expectHermetic(audit);
    expectHermetic(reopened);
  });

  test("header hanya punya tombol Kegiatan Trainers; ajakan bawah juga menautkan Kegiatan Trainers", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce", [
      {
        method: "GET",
        path: "/api/public/kegiatan",
        body: {
          success: true,
          data: {
            years: [2026],
            year: 2026,
            items: [
              {
                id: "landing-kegiatan",
                year: 2026,
                program: "sobat",
                kind: "poster",
                title: "Pelatihan Kolaborasi Tim",
                event_date: "2026-06-12",
                image_url:
                  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S3sAAAAASUVORK5CYII=",
                drive_url: "https://drive.google.com/drive/folders/landing-e2e",
                sort_order: 0,
                created_at: "2026-06-01T00:00:00.000Z",
                updated_at: "2026-06-01T00:00:00.000Z",
              },
            ],
          },
        },
      },
    ]);

    const banner = page.getByRole("banner");
    const nav = banner.getByRole("navigation", { name: "Navigasi utama" });
    await expect(nav).toHaveCount(0);
    await expect(banner.getByRole("link", { name: "Modul" })).toHaveCount(0);
    await expect(banner.getByRole("link", { name: "Alur kerja" })).toHaveCount(
      0,
    );

    // Urutan tombol header: Kegiatan Trainers lalu Masuk dan Ajukan akses.
    const headerKegiatan = banner.getByRole("link", {
      name: "Kegiatan Trainers",
    });
    await expect(headerKegiatan).toBeVisible();
    await expect(headerKegiatan).toHaveAttribute("href", "/kegiatan");
    const kegiatanBox = (await headerKegiatan.boundingBox())!;
    const masukBox = (await banner
      .getByRole("button", { name: "Masuk" })
      .boundingBox())!;
    expect(kegiatanBox.x).toBeLessThan(masukBox.x);

    const cta = page.getByRole("region", { name: /Akses Trainers SuperApp/ });
    await expect(
      cta.getByRole("button", { name: "Masuk ke platform" }),
    ).toBeVisible();
    await expect(
      cta.getByRole("button", { name: "Ajukan akses" }),
    ).toBeVisible();
    const ctaKegiatan = cta.getByRole("link", { name: "Kegiatan Trainers" });
    await expect(ctaKegiatan).toBeVisible();
    await expect(ctaKegiatan).toHaveAttribute("href", "/kegiatan");
    const documentRequests: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "document")
        documentRequests.push(request.url());
    });
    await headerKegiatan.click();
    await expect(page).toHaveURL(/\/kegiatan(?:\?tahun=2026)?$/);
    await expect(
      page.getByRole("heading", { name: "Kegiatan Trainers", level: 1 }),
    ).toBeVisible();
    expect(documentRequests).toEqual([]);
    expectHermetic(audit);
  });

  test("tanpa overflow horizontal 320–1440 px; menu mobile menuju Kegiatan Trainers", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `tidak ada overflow di ${width}px`,
      ).toBe(true);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.getByRole("button", { name: "Buka navigasi" });
    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    const mobileNav = page.getByRole("navigation", { name: "Navigasi mobile" });
    await expect(mobileNav.getByRole("link", { name: "Modul" })).toHaveCount(0);
    await expect(
      mobileNav.getByRole("link", { name: "Alur kerja" }),
    ).toHaveCount(0);
    await expect(
      mobileNav.getByRole("link", { name: "Kegiatan Trainers" }),
    ).toHaveAttribute("href", "/kegiatan");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    expectHermetic(audit);
  });

  test("hero menyisakan judul Modul di layar pertama; tautan Lihat modul di bawah tengah menuju modul", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const label = `${viewport.width}×${viewport.height}`;

      const heading = await page
        .locator("#modules-title")
        .evaluate((element) => element.getBoundingClientRect().top);
      expect(heading, `judul Modul mengintip di ${label}`).toBeLessThan(
        viewport.height - 24,
      );

      const cue = page
        .locator(".hero")
        .getByRole("link", { name: /Lihat modul/ });
      await expect(cue).toHaveText("Lihat modul");
      const box = (await cue.boundingBox())!;
      expect(
        Math.abs(box.x + box.width / 2 - viewport.width / 2),
        `Lihat modul di tengah horizontal ${label}`,
      ).toBeLessThan(2);
      expect(
        box.y,
        `Lihat modul di bagian bawah hero ${label}`,
      ).toBeGreaterThan(
        await page
          .locator(".wordmark")
          .evaluate((el) => el.getBoundingClientRect().bottom),
      );
      await expect(page.locator("#modul .section-heading p")).toBeInViewport();
      expect(box.y + box.height).toBeLessThan(heading);
    }

    await page.locator(".hero-cue").click();
    await expect(page).toHaveURL(/#modul$/);
    await expect(page.locator("#modules-title")).toBeInViewport();
    expectHermetic(audit);
  });

  test("WCAG 2.1 A/AA otomatis lulus di tema terang dan gelap", async ({
    page,
  }) => {
    const audit = await openGuestLanding(page, "reduce");
    await page.evaluate(() => document.fonts.ready);

    for (const theme of ["terang", "gelap"]) {
      const toggle = page.getByRole("button", {
        name: /Gunakan tema (terang|gelap)/,
      });
      if ((await toggle.getAttribute("aria-label")) === `Gunakan tema ${theme}`)
        await toggle.click();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        results.violations.map(
          (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
        ),
        `tema ${theme}`,
      ).toEqual([]);
    }
    expectHermetic(audit);
  });
});
