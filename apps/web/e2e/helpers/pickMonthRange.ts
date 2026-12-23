/**
 * Helper bersama untuk `components/ui/MonthRangePicker` di spec E2E: satu
 * tombol "Rentang bulan" yang membuka 12 bulan. Klik pertama bulan awal, klik
 * kedua bulan akhir; bulan yang sama dua kali berarti satu bulan.
 */

import { expect, type Locator, type Page } from "@playwright/test";

/** Tombol pemicu rentang bulan di dalam `scope`. */
export function monthRangeTrigger(scope: Page | Locator): Locator {
  return scope.getByRole("button", { name: /^Rentang bulan/ });
}

/** Buka pemilih dan kembalikan dialognya. */
export async function openMonthRange(trigger: Locator): Promise<Locator> {
  await trigger.click();
  const picker = trigger
    .page()
    .getByRole("dialog", { name: "Pilih rentang bulan" });
  await expect(picker).toBeVisible();
  return picker;
}

/** Pilih bulan awal dan akhir (nama lengkap, mis. "Juli", "Oktober"). */
export async function pickMonthRange(
  trigger: Locator,
  start: string,
  end: string,
): Promise<void> {
  const picker = await openMonthRange(trigger);
  await picker.getByRole("button", { name: start, exact: true }).click();
  await picker.getByRole("button", { name: end, exact: true }).click();
  await expect(picker).toBeHidden();
}
