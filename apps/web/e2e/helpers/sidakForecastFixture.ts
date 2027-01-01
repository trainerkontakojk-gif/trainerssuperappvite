/**
 * Fixture hermetic untuk `/sidak/forecast`: respons dashboard, forecast layanan,
 * dan forecast agen. Dipakai `sidak-forecast.spec.ts`.
 *
 * Nama agen sengaja tidak memuat kata "agent" supaya pemeriksaan istilah UI
 * tidak tertipu data.
 */

import type { ApiMock } from "./hermeticShell";

/** Tetap 2026, sama dengan label bulan di bawah ("Jan 26"). */
const YEAR = 2026;

export const DASHBOARD_PATH = /^\/api\/v1\/sidak\/dashboard\?/;
export const SERVICE_FORECAST_PATH = "/api/v1/sidak/dashboard/forecast";
export const SERVICE_FORECAST_REFRESH_PATH =
  "/api/v1/sidak/dashboard/forecast/refresh-all";
export const AGENT_FORECAST_PATH = "/api/v1/sidak/forecast/agents";

const PERIODS = [
  { id: "p1", month: 1, year: YEAR, label: "Jan 26" },
  { id: "p2", month: 2, year: YEAR, label: "Feb 26" },
  { id: "p3", month: 3, year: YEAR, label: "Mar 26" },
].map((period) => ({
  ...period,
  created_at: `${YEAR}-0${period.month}-01T00:00:00.000Z`,
}));

export function dashboardData(overrides: Record<string, unknown> = {}) {
  return {
    periods: PERIODS,
    folders: [
      { id: "folder-call", name: "Tim Call", parent_id: null },
      { id: "folder-call-qa", name: "Tim Call - QA", parent_id: "folder-call" },
      { id: "folder-chat", name: "Tim Digital Chat", parent_id: null },
    ],
    summary: null,
    serviceData: [],
    topAgents: [],
    paretoData: [],
    donutData: null,
    paramTrend: {
      labels: ["Jan 26", "Feb 26", "Mar 26"],
      datasets: [
        { label: "Total Temuan", data: [12, 10, 8], isTotal: true },
        { label: "Greeting", data: [4, 4, 3] },
        { label: "Critical", data: [2, 1, 1] },
        { label: "Empati", data: [6, 5, 4] },
      ],
    },
    periodMetrics: [],
    sparklines: {},
    availableYears: [YEAR],
    currentYear: YEAR,
    availableServices: ["call", "chat"],
    ...overrides,
  };
}

const series = (label: string, parameterId: string | null, values: number[]) => ({
  scope: parameterId
    ? { type: "parameter", parameterId, label }
    : { type: "total", label },
  historical: values.map((value, index) => ({
    periodId: `p${index + 1}`,
    label: PERIODS[index].label,
    date: PERIODS[index].created_at,
    value,
  })),
  forecast: [
    { label: "Apr 26", date: `${YEAR}-04-01T00:00:00.000Z`, value: 7, expectedError: 1 },
    { label: "Mei 26", date: `${YEAR}-05-01T00:00:00.000Z`, value: 6, expectedError: null },
    { label: "Jun 26", date: `${YEAR}-06-01T00:00:00.000Z`, value: 5, expectedError: null },
  ],
  summary: {
    direction: "down",
    projectedChange: -3,
    projectedChangePercent: -37.5,
    confidence: "high",
    method: "exponential-smoothing",
    expectedError: 1,
    sourcePointCount: 3,
  },
  status: "ready",
});

export const SERVICE_FORECAST = {
  status: "fresh",
  snapshot: {
    series: {
      total: series("Total Temuan", null, [12, 10, 8]),
      parameters: {
        Greeting: series("Greeting", "Greeting", [4, 4, 3]),
        Critical: series("Critical", "Critical", [2, 1, 1]),
        Empati: series("Empati", "Empati", [6, 5, 4]),
      },
    },
    insight: { text: "Insight snapshot.", status: "generated" },
    cache: { status: "hit", filterKey: "filter", dataFingerprint: "fp" },
    generatedAt: `${YEAR}-03-14T00:00:00.000Z`,
  },
};

type AgentStatus = "improving" | "declining" | "stable" | "insufficient_data";

export function agentEntry(
  id: string,
  nama: string,
  forecastStatus: AgentStatus,
  confidence: "low" | "medium" | "high" = "medium",
) {
  const slope =
    forecastStatus === "improving" ? -0.8 : forecastStatus === "declining" ? 0.8 : 0;
  return {
    agentId: id,
    nama,
    tim: "Tim Call",
    batchName: "Tim Call",
    jabatan: "agent",
    foto_url: null,
    latestPeriodLabel: "Mar 26",
    latestScore: 88,
    latestFindingsCount: 3,
    latestCriticalFindingsCount: 0,
    projectedScore: 89.5,
    projectedScoreChange: 1.5,
    projectedFindings: 2,
    projectedFindingsChange: -1,
    findingsTrend: slope,
    projectedCriticalFindings: 0,
    projectedCriticalFindingsChange: 0,
    sourcePointCount: forecastStatus === "insufficient_data" ? 1 : 3,
    forecastStatus,
    confidence,
    historical: [2, 4, 3].map((findingsCount, index) => ({
      periodId: `p${index + 1}`,
      label: PERIODS[index].label,
      date: PERIODS[index].created_at,
      score: 88,
      findingsCount,
      criticalFindingsCount: 0,
    })),
  };
}

export function agentForecast(
  lanes: Partial<{
    improving: number;
    declining: number;
    stable: number;
    watchlist: number;
  }> = {},
) {
  const { improving = 2, declining = 1, stable = 3, watchlist = 1 } = lanes;
  const make = (count: number, status: AgentStatus, prefix: string) =>
    Array.from({ length: count }, (_, index) =>
      agentEntry(`${prefix}-${index}`, `${prefix} Nama ${index + 1}`, status),
    );
  return {
    improvingAgents: make(improving, "improving", "Rina"),
    decliningAgents: make(declining, "declining", "Budi"),
    stableAgents: make(stable, "stable", "Sari"),
    watchlistAgents: make(watchlist, "insufficient_data", "Dewi"),
    summary: {
      totalEligible: improving + declining + stable + watchlist,
      improvingCount: improving,
      decliningCount: declining,
      stableCount: stable,
      watchlistCount: watchlist,
      latestPeriodLabel: "Mar 26",
    },
  };
}

type ServiceLookup = {
  status: string;
  snapshot: ({ series: unknown } & Record<string, unknown>) | null;
  series?: unknown;
};

/**
 * The API always sends `series`; with a matching snapshot it equals
 * `snapshot.series`, so fixtures that only override the snapshot stay valid.
 */
function withLiveSeries(lookup: ServiceLookup): ServiceLookup {
  return "series" in lookup
    ? lookup
    : { ...lookup, series: lookup.snapshot?.series ?? null };
}

export function forecastMocks(
  options: {
    dashboard?: unknown;
    dashboardStatus?: number;
    dashboardBody?: unknown;
    agents?: unknown;
    service?: ServiceLookup;
  } = {},
): ApiMock[] {
  const service = withLiveSeries(options.service ?? SERVICE_FORECAST);
  return [
    {
      method: "GET",
      path: DASHBOARD_PATH,
      status: options.dashboardStatus,
      body: options.dashboardBody ?? {
        success: true,
        data: options.dashboard ?? dashboardData(),
      },
    },
    {
      method: "POST",
      path: SERVICE_FORECAST_PATH,
      body: { success: true, data: service },
    },
    {
      method: "POST",
      path: SERVICE_FORECAST_REFRESH_PATH,
      body: {
        success: true,
        data: {
          current: withLiveSeries(SERVICE_FORECAST),
          summary: { targets: 4, generated: 2, reused: 2, failed: 0 },
        },
      },
    },
    {
      method: "POST",
      path: AGENT_FORECAST_PATH,
      body: { success: true, data: options.agents ?? agentForecast() },
    },
    {
      // Daftar tim ber-scope untuk tim bawaan kunjungan pertama.
      method: "GET",
      path: "/api/v1/sidak/folders",
      body: { success: true, data: dashboardData().folders },
    },
  ];
}
