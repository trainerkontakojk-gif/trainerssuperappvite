import { createHash } from "node:crypto";
import type {
  DashboardData,
  ServiceType,
  SidakBatchForecastSnapshot,
  SidakForecastHistoricalPoint,
  SidakForecastSeries,
  SidakForecastLookupResult,
} from "@trainers/types";
import {
  getSidakCalendarMonth,
  getSidakOpenForecastPeriod,
} from "@trainers/types";
import { SIDAK_FORECAST_MODEL } from "../../lib/ai-models";
import { resolveTaskModel } from "../../lib/ai-model-policy";
import { generateGeminiContent } from "../../lib/gemini";
import { resolveAiThinkingLevel } from "../../lib/ai-thinking-policy";
import { roundTo } from "../../lib/math-utils";
import { getDashboardData } from "./dashboard-data";
import {
  backtestMae,
  classifyLevelShift,
  forecastConfidence,
  levelShift,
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

const FORECAST_CONTRACT_VERSION = "exponential-smoothing-v3";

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
  const [dashboardData, stored] = await Promise.all([
    getDashboardData({
      period_ids: req.filters.periodIds,
      service_type: req.filters.serviceType,
      folder_ids: req.filters.folderIds,
      year: req.filters.year ?? getSidakCalendarMonth(now).year,
      forecastCutoff: getSidakOpenForecastPeriod(now),
      startMonth: req.filters.startMonth,
      endMonth: req.filters.endMonth,
      agent_ids: req.filters.agentIds,
      allowedServiceTypes: req.filters.allowedServiceTypes,
      // Staff are no longer audited, so their past findings would skew the
      // projection of the team's coming months.
      excludeStaff: true,
    }),
    req.forceRefresh
      ? { fingerprints: [] as string[], complete: true }
      : listForecastFingerprints({ filterKey, horizonMonths }),
  ]);

  const totalHistorical = extractTotalHistorical(dashboardData);
  if (totalHistorical.length < 2) {
    if (req.cacheOnly && !req.forceRefresh) {
      return {
        status: stored.fingerprints.length > 0 ? "stale" : "missing",
        snapshot: null,
      };
    }
    throw new Error(
      "Data historis tidak cukup untuk melakukan prediksi (minimal 2 periode QA selesai).",
    );
  }

  const parameterHistorical = extractParameterHistorical(dashboardData);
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
      };
    }
    if (req.cacheOnly) {
      return {
        status: stored.fingerprints.length > 0 ? "stale" : "missing",
        snapshot: null,
      };
    }
  }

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

  const insight = await generateBatchInsight(total, parameters, req.userId);
  const generatedAt = new Date().toISOString();
  const payload: SidakBatchForecastSnapshot = {
    series: { total, parameters },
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
  };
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

function calculateForecast(
  historical: Array<{ value: number; label: string }>,
  horizon: number,
) {
  const values = historical.map((point) => point.value);
  const projected = roundTo(projectLevel(values), 1);
  const oneStepError = backtestMae(values, 1);

  const lastLabel = historical[historical.length - 1].label;
  const [lastMonthLabel, lastYearLabel] = lastLabel.split(" ");
  let month = MONTHS_SHORT.indexOf(lastMonthLabel) + 1;
  let year = 2000 + Number.parseInt(lastYearLabel, 10);
  const forecast = [];

  for (let step = 1; step <= horizon; step++) {
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
    const expectedError = backtestMae(values, step);
    forecast.push({
      label: `${MONTHS_SHORT[month - 1]} ${String(year).slice(-2)}`,
      date: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
      value: projected,
      expectedError: expectedError === null ? null : roundTo(expectedError, 1),
    });
  }

  // The change is measured from the earlier baseline, the same shift that
  // decides the direction, so the sign always agrees with it.
  // Direction is judged on the rounded numbers the API returns.
  const { shift, baseline } = levelShift(values);
  const projectedChange = roundTo(shift, 1);
  const summaryError = oneStepError === null ? null : roundTo(oneStepError, 1);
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
  const { modelId } = await resolveTaskModel("sidak_forecast");
  const response = await generateGeminiContent({
    model: modelId || SIDAK_FORECAST_MODEL,
    thinkingLevel: await resolveAiThinkingLevel(
      "sidak_forecast",
      modelId || SIDAK_FORECAST_MODEL,
    ),
    userId,
    usageContext: {
      module: "qa-analyzer",
      action: "generate-trend-forecast",
    },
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
        role: "user",
        parts: [
          {
            text: `Total Temuan: arah ${total.summary.direction}, delta ${formatFindingDelta(total.summary.projectedChange)} (${total.summary.projectedChangePercent ?? "N/A"}%).
Parameter:
${parameterSummary || "- Tidak ada parameter."}`,
          },
        ],
      },
    ],
  });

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
