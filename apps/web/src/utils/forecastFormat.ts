/** Util murni untuk halaman Forecast SIDAK: format angka, label, query periode. */

import { getSidakForecastMonthOffset, getSidakOpenForecastPeriod } from "@trainers/types";
import type { SidakForecastSeries } from "@trainers/types";
import { SERVICE_LABELS } from "../lib/scoring";

export const MONTH_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

export function normalizeAvailableServices(
  services: string[] | undefined,
): string[] {
  const aliases: Record<string, string> = {
    chat: "chat",
    "digital chat": "chat",
    digital_chat: "chat",
  };
  const seen = new Set<string>();
  return (services ?? Object.keys(SERVICE_LABELS)).flatMap((raw) => {
    const key = raw.trim().toLowerCase();
    const service = aliases[key] ?? key;
    if (!service || seen.has(service)) return [];
    seen.add(service);
    return service;
  });
}

export function toPeriodQueryParts(params: {
  year: number;
  serviceType: string;
  folderId: string;
  startMonth: number | null;
  endMonth: number | null;
}) {
  const query = new URLSearchParams();
  query.set("year", String(params.year));
  query.set("service_type", params.serviceType);
  if (params.folderId !== "ALL") {
    query.set("folder_ids", params.folderId);
  }
  if (params.startMonth != null) {
    query.set("startMonth", String(params.startMonth));
  }
  if (params.endMonth != null) {
    query.set("endMonth", String(params.endMonth));
  }
  return query.toString();
}

export function formatNumber(value: number, digits = 1) {
  return Number(value)
    .toFixed(digits)
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1");
}

export function formatSigned(value: number, digits = 1) {
  const normalized = Number.isFinite(value) ? value : 0;
  const sign = normalized > 0 ? "+" : "";
  return `${sign}${formatNumber(normalized, digits)}`;
}

export function safeLabel(label?: string | null) {
  return label && label.trim().length > 0 ? label : "N/A";
}

export function forecastMethodLabel(method?: string | null) {
  if (!method || method === "exponential-smoothing") return "Pemulusan eksponensial";
  return safeLabel(method);
}

export function agentInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function getSidakForecastCutoffOffset(year: number): number {
  const open = getSidakOpenForecastPeriod();
  return (open.year - year) * 12 + open.month - 1;
}

export function hasSidakForecastHistory(labels: readonly string[], year: number): boolean {
  const cutoff = getSidakForecastCutoffOffset(year);
  return labels.filter((label) => {
    const month = getSidakForecastMonthOffset(label, year);
    return month !== null && month < cutoff;
  }).length >= 2;
}

const NUMBER_ID = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const SIGNED_NUMBER_ID = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export function getRunningForecastDetails(actual: number, projected: number | null) {
  const gap = projected === null ? null : actual - projected;
  return {
    count: `${NUMBER_ID.format(actual)} temuan berjalan`,
    projected: projected === null ? null : NUMBER_ID.format(projected),
    gap: gap === null ? null : `Gap: ${SIGNED_NUMBER_ID.format(gap).replace("-", "−")}`,
    direction: gap === null ? null : gap < 0 ? "Di bawah proyeksi" : gap > 0 ? "Di atas proyeksi" : "Sesuai proyeksi",
  };
}

const VERDICT_DIRECTION: Record<SidakForecastSeries["summary"]["direction"], string> = {
  up: "naik ke",
  down: "turun ke",
  stable: "tetap di",
};

/**
 * Kalimat kesimpulan proyeksi total layanan. Kisaran = nilai titik proyeksi
 * terakhir ± expectedError (bawah tidak kurang dari 0); tanpa expectedError
 * hanya nilainya. Null bila seri belum punya titik proyeksi.
 */
export function buildForecastVerdict(
  serviceLabel: string,
  series: SidakForecastSeries | null,
): string | null {
  const last = series?.forecast.at(-1);
  if (!series || !last) return null;
  const level =
    last.expectedError == null
      ? NUMBER_ID.format(last.value)
      : `${NUMBER_ID.format(Math.max(0, last.value - last.expectedError))}–${NUMBER_ID.format(last.value + last.expectedError)}`;
  return `Temuan ${serviceLabel} diperkirakan ${VERDICT_DIRECTION[series.summary.direction]} sekitar ${level} per bulan hingga ${safeLabel(last.label)}.`;
}

export function formatCount(value: number) {
  return NUMBER_ID.format(value);
}

/** Angka bertanda: "+" untuk positif, minus sebenarnya "−" untuk negatif. */
export function formatSignedCount(value: number) {
  const text = NUMBER_ID.format(Math.abs(value));
  // Nilai yang dibulatkan ke 0 tidak diberi tanda.
  if (text === "0") return "0";
  return `${value > 0 ? "+" : "−"}${text}`;
}

export interface MovingParameter {
  label: string;
  change: number;
  baseline: number;
  projection: number;
}

export interface MovingParameterGroups {
  up: MovingParameter[];
  down: MovingParameter[];
  stable: MovingParameter[];
  total: number;
}

/**
 * Mengelompokkan parameter snapshot menurut `summary.direction` (sudah
 * diputuskan API), tiap kelompok urut |perubahan| menurun. Baseline =
 * proyeksi − perubahan. Parameter tanpa titik proyeksi dilewati; bila
 * `selectable` diberikan, hanya label di dalamnya yang dipakai.
 */
export function groupMovingParameters(
  parameters: Record<string, SidakForecastSeries>,
  selectable?: readonly string[],
): MovingParameterGroups {
  const groups: MovingParameterGroups = { up: [], down: [], stable: [], total: 0 };
  for (const [label, series] of Object.entries(parameters)) {
    if (selectable && !selectable.includes(label)) continue;
    const first = series.forecast[0];
    if (!first) continue;
    const change = series.summary.projectedChange;
    groups[series.summary.direction].push({
      label,
      change,
      baseline: first.value - change,
      projection: first.value,
    });
    groups.total += 1;
  }
  for (const list of [groups.up, groups.down, groups.stable]) {
    list.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  }
  return groups;
}
