import { expect, type Page } from "@playwright/test";

/** Landing HP: daftar contoh jadi chip mendatar. */
const PHONE_WIDTH = 390;
const DESKTOP_WIDTH = 1280;

interface TabIndicator {
  selected: boolean;
  start: number;
  bottom: number;
  background: string;
  color: string;
}

async function readIndicators(
  tabs: ReturnType<Page["getByRole"]>,
): Promise<TabIndicator[]> {
  return tabs.evaluateAll((elements) =>
    elements.map((element) => {
      const style = getComputedStyle(element, "::after");
      return {
        selected: element.getAttribute("aria-selected") === "true",
        start: parseFloat(style.borderInlineStartWidth) || 0,
        bottom: parseFloat(style.borderBottomWidth) || 0,
        background: getComputedStyle(element).backgroundColor,
        color: style.borderInlineStartColor,
      };
    }),
  );
}

/**
 * Aturan tab "Contoh telaah" di landing simulasi (panduan `tabs`):
 * di laptop penanda tab terpilih berupa garis yang tetap ada saat
 * forced-colors; di HP berupa chip berisi penuh; panel bisa difokus; tanpa `aria-controls`; daftar tetap
 * ada di ponsel sebagai baris horizontal; panah, Home, dan End berfungsi.
 * Diakhiri di desktop dengan tab pertama terpilih.
 */
export async function expectAccessibleSampleTabs(
  page: Page,
  tablistName: string,
) {
  const preview = page.getByRole("region", { name: "Contoh telaah" });
  const list = preview.getByRole("tablist", { name: tablistName });
  const tabs = list.getByRole("tab");
  const panel = preview.getByRole("tabpanel");

  for (const width of [DESKTOP_WIDTH, PHONE_WIDTH]) {
    const phone = width === PHONE_WIDTH;
    await page.setViewportSize({ width, height: 900 });
    const openSheet = page.getByRole("button", { name: "Lihat contoh telaah" });
    // Pengguna yang sudah punya riwayat membuka contoh lewat lembar bawah.
    await expect(list.or(openSheet).first()).toBeVisible();
    if (await openSheet.isVisible()) await openSheet.click();
    await expect(list, `daftar contoh hilang di ${width}`).toBeVisible();
    await expect(list).toHaveAttribute(
      "aria-orientation",
      phone ? "horizontal" : "vertical",
    );
    await expect(panel).toHaveAttribute("tabindex", "0");
    const count = await tabs.count();
    expect(count).toBeGreaterThan(1);
    for (let index = 0; index < count; index += 1) {
      await expect(tabs.nth(index)).not.toHaveAttribute("aria-controls");
    }

    // Judul panjang terpotong di dalam tabnya: skor tidak menimpa judul dan
    // tidak keluar dari tab.
    const overlaps = await tabs.evaluateAll((elements) =>
      elements.flatMap((tab) => {
        const [title, score] = Array.from(
          tab.firstElementChild?.children ?? [],
        ).map((child) => child.getBoundingClientRect());
        const box = tab.getBoundingClientRect();
        return title &&
          score &&
          (title.right > score.left + 0.5 || score.right > box.right + 0.5)
          ? [tab.textContent ?? ""]
          : [];
      }),
    );
    expect(overlaps, `judul/skor bertumpuk di ${width}`).toEqual([]);

    const indicators = await readIndicators(tabs);
    if (phone) {
      // Isi chip terpilih berbeda dari semua chip lain.
      const active = indicators.find((tab) => tab.selected)!;
      for (const tab of indicators.filter((item) => !item.selected))
        expect(tab.background).not.toBe(active.background);
    } else {
      // Penanda bentuk: garis 2px di sisi awal.
      for (const tab of indicators) {
        if (tab.selected) {
          expect(tab.start, "penanda").toBeGreaterThanOrEqual(2);
          expect(tab.bottom, "penanda ganda").toBe(0);
        } else expect(tab.start + tab.bottom).toBe(0);
      }
    }

    // Keyboard: End ke tab terakhir (tergulir terlihat), Home ke pertama, panah ke berikutnya.
    // Fokus keyboard pada tab dan panel harus terlihat (WCAG 2.4.7).
    await tabs.first().click();
    await page.keyboard.press("Tab");
    await expect(panel).toBeFocused();
    await expect(panel).not.toHaveCSS("outline-style", "none");
    await page.keyboard.press("Shift+Tab");
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).not.toHaveCSS("outline-style", "none");
    await page.keyboard.press("End");
    await expect(tabs.last()).toBeFocused();
    await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
    // "Tergulir terlihat" means across the strip: keyboard selection leaves
    // the page's vertical scroll alone by design (pdkt-flow-landing.spec.ts),
    // so a strip clipped by the header is not a failure here.
    await expect
      .poll(() =>
        tabs.last().evaluate((tab) => {
          const t = tab.getBoundingClientRect();
          const strip = tab.parentElement!.getBoundingClientRect();
          return (
            t.left >= strip.left &&
            t.right <= strip.right &&
            t.left >= 0 &&
            t.right <= window.innerWidth
          );
        }),
      )
      .toBe(true);
    await page.keyboard.press("Home");
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press(phone ? "ArrowRight" : "ArrowDown");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press(phone ? "ArrowLeft" : "ArrowUp");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    const sheet = page.getByRole("dialog", { name: "Contoh telaah" });
    if (await sheet.isVisible()) {
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }
  }

  // Forced colors menghapus latar; garis penanda tetap ada.
  // Tunggu daftar beralih dari chip HP ke daftar laptop; garis penanda hanya
  // ada di daftar laptop.
  await page.setViewportSize({ width: DESKTOP_WIDTH, height: 900 });
  await expect(list).toHaveAttribute("aria-orientation", "vertical");
  await page.emulateMedia({ forcedColors: "active" });
  const forced = (await readIndicators(tabs)).find((tab) => tab.selected);
  expect(forced?.start ?? 0).toBeGreaterThanOrEqual(2);
  expect(forced?.color).not.toBe("rgba(0, 0, 0, 0)");
  await page.emulateMedia({ forcedColors: "none" });
}

/** Pembungkus tabel hasil bisa digeser dengan keyboard (panduan `responsive-table`). */
export async function expectScrollableResultsTable(page: Page) {
  const scroller = page
    .getByRole("region", { name: "Hasil telaah terbaru" })
    .getByRole("region", { name: "Tabel hasil telaah" });
  await expect(scroller).toHaveAttribute("tabindex", "0");
  await expect(scroller.getByRole("table")).toBeVisible();
}
