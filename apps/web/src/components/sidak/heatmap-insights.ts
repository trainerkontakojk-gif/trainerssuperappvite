import type { HeatmapDay } from "./SidakHeatmapCalendar";

/**
 * Insight heatmap SIDAK — dihitung murni dari `days`.
 *
 * Semua angka adalah **volume temuan**, bukan rate atau defect-rate: tidak ada
 * denominator jumlah layanan/audit, jadi jangan menurunkan metrik rasio dari
 * sini. Dipakai bersama oleh halaman heatmap utama dan heatmap per-agent agar
 * definisinya tidak bercabang.
 */

export const WEEKDAY_FULL = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];

const MONTH_FULL = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** Senin = 0 … Minggu = 6 (UTC agar tidak terpengaruh timezone). */
function weekdayIndex(iso: string) {
  const { y, m, d } = parts(iso);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function formatInsightDateLong(iso: string) {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTH_FULL[m - 1]} ${y}`;
}

/** "Senin, 6 Oktober 2026". */
export function formatInsightDateWithWeekday(iso: string) {
  return `${WEEKDAY_FULL[weekdayIndex(iso)]}, ${formatInsightDateLong(iso)}`;
}

export function formatInsightDateShort(iso: string) {
  const { m, d } = parts(iso);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

export interface HeatmapInsights {
  total: number;
  activeDays: number;
  averagePerActiveDay: number | null;
  busiestDay: { date: string; count: number } | null;
  /** Volume per hari dalam minggu, Senin = 0 … Minggu = 6. */
  weekdayTotals: number[];
}

export function buildHeatmapInsights(
  days: readonly HeatmapDay[],
): HeatmapInsights {
  const weekdayTotals = new Array<number>(7).fill(0);
  let total = 0;
  let activeDays = 0;
  let busiest: HeatmapDay | null = null;

  for (const day of days) {
    if (day.count <= 0) continue;
    total += day.count;
    activeDays += 1;
    if (!busiest || day.count > busiest.count) busiest = day;
    weekdayTotals[weekdayIndex(day.date)] += day.count;
  }

  return {
    total,
    activeDays,
    averagePerActiveDay: activeDays > 0 ? total / activeDays : null,
    busiestDay: busiest ? { date: busiest.date, count: busiest.count } : null,
    weekdayTotals,
  };
}
