import { createHash } from "node:crypto";
import type {
  DashboardData,
  ServiceType,
  SidakBatchForecastSnapshot,
  SidakForecastHistoricalPoint,
  SidakForecastSeries,
  SidakForecastLookupResult,
  SidakForecastRefreshAllResult,
} from "@trainers/types";
import {
  getSidakOpenForecastPeriod,
  isBeforeSidakPeriod,
  VALID_SERVICE_TYPES,
} from "@trainers/types";
import { resolveModelProvider } from "../../lib/ai-models";
import { resolveTaskModel } from "../../lib/ai-model-policy";
import { generateCompatibleContent } from "../../lib/ai-text";
import type { UsageContext } from "../../lib/ai-usage";
import { generateGeminiContent } from "../../lib/gemini";
import { resolveAiThinkingLevel } from "../../lib/ai-thinking-policy";
import { roundTo } from "../../lib/math-utils";
import { supabaseAdmin } from "../../lib/supabase";
import { UserFacingError } from "../../lib/user-facing-error";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { applyPesertaScope, pesertaScopeFromIds } from "../access/scope";
import { getDashboardData } from "./dashboard-data";
import { folderBatchNames, getAllFolders } from "./access-scope";
import { loadPeriodTeams } from "./period-teams";
import { getPeriods } from "./period-indicator";
import {
  backtestMae,
  classifyLevelShift,
  forecastConfidence,
  forecastHistoryYears,
  levelShift,
  periodWeight,
  projectLevel,
} from "./forecast-method";
import {
  findForecastSnapshot,
  listForecastFingerprints,
  saveForecastSnapshot,
} from "./dashboard-forecast-store";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const FORECAST_CONTRACT_VERSION = "exponential-smoothing-v4";

export interface SidakTrendForecastRequest {
  filters: {
    year?: number;
    periodIds?: string[];
    serviceType?: string;
    folderIds?: string[];
    batchNames?: string[];
    startMonth?: number;
    endMonth?: number;
    agentIds?: string[];
    allowedServiceTypes?: ServiceType[];
  };
  horizonMonths?: number;
  forceRefresh?: boolean;
  cacheOnly?: boolean;
  userId: string;
}

export async function generateSidakTrendForecast(
  req: SidakTrendForecastRequest,
): Promise<SidakForecastLookupResult> {
  const now = new Date();
  const horizonMonths = req.horizonMonths ?? 3;
  const filterKey = hashValue(canonicalizeFilters(req.filters));
  // The stored fingerprints depend only on the filter, so they are read while
  // the dashboard data loads; a cache-only miss then needs no further trip.
  const forecastCutoff = getSidakOpenForecastPeriod(now);
  const year = req.filters.year ?? forecastCutoff.year;
  const loadYear = (
    dataYear: number,
    months: { startMonth?: number; endMonth?: number },
  ) =>
    getDashboardData({
      period_ids: req.filters.periodIds,
      service_type: req.filters.serviceType,
      folder_ids: req.filters.folderIds,
      year: dataYear,
      forecastCutoff,
      ...months,
      agent_ids: req.filters.agentIds,
      allowedServiceTypes: req.filters.allowedServiceTypes,
      // Staff are no longer audited, so their past findings would skew the
      // projection of the team's coming months.
      excludeStaff: true,
    });
  // An explicit period list is its own window; otherwise a window that starts
  // in January carries the previous year's completed periods as history.
  const [previousYear] = req.filters.periodIds?.length
    ? []
    : forecastHistoryYears(year, req.filters.startMonth).filter(
        (historyYear) => historyYear !== year,
      );
  const [dashboardData, previousData, stored] = await Promise.all([
    loadYear(year, {
      startMonth: req.filters.startMonth,
      endMonth: req.filters.endMonth,
    }),
    previousYear === undefined ? null : loadYear(previousYear, {}),
    req.forceRefresh
      ? { fingerprints: [] as string[], complete: true }
      : listForecastFingerprints({ filterKey, horizonMonths }),
  ]);

  const missStatus = stored.fingerprints.length > 0 ? "stale" : "missing";
  const totalHistorical = [
    ...(previousData ? extractTotalHistorical(previousData) : []),
    ...extractTotalHistorical(dashboardData),
  ];
  if (totalHistorical.length < 2) {
    if (req.cacheOnly && !req.forceRefresh) {
      return { status: missStatus, snapshot: null, series: null };
    }
    throw new ForecastHistoryInsufficientError();
  }

  const parameterHistorical = prependHistory(
    previousData ? extractParameterHistorical(previousData) : {},
    extractParameterHistorical(dashboardData),
  );
  // Snapshots remain reusable when the set of completed observations is identical.
  const dataFingerprint = hashValue({
    contractVersion: FORECAST_CONTRACT_VERSION,
    total: totalHistorical,
    parameters: parameterHistorical,
  });

  if (!req.forceRefresh) {
    const mayBeStored =
      stored.fingerprints.includes(dataFingerprint) || !stored.complete;
    const cached = mayBeStored
      ? await findForecastSnapshot({
          filterKey,
          dataFingerprint,
          horizonMonths,
        })
      : null;
    if (cached) {
      return {
        status: "fresh",
        snapshot: {
          ...cached,
          cache: { ...cached.cache, status: "hit" },
        },
        series: cached.series,
      };
    }
  }

  // The projection is deterministic and cheap, so it is always sent; only the
  // AI narration waits for "Perbarui".
  const total = buildForecastSeries(
    { type: "total", label: "Total Temuan" },
    totalHistorical,
    horizonMonths,
  );
  const parameters = Object.fromEntries(
    Object.entries(parameterHistorical).map(([label, historical]) => [
      label,
      buildForecastSeries(
        { type: "parameter", parameterId: label, label },
        historical,
        horizonMonths,
      ),
    ]),
  );
  const series = { total, parameters };
  if (req.cacheOnly && !req.forceRefresh) {
    return { status: missStatus, snapshot: null, series };
  }

  const insight = await generateBatchInsight(total, parameters, req.userId);
  const generatedAt = new Date().toISOString();
  const payload: SidakBatchForecastSnapshot = {
    series,
    insight,
    cache: {
      status: req.forceRefresh ? "refreshed" : "generated",
      filterKey,
      dataFingerprint,
    },
    generatedAt,
  };

  await saveForecastSnapshot({
    filterKey,
    dataFingerprint,
    horizonMonths,
    generatedBy: req.userId,
    payload,
  });

  return {
    status: "fresh",
    snapshot: payload,
    series,
  };
}

/** Fewer than 2 completed periods: nothing to project for this filter. */
export class ForecastHistoryInsufficientError extends UserFacingError {
  constructor() {
    super(
      "Data historis tidak cukup untuk melakukan prediksi (minimal 2 periode QA selesai).",
    );
    this.name = "ForecastHistoryInsufficientError";
  }
}

export interface SidakForecastRefreshAllRequest {
  filters: Omit<
    SidakTrendForecastRequest["filters"],
    "periodIds" | "batchNames" | "serviceType"
  > & { serviceType: ServiceType };
  horizonMonths?: number;
  userId: string;
}

/** Narrations generated at once; each one is a model call. */
const REFRESH_CONCURRENCY = 3;

/**
 * One "Perbarui": regenerate the selected filter, then make sure every
 * service × team (all teams, then each folder) with findings in at least 2
 * completed periods has a fresh narration. Fresh snapshots are reused, so
 * the model is only called where the data changed.
 */
export async function refreshSidakForecastTargets(
  req: SidakForecastRefreshAllRequest,
): Promise<SidakForecastRefreshAllResult> {
  const current = await generateSidakTrendForecast({
    filters: req.filters,
    horizonMonths: req.horizonMonths,
    forceRefresh: true,
    userId: req.userId,
  });

  const currentKey = targetKey({
    serviceType: req.filters.serviceType,
    folderId: req.filters.folderIds?.length === 1 ? req.filters.folderIds[0] : null,
  });
  const targets = (await listForecastTargets(req.filters)).filter(
    (target) => targetKey(target) !== currentKey,
  );

  const outcomes = await mapWithConcurrency(
    targets,
    REFRESH_CONCURRENCY,
    async (target) => {
      try {
        const result = await generateSidakTrendForecast({
          filters: {
            ...req.filters,
            serviceType: target.serviceType,
            folderIds: target.folderId ? [target.folderId] : undefined,
          },
          horizonMonths: req.horizonMonths,
          userId: req.userId,
        });
        return result.snapshot?.cache.status === "hit" ? "reused" : "generated";
      } catch (error) {
        if (error instanceof ForecastHistoryInsufficientError) return "skipped";
        console.error("[sidak-forecast] refresh target failed", {
          serviceType: target.serviceType,
          folderId: target.folderId,
          message: error instanceof Error ? error.message : String(error),
        });
        return "failed";
      }
    },
  );
  const count = (outcome: string) =>
    outcomes.filter((item) => item === outcome).length;

  return {
    current,
    summary: {
      targets: 1 + outcomes.length - count("skipped"),
      generated: 1 + count("generated"),
      reused: count("reused"),
      failed: count("failed"),
    },
  };
}

type ForecastTarget = { serviceType: ServiceType; folderId: string | null };

function targetKey(target: ForecastTarget): string {
  return `${target.serviceType}:${target.folderId ?? "*"}`;
}

/**
 * Service × team combinations with findings in at least 2 completed periods,
 * read from one scoped `qa_temuan` query. `folderId: null` is "all teams".
 */
async function listForecastTargets(
  filters: SidakForecastRefreshAllRequest["filters"],
): Promise<ForecastTarget[]> {
  const now = new Date();
  const cutoff = getSidakOpenForecastPeriod(now);
  const year = filters.year ?? cutoff.year;
  const years = forecastHistoryYears(year, filters.startMonth);
  // The same window the forecast reads: earlier years whole, the selected
  // year within its month range.
  const completed = new Set(
    (await getPeriods())
      .filter(
        (period) =>
          years.includes(period.year) &&
          isBeforeSidakPeriod(period, cutoff) &&
          (period.year < year ||
            ((filters.startMonth == null ||
              period.month >= filters.startMonth) &&
              (filters.endMonth == null || period.month <= filters.endMonth))),
      )
      .map((period) => period.id),
  );
  const services =
    filters.allowedServiceTypes && filters.allowedServiceTypes.length > 0
      ? filters.allowedServiceTypes
      : VALID_SERVICE_TYPES;

  const [rows, folders, teams] = await Promise.all([
    fetchAllPages<PresenceRow>({
      build: ({ from, to }) =>
        applyPesertaScope(
          supabaseAdmin
            .from("qa_temuan")
            .select("service_type, period_id, profiler_peserta!inner(id, batch_name)")
            .in("tahun", years)
            .eq("is_phantom_padding", false)
            .in("service_type", services)
            .order("id", { ascending: true })
            .range(from, to),
          pesertaScopeFromIds(filters.agentIds),
        ) as unknown as PromiseLike<{
          data: PresenceRow[] | null;
          error: { message: string } | null;
        }>,
    }),
    getAllFolders(),
    loadPeriodTeams(),
  ]);

  // service -> batch -> completed periods with findings
  const presence = new Map<string, Map<string, Set<string>>>();
  for (const row of rows) {
    if (!completed.has(row.period_id) || !row.service_type) continue;
    const batch = row.profiler_peserta
      ? (teams.inPeriod(row.profiler_peserta, row.period_id).batch_name ?? "")
      : "";
    const byBatch = presence.get(row.service_type) ?? new Map();
    presence.set(row.service_type, byBatch);
    const periodIds = byBatch.get(batch) ?? new Set<string>();
    byBatch.set(batch, periodIds);
    periodIds.add(row.period_id);
  }

  const periodCount = (service: string, batches: string[] | null) => {
    const byBatch = presence.get(service);
    if (!byBatch) return 0;
    const union = new Set<string>();
    for (const [batch, periodIds] of byBatch) {
      if (batches && !batches.includes(batch)) continue;
      for (const id of periodIds) union.add(id);
    }
    return union.size;
  };

  const folderBatches = folders.map((folder) => ({
    folderId: folder.id,
    batches: folderBatchNames([folder], folders),
  }));
  const targets: ForecastTarget[] = [];
  for (const serviceType of services) {
    if (periodCount(serviceType, null) < 2) continue;
    targets.push({ serviceType, folderId: null });
    for (const { folderId, batches } of folderBatches) {
      if (periodCount(serviceType, batches) >= 2) {
        targets.push({ serviceType, folderId });
      }
    }
  }
  return targets;
}

type PresenceRow = {
  service_type: string | null;
  period_id: string;
  profiler_peserta: { id: string; batch_name: string | null } | null;
};

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

function extractTotalHistorical(
  data: DashboardData,
): SidakForecastHistoricalPoint[] {
  return data.periodMetrics.map((metric) => {
    const period = data.periods.find((item) => item.id === metric.periodId);
    return {
      periodId: metric.periodId,
      label: metric.label,
      date: period?.created_at ?? "",
      value: metric.total,
    };
  });
}

function extractParameterHistorical(
  data: DashboardData,
): Record<string, SidakForecastHistoricalPoint[]> {
  const periodsByLabel = new Map(
    data.periods.map((period) => [
      `${MONTHS_SHORT[period.month - 1]} ${String(period.year).slice(-2)}`,
      period,
    ]),
  );

  return Object.fromEntries(
    data.paramTrend.datasets
      .filter((dataset) => !dataset.isTotal)
      .map((dataset) => [
        dataset.label,
        data.paramTrend.labels.map((label, index) => {
          const period = periodsByLabel.get(label);
          return {
            periodId: period?.id ?? `label:${label}`,
            label,
            date: period?.created_at ?? "",
            value: dataset.data[index] ?? 0,
          };
        }),
      ]),
  );
}

/**
 * The previous year's points go before each parameter of the selected year.
 * A parameter the previous year never had keeps only its own year.
 */
function prependHistory(
  previous: Record<string, SidakForecastHistoricalPoint[]>,
  current: Record<string, SidakForecastHistoricalPoint[]>,
): Record<string, SidakForecastHistoricalPoint[]> {
  return Object.fromEntries(
    Object.entries(current).map(([label, points]) => [
      label,
      [...(previous[label] ?? []), ...points],
    ]),
  );
}

function buildForecastSeries(
  scope: SidakForecastSeries["scope"],
  historical: SidakForecastHistoricalPoint[],
  horizonMonths: number,
): SidakForecastSeries {
  const { forecast, summary } = calculateForecast(
    historical,
    horizonMonths,
  );
  return {
    scope,
    historical,
    forecast,
    summary,
    status: "ready",
  };
}

function labelMonth(label: string): { month: number; year: number } {
  const [monthLabel, yearLabel] = label.split(" ");
  return {
    month: MONTHS_SHORT.indexOf(monthLabel) + 1,
    year: 2000 + Number.parseInt(yearLabel, 10),
  };
}

/**
 * SES on full-month counts: each period is divided by its weight (December
 * is half a month) before smoothing, and a projected month is multiplied by
 * its own weight. The summary is expressed in the next month's units, so
 * `forecast[0].value - projectedChange` is still the baseline; the direction
 * compares both sides at the same scale and so does not change.
 */
function calculateForecast(
  historical: Array<{ value: number; label: string }>,
  horizon: number,
) {
  const values = historical.map(
    (point) => point.value / periodWeight(labelMonth(point.label).month),
  );
  const level = projectLevel(values);
  const oneStepError = backtestMae(values, 1);

  let { month, year } = labelMonth(historical[historical.length - 1].label);
  const forecast = [];
  let nextWeight = 1;

  for (let step = 1; step <= horizon; step++) {
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
    const weight = periodWeight(month);
    if (step === 1) nextWeight = weight;
    const expectedError = backtestMae(values, step);
    forecast.push({
      label: `${MONTHS_SHORT[month - 1]} ${String(year).slice(-2)}`,
      date: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
      value: roundTo(level * weight, 1),
      expectedError:
        expectedError === null ? null : roundTo(expectedError * weight, 1),
    });
  }

  // The change is measured from the earlier baseline, the same shift that
  // decides the direction, so the sign always agrees with it.
  // Direction is judged on the rounded numbers the API returns.
  const { shift, baseline } = levelShift(values);
  const projectedChange = roundTo(shift * nextWeight, 1);
  const summaryError =
    oneStepError === null ? null : roundTo(oneStepError * nextWeight, 1);
  const projectedChangePercent =
    baseline === 0 ? null : roundTo((shift / baseline) * 100, 1);

  return {
    forecast,
    summary: {
      direction: classifyLevelShift(projectedChange, summaryError),
      projectedChange,
      projectedChangePercent,
      confidence: forecastConfidence(values, oneStepError),
      method: "exponential-smoothing" as const,
      expectedError: summaryError,
      sourcePointCount: values.length,
    },
  };
}

function canonicalizeFilters(filters: SidakTrendForecastRequest["filters"]) {
  return {
    year: filters.year ?? null,
    periodIds: [...(filters.periodIds ?? [])].sort(),
    serviceType: filters.serviceType ?? null,
    folderIds: [...(filters.folderIds ?? [])].sort(),
    batchNames: [...(filters.batchNames ?? [])].sort(),
    startMonth: filters.startMonth ?? null,
    endMonth: filters.endMonth ?? null,
    agentIds: [...(filters.agentIds ?? [])].sort(),
    allowedServiceTypes: [...(filters.allowedServiceTypes ?? [])].sort(),
  };
}

function hashValue(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function generateBatchInsight(
  total: SidakForecastSeries,
  parameters: Record<string, SidakForecastSeries>,
  userId: string,
): Promise<SidakBatchForecastSnapshot["insight"]> {
  const parameterSummary = buildParameterSummary(parameters);
  const { modelId, provider } = resolveModelProvider(
    (await resolveTaskModel("sidak_forecast")).modelId,
  );
  const request = {
    model: modelId,
    thinkingLevel: await resolveAiThinkingLevel("sidak_forecast", modelId),
    userId,
    usageContext: {
      module: "qa-analyzer",
      action: "generate-trend-forecast",
    } satisfies UsageContext,
    systemInstruction: `Anda adalah analis Quality Assurance. Jelaskan snapshot forecast SIDAK secara ringkas dalam Bahasa Indonesia.
Semua series Total Temuan dan parameter adalah JUMLAH TEMUAN/DEFECT, bukan skor kualitas. Aturan utama: penurunan jumlah temuan berarti perbaikan; kenaikan jumlah temuan berarti peningkatan risiko.
Susun parameter dalam tiga blok: Perbaikan Terbesar, Risiko Terbesar, dan Stabil.
Gunakan notasi delta ringkas seperti \`(-9)\` atau \`(+7,3)\` pada setiap item. Jangan menambahkan kata "temuan" setelah angka delta di dalam label.
Delta negatif wajib dijelaskan sebagai temuan berkurang atau membaik. Delta positif wajib dijelaskan sebagai temuan bertambah atau perlu perhatian. Delta nol dijelaskan sebagai stabil.
Jangan pernah menyebut delta negatif sebagai penurunan kualitas, parameter berisiko, atau kondisi yang memburuk.
Angka sudah dihitung secara statistik dan tidak boleh diubah. Soroti perbaikan terbesar dan parameter dengan kenaikan temuan paling berisiko.

Wajib menyusun keluaran dalam urutan heading berikut secara berurutan:
1. ### **Ringkasan Eksekutif**
2. ### **Analisis Parameter**
3. ### **Tindakan yang Dapat Dilakukan**
   Bagian ini wajib ditulis sebagai daftar bernomor (numbered list) dengan baris baru untuk setiap rekomendasi tindakan. Format setiap rekomendasi harus: "1. **Nama Tindakan**: Deskripsi..." (Gunakan tanda titik dua setelah teks tebal). Jangan menggabungkan bagian ini ke dalam satu baris paragraf narasi.
4. ### **Disclaimer**`,
    contents: [
      {
        role: "user" as const,
        parts: [
          {
            text: `Total Temuan: arah ${total.summary.direction}, delta ${formatFindingDelta(total.summary.projectedChange)} (${total.summary.projectedChangePercent ?? "N/A"}%).
Parameter:
${parameterSummary || "- Tidak ada parameter."}`,
          },
        ],
      },
    ],
  };
  const response =
    provider === "gemini"
      ? await generateGeminiContent(request)
      : await generateCompatibleContent(provider, request);

  if (!response.success || !response.text) {
    return { text: null, status: "unavailable" };
  }

  return {
    text: normalizeForecastInsightText(response.text, parameterSummary),
    status: "generated",
  };
}

function buildParameterSummary(
  parameters: Record<string, SidakForecastSeries>,
): string {
  const entries = Object.values(parameters).map((series) => ({
    label: series.scope.label,
    change: series.summary.projectedChange,
    direction: series.summary.direction,
  }));

  const improving = entries
    .filter((entry) => entry.direction === "down")
    .sort((a, b) => a.change - b.change);
  const risky = entries
    .filter((entry) => entry.direction === "up")
    .sort((a, b) => b.change - a.change);
  const stable = entries
    .filter((entry) => entry.direction === "stable")
    .sort((a, b) => a.label.localeCompare(b.label));

  return [
    formatParameterBlock("Perbaikan Terbesar", improving, "membaik"),
    formatParameterBlock("Risiko Terbesar", risky, "berisiko"),
    formatParameterBlock("Stabil", stable, "stabil"),
  ].join("\n\n");
}

function formatParameterBlock(
  title: string,
  entries: Array<{ label: string; change: number }>,
  status: string,
): string {
  const lines = entries.length
    ? entries.map(
        (entry) =>
          `- ${entry.label} (${formatFindingDelta(entry.change)}): ${status}`,
      )
    : [`- Tidak ada parameter ${status}.`];

  return `**${title}:**\n${lines.join("\n")}`;
}

function formatFindingDelta(change: number): string {
  const sign = change > 0 ? "+" : "";
  const rounded = roundTo(change, 1);
  return Number.isInteger(rounded)
    ? `${sign}${rounded}`
    : `${sign}${String(rounded).replace(".", ",")}`;
}

function normalizeForecastInsightText(
  text: string,
  parameterSummary: string,
): string {
  const parameterHeading = "### **Analisis Parameter**";
  const normalizedParameterBlock = `${parameterHeading}\n${parameterSummary}`;

  const parameterHeadingPattern = /^###\s+\*\*Analisis Parameter\*\*\s*$/m;
  const parameterHeadingMatch = text.match(parameterHeadingPattern);
  if (parameterHeadingMatch?.index != null) {
    const sectionStart = parameterHeadingMatch.index;
    const nextHeadingMatch = text
      .slice(sectionStart + parameterHeadingMatch[0].length)
      .match(/\n###\s+\*\*[^*]+\*\*\s*$/m);
    const sectionEnd =
      nextHeadingMatch?.index != null
        ? sectionStart +
          parameterHeadingMatch[0].length +
          nextHeadingMatch.index +
          1
        : text.length;

    return [
      text.slice(0, sectionStart).trimEnd(),
      normalizedParameterBlock,
      text.slice(sectionEnd).trimStart(),
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  const insertionPattern =
    /^###\s+\*\*(Tindakan yang Dapat Dilakukan|Disclaimer)\*\*\s*$/m;
  const insertionMatch = text.match(insertionPattern);
  if (insertionMatch?.index != null) {
    return `${text.slice(0, insertionMatch.index).trimEnd()}\n\n${normalizedParameterBlock}\n\n${text.slice(insertionMatch.index).trimStart()}`;
  }

  return `${text.trimEnd()}\n\n${normalizedParameterBlock}`;
}
