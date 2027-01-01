import { historyFields, periodDuty, type History } from "../employment";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { roundTo } from "../../lib/math-utils";
import { UserFacingError } from "../../lib/user-facing-error";
import { getPeriods, getIndicators } from "./period-indicator";
import { getAllServiceWeights } from "./period-scoring-context";
import {
  getSidakSessionSelection,
  sessionCutoffForPeriod,
} from "./scoring-policy";
import { getScoreRows } from "./dashboard-aggregation";
import {
  calculateQAScoreFromTemuan,
  DEFAULT_SERVICE_WEIGHTS,
  isServiceType,
} from "../../lib/scoring";
import { resolveFolderFiltersByIds } from "./access-scope";
import { loadPeriodTeams } from "./period-teams";
import { isAgentExcluded } from "./agent-directory";
import {
  backtestMae,
  classifyRateShift,
  forecastConfidence,
  forecastHistoryYears,
  periodWeight,
  projectLevel,
  recentRateShift,
} from "./forecast-method";
import {
  formatSidakForecastPeriod,
  getSidakOpenForecastPeriod,
  isBeforeSidakPeriod,
} from "@trainers/types";
import type {
  ServiceType,
  SidakAgentForecastEntry,
  SidakAgentForecastRequest,
  SidakAgentForecastResponse,
  SidakAgentForecastHistoricalPoint,
  PhotoFrameValue,
} from "@trainers/types";

type ForecastRow = {
  peserta_id: string;
  period_id: string;
  indicator_id: string;
  nilai: number;
  service_type: string | null;
  no_tiket: string | null;
  tanggal_layanan: string | null;
  is_phantom_padding: boolean | null;
  is_countable: boolean;
  profiler_peserta: History & {
    id: string;
    nama: string | null;
    tim: string | null;
    batch_name: string | null;
    jabatan: string | null;
    foto_url: string | null;
    photo_frame: PhotoFrameValue | null;
  } | null;
};

type ForecastContext = {
  request: SidakAgentForecastRequest;
  accessibleAgentIds?: string[] | null;
  allowedServiceTypes?: ServiceType[] | null;
};

export async function generateSidakAgentForecast(
  context: ForecastContext,
): Promise<SidakAgentForecastResponse> {
  const now = new Date();
  const cutoff = getSidakOpenForecastPeriod(now);
  const year = context.request.year ?? cutoff.year;
  const serviceType = normalizeServiceType(
    context.request.serviceType ?? "call",
  );
  const allowedServiceTypes =
    context.allowedServiceTypes && context.allowedServiceTypes.length > 0
      ? context.allowedServiceTypes
      : null;

  if (allowedServiceTypes && !allowedServiceTypes.includes(serviceType)) {
    throw new UserFacingError("Layanan SIDAK tidak tersedia untuk scope Anda.");
  }

  // A window that starts in January carries the previous year as history;
  // only the selected year is limited to the month range.
  const years = forecastHistoryYears(year, context.request.startMonth);
  const periods = await getPeriods();
  const filteredPeriods = periods
    .filter((period) => years.includes(period.year) && isBeforeSidakPeriod(period, cutoff))
    .filter(
      (period) =>
        period.year < year ||
        ((context.request.startMonth == null || period.month >= context.request.startMonth) &&
          (context.request.endMonth == null || period.month <= context.request.endMonth)),
    )
    .sort((left, right) => left.year - right.year || left.month - right.month);

  const latestPeriod = filteredPeriods.at(-1);
  // Projections are for the period after the window's latest one.
  const nextWeight = periodWeight(
    latestPeriod === undefined ? 0 : (latestPeriod.month % 12) + 1,
  );
  const latestPeriodLabel =
    latestPeriod?.label ??
    formatSidakForecastPeriod(latestPeriod ?? {
      year,
      month: context.request.endMonth ?? context.request.startMonth ?? cutoff.month,
    });

  const indicators = await getIndicators(serviceType);
  const weightsResult = await getAllServiceWeights();
  if (weightsResult.error) {
    throw new Error(weightsResult.error.message);
  }
  const activeWeight =
    weightsResult.data?.find((weight) => weight.service_type === serviceType) ??
    DEFAULT_SERVICE_WEIGHTS[serviceType];

  const folderNames =
    context.request.folderIds && context.request.folderIds.length > 0
      ? await resolveFolderFiltersByIds(context.request.folderIds)
      : null;

  const rows = await fetchAllPages<ForecastRow>({
    build: ({ from, to }) => {
      let query: any = supabaseAdmin
        .from("qa_temuan")
        .select(
          `peserta_id, period_id, indicator_id, nilai, service_type, no_tiket, tanggal_layanan, is_phantom_padding, is_countable, profiler_peserta!inner(id, nama, tim, batch_name, jabatan, foto_url, photo_frame,${historyFields})`,
        )
        .in("tahun", years)
        .eq("service_type", serviceType)
        .order("period_id", { ascending: true })
        .order("peserta_id", { ascending: true })
        .order("id", { ascending: true });

      if (allowedServiceTypes && allowedServiceTypes.length > 0) {
        query = query.in("service_type", allowedServiceTypes);
      }
      if (context.accessibleAgentIds && context.accessibleAgentIds.length > 0) {
        query = query.in("peserta_id", context.accessibleAgentIds);
      }
      return query.range(from, to) as PromiseLike<{
        data: ForecastRow[] | null;
        error: { message: string } | null;
      }>;
    },
  });

  const periodMap = new Map(filteredPeriods.map((period) => [period.id, period]));
  const rowsByAgent = new Map<string, ForecastRow[]>();
  for (const row of rows) {
    if (!periodMap.has(row.period_id)) continue;
    if (!rowsByAgent.has(row.peserta_id)) {
      rowsByAgent.set(row.peserta_id, []);
    }
    rowsByAgent.get(row.peserta_id)!.push(row);
  }

  const entries: SidakAgentForecastEntry[] = [];
  const selection = await getSidakSessionSelection();
  const teams = await loadPeriodTeams();
  const teamNames = folderNames?.filterNames.length
    ? new Set(folderNames.filterNames)
    : null;
  const projectedPeriod = latestPeriod && {
    year: latestPeriod.month === 12 ? latestPeriod.year + 1 : latestPeriod.year,
    month: (latestPeriod.month % 12) + 1,
  };

  for (const [agentId, agentRows] of rowsByAgent) {
    const agent = agentRows[0]?.profiler_peserta;
    if (!agent) continue;
    // Agents who will not work in the projected period have no forecast.
    if (
      projectedPeriod &&
      periodDuty(agent, projectedPeriod.year, projectedPeriod.month) === "none"
    )
      continue;
    // A forecast belongs to the team of the projected period; the agent's
    // whole history still feeds it.
    const team = projectedPeriod ? teams.at(agent, projectedPeriod) : agent;
    if (teamNames && !teamNames.has(team.batch_name ?? "")) continue;
    // People who are SIDAK staff today are no longer audited as agents.
    if (isAgentExcluded(agent.tim, agent.batch_name, agent.jabatan)) continue;

    const rowsByPeriod = new Map<string, ForecastRow[]>();
    for (const row of agentRows) {
      if (!rowsByPeriod.has(row.period_id)) rowsByPeriod.set(row.period_id, []);
      rowsByPeriod.get(row.period_id)!.push(row);
    }

    const historical: SidakAgentForecastHistoricalPoint[] = [];
    const findingsTrendValues: number[] = [];
    const findingsWeights: number[] = [];

    for (const period of filteredPeriods) {
      const periodRows = rowsByPeriod.get(period.id) ?? [];
      if (periodRows.length === 0) continue;

      // Findings count — dihitung SEBELUM score check, independen!
      const findingRows = periodRows.filter((row) => row.is_countable);
      findingsTrendValues.push(findingRows.length);
      findingsWeights.push(periodWeight(period.month));

      const scoreRows = getScoreRows(periodRows as any);
      const scoreResult = calculateQAScoreFromTemuan(
        indicators,
        scoreRows as any,
        activeWeight,
        { excludeServiceBefore: sessionCutoffForPeriod(period, selection) },
      );
      if (!scoreResult) continue;

      const criticalFindingsCount = findingRows.filter((row) => {
        const indicator = indicators.find((item) => item.id === row.indicator_id);
        return indicator?.category === "critical";
      }).length;

      historical.push({
        periodId: period.id,
        label: period.label ?? formatSidakForecastPeriod(period),
        date: period.created_at ?? new Date(Date.UTC(period.year, period.month - 1, 1)).toISOString(),
        score: roundTo(scoreResult.finalScore, 2),
        findingsCount: findingRows.length,
        criticalFindingsCount,
      });
    }

    if (historical.length === 0) continue;

    const latest = historical[historical.length - 1];
    const projectedScore = clampScore(
      projectLevel(historical.map((point) => point.score)),
    );
    // Counts are smoothed per full month (December is half a month).
    const fullMonthFindings = findingsTrendValues.map(
      (value, index) => value / findingsWeights[index],
    );
    const projectedFindings = clampCount(
      projectLevel(fullMonthFindings) * nextWeight,
    );
    const projectedCriticalFindings = clampCount(
      projectLevel(
        historical.map(
          (point) =>
            point.criticalFindingsCount /
            periodWeight(periodMonth(filteredPeriods, point.periodId)),
        ),
      ) * nextWeight,
    );
    const projectedScoreChange = roundTo(projectedScore - latest.score, 2);
    const projectedFindingsChange = roundTo(
      projectedFindings - latest.findingsCount,
      2,
    );
    const projectedCriticalFindingsChange = roundTo(
      projectedCriticalFindings - latest.criticalFindingsCount,
      2,
    );

    const rawFindingsError = backtestMae(fullMonthFindings, 1);
    const findingsError =
      rawFindingsError === null ? null : roundTo(rawFindingsError, 2);
    const rateShift = recentRateShift(findingsTrendValues, findingsWeights);
    const findingsTrend = roundTo(rateShift.shift, 2);
    const confidence = forecastConfidence(fullMonthFindings, findingsError);
    const forecastStatus = classifyStatus(
      rateShift.z,
      findingsError,
      historical.length,
    );

    entries.push({
      agentId,
      nama: agent.nama ?? "Unknown",
      tim: team.tim ?? "",
      batchName: team.batch_name ?? "",
      jabatan: agent.jabatan ?? null,
      foto_url: agent.foto_url ?? null,
      photo_frame: agent.photo_frame ?? null,
      latestPeriodLabel: latest.label,
      latestScore: latest.score,
      latestFindingsCount: latest.findingsCount,
      latestCriticalFindingsCount: latest.criticalFindingsCount,
      projectedScore,
      projectedScoreChange,
      projectedFindings,
      projectedFindingsChange,
      findingsTrend,
      projectedCriticalFindings,
      projectedCriticalFindingsChange,
      sourcePointCount: historical.length,
      forecastStatus,
      confidence,
      historical,
    });
  }

  const improvingAgents = entries
    .filter((entry) => entry.forecastStatus === "improving")
    .sort((left, right) => left.findingsTrend - right.findingsTrend);
  const decliningAgents = entries
    .filter((entry) => entry.forecastStatus === "declining")
    .sort((left, right) => right.findingsTrend - left.findingsTrend);
  const stableAgents = entries
    .filter((entry) => entry.forecastStatus === "stable")
    .sort(
      (left, right) =>
        Math.abs(left.findingsTrend) - Math.abs(right.findingsTrend),
    );
  const watchlistAgents = entries
    .filter((entry) => entry.forecastStatus === "insufficient_data")
    .sort((left, right) => right.sourcePointCount - left.sourcePointCount);

  return {
    improvingAgents,
    decliningAgents,
    stableAgents,
    watchlistAgents,
    summary: {
      totalEligible: entries.length,
      improvingCount: improvingAgents.length,
      decliningCount: decliningAgents.length,
      stableCount: stableAgents.length,
      watchlistCount: watchlistAgents.length,
      latestPeriodLabel,
    },
  };
}

/** Scored periods an agent needs before a direction is called. */
const MIN_STATUS_PERIODS = 3;

/**
 * Findings that rise are a decline. Without three scored periods (and so a
 * backtest error) there is not enough history to call a direction.
 */
function classifyStatus(
  rateShiftZ: number,
  findingsError: number | null,
  scoredPeriods: number,
): SidakAgentForecastEntry["forecastStatus"] {
  if (findingsError === null || scoredPeriods < MIN_STATUS_PERIODS) {
    return "insufficient_data";
  }
  const direction = classifyRateShift(rateShiftZ);
  if (direction === "up") return "declining";
  if (direction === "down") return "improving";
  return "stable";
}

function periodMonth(
  periods: Array<{ id: string; month: number }>,
  periodId: string,
): number {
  return periods.find((period) => period.id === periodId)?.month ?? 0;
}

function clampScore(value: number): number {
  return roundTo(Math.max(0, Math.min(100, value)), 2);
}

function clampCount(value: number): number {
  return roundTo(Math.max(0, value), 2);
}

function normalizeServiceType(serviceType: string): ServiceType {
  return isServiceType(serviceType) ? serviceType : "call";
}
