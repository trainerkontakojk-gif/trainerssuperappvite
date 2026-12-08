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
