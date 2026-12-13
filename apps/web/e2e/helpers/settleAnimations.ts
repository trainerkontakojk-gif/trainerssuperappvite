import type { Page } from "@playwright/test";

/**
 * Tunggu semua animasi yang berujung (masuk halaman, baris yang muncul
 * berurutan) selesai sebelum mengukur kotak. Selama `transform` masih
 * berjalan, `boundingBox` bisa meleset sepersekian piksel (misalnya
 * 63.99997 untuk kotak 64px), padahal tata letak akhirnya pas. Animasi
 * tanpa akhir (garis muat, denyut kerangka) dilewati.
 */
export async function settleFiniteAnimations(page: Page) {
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => {
          const timing = animation.effect?.getComputedTiming();
          return timing && Number.isFinite(timing.endTime);
        })
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}
