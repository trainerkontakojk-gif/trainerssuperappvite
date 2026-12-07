import { expect, test, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { readPdfPages, printedReadBack } from "./pdfReadback";

type PrintCall = { title: string; rooted: boolean; dark: boolean };

/**
 * Ganti `window.print` dengan perekam supaya dialog cetak tidak memblokir
 * tes. Karena `afterprint` tidak terpicu, halaman tetap dalam keadaan siap
 * cetak sampai tes memicunya sendiri lewat `finishPrint`.
 */
export async function stubPrint(page: Page): Promise<void> {
  await page.evaluate(() => {
    const calls: PrintCall[] = [];
    Reflect.set(window, "__printCalls", calls);
    window.print = () => {
      calls.push({
        title: document.title,
        rooted: document.querySelector("[data-print-root]") !== null,
        dark: document.documentElement.classList.contains("dark"),
      });
    };
  });
}

export async function printCalls(page: Page): Promise<PrintCall[]> {
  return page.evaluate(
    () => Reflect.get(window, "__printCalls") as PrintCall[],
  );
}

/**
 * Cetak halaman yang sedang siap cetak lewat mesin cetak Chromium (media
 * print, A4 dari `@page`), simpan PDF dan tangkapan layarnya sebagai artefak,
 * lalu kembalikan teks per halaman.
 */
export async function capturePrintedReview(
  page: Page,
  name: string,
): Promise<{ pages: string[]; text: string }> {
  const bytes = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  await writeFile(test.info().outputPath(`${name}.pdf`), bytes);
  await page.emulateMedia({ media: "print" });
  await page.screenshot({
    path: test.info().outputPath(`${name}-print.png`),
    fullPage: true,
  });
  await page.emulateMedia({ media: "screen" });
  const pages = readPdfPages(bytes).texts;
  return { pages, text: printedReadBack(pages) };
}

/** Akhiri cetak seperti peramban sesudah dialog ditutup. */
export async function finishPrint(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("[data-print-root]")).toHaveCount(0);
}

/** Teks cetak tanpa spasi, karena PDF peramban memecah baris per glyph. */
export function squash(text: string): string {
  return text.replace(/\s+/g, "");
}
