import {
  getSidakForecastMonthOffset,
  getSidakOpenPeriod,
} from "@trainers/types";
import { getSidakForecastCutoffOffset } from "./forecastFormat";

/** Bulan ini adalah periode QA yang masih berjalan, jadi skornya belum final. */
export function isSidakRunningPeriod(period: {
  month: number;
  year: number;
}): boolean {
  const open = getSidakOpenPeriod();
  return period.year === open.year && period.month === open.month;
}

/** Posisi periode berjalan di label grafik ("Jun 26"), -1 bila tidak ada. */
export function sidakRunningLabelIndex(
  labels: readonly string[],
  year: number,
): number {
  const cutoff = getSidakForecastCutoffOffset(year);
  return labels.findIndex(
    (label) => getSidakForecastMonthOffset(label, year) === cutoff,
  );
}
