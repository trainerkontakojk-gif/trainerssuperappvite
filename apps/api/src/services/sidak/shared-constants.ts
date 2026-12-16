import type { QAPeriod, DashboardData } from "@trainers/types";

export const EXCLUDED_FOLDERS = [
  "tim om",
  "tim qa",
  "tim spv",
  "tim da & konten",
];
export const EXCLUDED_JABATAN = [
  "qa",
  "trainer",
  "wfm",
  "team leader",
  "team_leader",
  "supervisor",
  "spv",
  "operational manager",
  "operation_manager",
  "operation manager",
];

export function hasMeaningfulNote(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function isCountableFinding(
  item:
    | {
        nilai?: number | null;
        ketidaksesuaian?: string | null;
        sebaiknya?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!item) return false;
  return (
    Number(item.nilai ?? 3) < 3 ||
    hasMeaningfulNote(item.ketidaksesuaian) ||
    hasMeaningfulNote(item.sebaiknya)
  );
}

export function hasTicketNumber(
  value: string | null | undefined,
): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Satuan `tiket` SIDAK: nomor tiket yang sama dihitung sekali; baris tanpa
 * nomor tiket dihitung per baris karena tidak bisa dikelompokkan. Pemanggil
 * hanya mengirim baris yang sudah lolos `isCountableFinding`.
 */
export function countFindingTickets(
  rows: Iterable<{ no_tiket?: string | null }>,
): number {
  const tickets = new Set<string>();
  let withoutTicket = 0;
  for (const row of rows) {
    if (hasTicketNumber(row.no_tiket)) tickets.add(row.no_tiket);
    else withoutTicket += 1;
  }
  return tickets.size + withoutTicket;
}

export const SIDAK_COMPLIANCE_TARGET = 95;

/**
 * Years a SIDAK year picker can offer: every year that has a QA period, up to
 * the later of next year and the selected one, plus the selected year itself.
 * Built from periods, not from the rows of the selected year, so an older year
 * (such as an imported 2025) stays selectable while another year is open.
 * Next year is included because its January period starts on 16 December
 * (`getSidakPeriodStartDate`), so it holds findings before this year ends.
 * Years further out only come from a mistyped period and stay hidden.
 */
export function availableYearsFromPeriods(
  periods: Pick<QAPeriod, "year">[],
  selectedYear: number = new Date().getFullYear(),
): number[] {
  const latest = Math.max(new Date().getFullYear() + 1, selectedYear);
  const years = new Set<number>([selectedYear]);
  for (const period of periods) {
    if (Number.isInteger(period.year) && period.year <= latest) {
      years.add(period.year);
    }
  }
  return [...years].sort((a, b) => b - a);
}

export function emptyDashboardResponse(periods: QAPeriod[]): DashboardData {
  return {
    periods,
    insights: null,
    folders: [],
    summary: {
      totalDefects: 0,
      totalTickets: 0,
      zeroErrorRate: 0,
      avgAgentScore: 0,
      complianceRate: 0,
      complianceCount: 0,
      totalAgents: 0,
    },
    serviceData: [],
    topAgents: [],
    paretoData: [],
    donutData: { critical: 0, nonCritical: 0, total: 0 },
    paramTrend: { labels: [], datasets: [] },
    periodMetrics: [],
    sparklines: {},
    availableYears: availableYearsFromPeriods(periods),
    currentYear: new Date().getFullYear(),
    availableServices: [],
  };
}
