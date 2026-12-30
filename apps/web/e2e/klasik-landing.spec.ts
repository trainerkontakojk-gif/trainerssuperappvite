/**
 * Landing KLASIK (hermetic): plans/markdown/klasik-landing.md. Alur latihan
 * verifikasi diuji di `klasik-verifikasi.spec.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { expectAccessibleSampleTabs } from "./helpers/sampleCaseTabs";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

const openKlasik = (page: Page, role = "admin") =>
  openHermeticShell(page, { path: "/klasik", auth: { role } });

async function expectStartReady(page: Page) {
  const start = page.getByRole("button", { name: "Mulai simulasi" });
  await expect(start).toBeEnabled();
  await expect(start).toHaveAccessibleDescription(
    /Walk-in dan Verifikasi data sudah bisa dicoba/,
  );
}

async function expectReadableInBothThemes(page: Page, name: string) {
  for (const theme of ["light", "dark"] as const) {
    await setDocumentTheme(page, theme);
    await expect
      .poll(() =>
        findLowContrastText(page.locator("#konten-halaman"), {
          selector:
            "p, span, strong, h1, h2, h3, button:not(:disabled), th, td",
        }),
      )
      .toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`${name}-${theme}.png`),
      fullPage: true,
    });
  }
}

test.describe("KLASIK landing (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  });

  test("laptop: hero, dua jenis latihan, dan contoh walk-in serta verifikasi", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const audit = await openKlasik(page);
    await expect(
      page.getByRole("heading", { level: 1, name: /Layani pemohonnya/ }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Kelas Layanan & Simulasi SLIK")).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Navigasi utama" })
        .getByRole("link", { name: "KLASIK", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expectStartReady(page);

    const modes = page.getByRole("region", { name: "Dua jenis latihan" });
    await expect(modes.getByRole("heading", { name: "Walk-in" })).toBeVisible();
    await expect(
      modes.getByRole("heading", { name: "Verifikasi data" }),
    ).toBeVisible();

    const preview = page.getByRole("region", { name: "Contoh telaah" });
    const panel = preview.getByRole("tabpanel");
    await expect(panel).toContainText("Pengajuan KPR saya ditolak");
    await preview.getByRole("tab", { name: /Nama dan foto berbeda/ }).click();
    await expect(panel).toContainText("Keputusan: Tolak");
    await expect(
      panel.getByRole("row", { name: /Nama.*Berbeda/ }),
    ).toBeVisible();
    await expectReadableInBothThemes(page, "laptop");
    await preview.getByRole("tab", { name: /Data lengkap/ }).click();
    await expect(panel).toContainText("Keputusan: Setuju");
    await expect(panel.getByText("Berbeda")).toHaveCount(0);

    await expectAccessibleSampleTabs(page, "Contoh latihan");
    expectHermetic(audit);
  });

  test(
    "HP: isi langsung tampil dan tombol mulai menempel di bawah",
    { tag: "@hp" },
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const audit = await openKlasik(page);
      await expect(
        page.getByRole("heading", { level: 1, name: /^KLASIK/ }),
      ).toBeAttached({ timeout: 20000 });
      await expectStartReady(page);
      await expect(
        page
          .getByRole("navigation", { name: "Menu KLASIK" })
          .getByRole("button", { name: "Pengaturan" }),
      ).toBeVisible();
      await page.getByRole("tab", { name: "Nama dan foto berbeda" }).click();
      await expect(page.getByText("Keputusan: Tolak")).toBeVisible();

      const content = page.locator("#konten-halaman");
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect
          .poll(() =>
            content.evaluate((node) => node.scrollWidth - node.clientWidth),
          )
          .toBeLessThanOrEqual(0);
        // Sel tabel tidak terpotong oleh bingkai panel.
        await expect
          .poll(() =>
            page
              .getByRole("tabpanel")
              .evaluate((node) => node.scrollWidth - node.clientWidth),
          )
          .toBeLessThanOrEqual(0);
      }
      await expect(
        page.getByRole("button", { name: "Mulai simulasi" }),
      ).toBeInViewport({ ratio: 1 });
      await expectReadableInBothThemes(page, "hp");
      await content.evaluate((node) => node.scrollTo(0, node.scrollHeight));
      await page.screenshot({ path: test.info().outputPath("hp-bawah.png") });
      expectHermetic(audit);
    },
  );

  for (const role of ["trainer", "leader", "agent"]) {
    test(`${role} belum bisa membuka KLASIK`, async ({ page }) => {
      await openHermeticShell(page, {
        path: "/klasik",
        auth: { role },
        waitForUrl: "/unauthorized",
      });
      await expect(page).toHaveURL(/\/unauthorized$/);
    });
  }
});
