import { applyPesertaScope, pesertaScopeFromIds } from "../access/scope";
import { supabaseAdmin } from "../../lib/supabase";
import type {
  DashboardAgentWithMetrics,
  DashboardTemuanRow,
} from "./dashboard-types";
import {
  getDashboardServiceLabel,
  toDashboardTemuanRows,
  toDashboardWeightMap,
  toParetoCategory,
  withDashboardAgentMetrics,
} from "./dashboard-types";
import { groupTemuanByAgent, getScoreRows } from "./dashboard-aggregation";
import { buildDashboardTrends } from "./dashboard-trends";
import {
  buildDashboardInsights,
  getDashboardParameterChanges,
  splitRunningPeriod,
} from "./dashboard-insights";
import {
  calculateQAScoreFromTemuan,
  DEFAULT_SERVICE_WEIGHTS,
  isServiceType,
  VALID_SERVICE_TYPES,
} from "../../lib/scoring";
import type {
  ServiceType,
  DashboardData,
  DashboardSummary,
  TopAgentData,
  ParetoData,
  DashboardInsightAgent,
  QAIndicator,
} from "@trainers/types";
import { formatQAIndicatorName, getSidakOpenPeriod, isBeforeSidakPeriod } from "@trainers/types";
import {
  countFindingTickets,
  emptyDashboardResponse,
  SIDAK_COMPLIANCE_TARGET,
  availableYearsFromPeriods,
} from "./shared-constants";
import { roundTo } from "../../lib/math-utils";
import { fetchAllByIdPartitions } from "../../lib/supabase-pagination";
import {
  getDashboardPeserta,
  getYearTemuanRows,
  pesertaScopeFilter,
  TEMUAN_ROW_COLUMNS,
  type CachedTemuanRow,
} from "./temuan-row-cache";
import { resolveFolderFiltersByIds } from "./access-scope";
import { getFolderOptions } from "./folder-options";
import { loadPeriodTeams, type Team } from "./period-teams";
import { getPeriods, getIndicators } from "./period-indicator";
import { getSoftDeletedPesertaIds, isAgentExcluded } from "./agent-directory";
import {
  createPeriodScoringLoaders,
  getAllServiceWeights,
  loadPeriodScoringContext,
  normalizePeriodScoringRows,
  type PeriodScoringContext,
  type PeriodScoringRow,
} from "./period-scoring-context";
import { loadSessionCutoffResolver } from "./scoring-policy";

const PAGINATION_STEP = 1000;

export function resolveDashboardIndicator(
  row: PeriodScoringRow,
  context: PeriodScoringContext,
  indicators: QAIndicator[],
): QAIndicator | undefined {
  const [normalized] = normalizePeriodScoringRows([row], context);
  return (normalized
    ? context.indicators.find((indicator) => indicator.id === normalized.indicator_id)
    : undefined) ?? indicators.find((indicator) => indicator.id === row.indicator_id);
}

type TemuanFilter = {
  service_type?: string;
  period_ids?: string[];
  year?: number;
  peserta_id?: string;
  agent_ids?: string[];
  excludedIds: string[];
  allowedSvcs?: ServiceType[] | null;
};

/** The URL filters of `fetchTemuanRows`, applied to a cached year in memory. */
function filterYearRows(
  rows: CachedTemuanRow[],
  opts: TemuanFilter,
): DashboardTemuanRow[] {
  const service =
    opts.service_type && opts.service_type !== "all" ? opts.service_type : null;
  const allowed =
    !service && opts.allowedSvcs ? new Set<string>(opts.allowedSvcs) : null;
  const periods = opts.period_ids?.length ? new Set(opts.period_ids) : null;
  const inScope = pesertaScopeFilter(opts.agent_ids);
  const excluded = new Set(opts.excludedIds);
  return rows.filter(
    (row) =>
      (!service || row.service_type === service) &&
      (!allowed ||
        (row.service_type != null && allowed.has(row.service_type))) &&
      (!periods || periods.has(row.period_id)) &&
      inScope(row.peserta_id) &&
      !excluded.has(row.peserta_id),
  );
}

// Uncached path: a single agent (`peserta_id`) or no year.
function fetchTemuanRows(opts: TemuanFilter): Promise<DashboardTemuanRow[]> {
  // Keyset pagination: each page starts after the last id, so later pages do
  // not rescan the rows earlier pages already returned (OFFSET does). The id
  // slices are walked in parallel to cut the sequential round trips.
  return fetchAllByIdPartitions<DashboardTemuanRow>({
    pageSize: PAGINATION_STEP,
    build: ({ fromId, beforeId, afterId, limit }) => {
      let query = supabaseAdmin
        .from("qa_temuan")
        .select(TEMUAN_ROW_COLUMNS)
        .gte("id", fromId)
        .order("id", { ascending: true })
        .limit(limit);
      if (beforeId) query = query.lt("id", beforeId);
      if (afterId) query = query.gt("id", afterId);

      if (opts.service_type && opts.service_type !== "all") {
        query = query.eq("service_type", opts.service_type);
      } else if (opts.allowedSvcs) {
        query = query.in("service_type", opts.allowedSvcs);
      }
      if (opts.period_ids && opts.period_ids.length > 0) {
        query = query.in("period_id", opts.period_ids);
      }
      if (opts.year) {
        query = query.eq("tahun", opts.year);
      }
      if (opts.peserta_id) {
        query = query.eq("peserta_id", opts.peserta_id);
      }
      query = applyPesertaScope(
        query,
        pesertaScopeFromIds(opts.agent_ids),
        "peserta_id",
      );
      if (opts.excludedIds.length > 0) {
        query = query.not(
          "peserta_id",
          "in",
          `(${opts.excludedIds.join(",")})`,
        );
      }

      return query as unknown as PromiseLike<{
        data: DashboardTemuanRow[] | null;
        error: { message: string } | null;
      }>;
    },
  });
}

async function fetchAllTemuan(opts: {
  service_type?: string;
  period_ids?: string[];
  year?: number;
  peserta_id?: string;
  agent_ids?: string[];
  folderNames?: string[] | null;
  team?: (team: Team) => boolean;
  excludedIds: string[];
  allowedSvcs?: ServiceType[] | null;
  excludeStaff?: boolean;
}): Promise<DashboardTemuanRow[]> {
  if (opts.service_type && opts.service_type !== "all") {
    if (
      opts.allowedSvcs &&
      !opts.allowedSvcs.includes(opts.service_type as ServiceType)
    ) {
      return [];
    }
  }

  const temuanPromise =
    opts.year && Number.isInteger(opts.year) && !opts.peserta_id
      ? getYearTemuanRows(opts.year).then((rows) => filterYearRows(rows, opts))
      : fetchTemuanRows(opts);
  // Peserta are read once and attached in memory: embedding them in every
  // temuan row made the read ~40% slower.
  const [rows, peserta, teams] = await Promise.all([
    temuanPromise,
    getDashboardPeserta(),
    loadPeriodTeams(),
  ]);

  // Staff exclusion follows today's profile, not the team of the period.
  const pesertaById = new Map(
    peserta
      .filter(
        (p) =>
          !opts.excludeStaff ||
          !isAgentExcluded(p.tim, p.batch_name, p.jabatan),
      )
      .map((p) => [p.id, p]),
  );
  // Teams filter in memory rather than as a `peserta_id` list in the URL,
  // which would grow with team size; the service filter already narrows rows.
  const folderNames = opts.folderNames?.length
    ? new Set(opts.folderNames)
    : null;
  const filtered = folderNames !== null || opts.team !== undefined;
  return teams.attach(
    rows,
    pesertaById,
    filtered
      ? (team) =>
          (!folderNames || folderNames.has(team.batch_name ?? "")) &&
          (!opts.team || opts.team(team))
      : undefined,
  );
}

export async function getDashboardData(params: {
  period_ids?: string[];
  service_type?: string;
  folder_ids?: string[];
  year?: number;
  peserta_id?: string;
  agent_ids?: string[];
  showArchived?: boolean;
  startMonth?: number;
  endMonth?: number;
  allowedServiceTypes?: ServiceType[];
  limit?: number;
  /** Keeps findings whose agent was in a matching team in that period. */
  team?: (team: Team) => boolean;
  /**
   * Drops people who are SIDAK staff today (`isAgentExcluded`). Dashboard
   * totals keep every audited row, so a staff member still counts in the
   * months they were audited as an agent; the agent ranking and the team
   * forecast pass this.
   */
  excludeStaff?: boolean;
  /** First open QA period when loading data for the forecast. */
  forecastCutoff?: { year: number; month: number };
}): Promise<DashboardData> {
  // Only soft-deleted ids go to the database filter; staff are dropped in
  // fetchAllTemuan from the joined peserta columns when `excludeStaff` is set.
  const [periods, indicators, weights, excludedIds, folderFilter] =
    await Promise.all([
      getPeriods(),
      getIndicators(),
      getAllServiceWeights(),
      params.showArchived ? [] : getSoftDeletedPesertaIds(),
      params.folder_ids && params.folder_ids.length > 0
        ? resolveFolderFiltersByIds(params.folder_ids)
        : null,
    ]);

  const allowedSvcs =
    params.allowedServiceTypes && params.allowedServiceTypes.length > 0
      ? params.allowedServiceTypes
      : null;

  const folderNames = folderFilter?.filterNames ?? null;

  if (params.service_type && params.service_type !== "all") {
    if (
      allowedSvcs &&
      !allowedSvcs.includes(params.service_type as ServiceType)
    ) {
      return emptyDashboardResponse(periods);
    }
  }

  // A month range narrows every panel (top agents, Pareto, donut), not only
  // the trend, so resolve it to that year's periods before fetching.
  const hasMonthRange =
    params.startMonth !== undefined || params.endMonth !== undefined;
  let periodIds = params.period_ids;
  if (!periodIds?.length && params.year !== undefined && hasMonthRange) {
    periodIds = periods
      .filter(
        (p) =>
          p.year === params.year &&
          (params.startMonth === undefined || p.month >= params.startMonth) &&
          (params.endMonth === undefined || p.month <= params.endMonth),
      )
      .map((p) => p.id);
  }

  if (params.forecastCutoff) {
    const cutoff = params.forecastCutoff;
    const selected = periodIds ? new Set(periodIds) : null;
    periodIds = periods
      .filter((period) =>
        isBeforeSidakPeriod(period, cutoff) && (!selected || selected.has(period.id)),
      )
      .map((period) => period.id);
  }

  // Service options come from the active SIDAK master/scope, not from rows in
  // the currently selected period, folder, or service.
  const allTemuan =
    periodIds && periodIds.length === 0
      ? []
      : await fetchAllTemuan({
          service_type: params.service_type,
          period_ids: periodIds,
          year: params.year,
          peserta_id: params.peserta_id,
          agent_ids: params.agent_ids,
          folderNames,
          team: params.team,
          excludedIds,
          allowedSvcs,
          excludeStaff: params.excludeStaff,
        });
  const rows = toDashboardTemuanRows(allTemuan);

  const weightMap = toDashboardWeightMap(weights?.data);

  // 1. Find all unique combinations of (service_type, period_id) in rows
  const uniqueCombos = new Set<string>();
  for (const r of rows) {
    if (r.service_type && r.period_id) {
      uniqueCombos.add(`${r.service_type}:${r.period_id}`);
    }
  }

  // 2. Resolve one canonical scoring context per (service_type, period_id).
  const scoringContextMap = new Map<string, PeriodScoringContext>();
  const scoringLoaders = createPeriodScoringLoaders(periods);
  const sessionCutoffFor = await loadSessionCutoffResolver(periods);
  await Promise.all(
    Array.from(uniqueCombos).map(async (combo) => {
      const separator = combo.lastIndexOf(":");
      const rawService = combo.slice(0, separator);
      const periodId = combo.slice(separator + 1);
      if (!isServiceType(rawService)) {
        throw new Error(`Layanan SIDAK tidak valid: ${rawService}`);
      }
      const fallbackWeight =
        weightMap[rawService] ?? DEFAULT_SERVICE_WEIGHTS[rawService];
      const context = await loadPeriodScoringContext(
        rawService,
        periodId,
        indicators,
        fallbackWeight,
        scoringLoaders,
      );
      scoringContextMap.set(combo, context);
    }),
  );

  const getScoringContext = (
    serviceType: string | null | undefined,
    periodId: string,
  ): PeriodScoringContext => {
    if (!isServiceType(serviceType)) {
      throw new Error(`Layanan SIDAK tidak valid: ${serviceType ?? ""}`);
    }
    const context = scoringContextMap.get(`${serviceType}:${periodId}`);
    if (!context) {
      throw new Error(
        `Konteks scoring SIDAK tidak ditemukan: ${serviceType}:${periodId}`,
      );
    }
    return context;
  };

  const findIndicatorForRow = (
    row: DashboardTemuanRow,
    context: PeriodScoringContext,
  ) => resolveDashboardIndicator(row, context, indicators);

  const auditedAgents = groupTemuanByAgent(rows);
  const auditedAgentsWithMetrics: DashboardAgentWithMetrics[] = [];
  let totalFindings = 0;
  const countableFindingRows: DashboardTemuanRow[] = [];
  let totalScore = 0;
  let zeroErrorCount = 0;
  let complianceCount = 0;

  const serviceDefects: Record<string, number> = {};
  const paretoMap = new Map<
    string,
    { name: string; count: number; cat: ParetoData["category"] }
  >();
  let criticalCount = 0;
  let nonCriticalCount = 0;

  for (const agent of auditedAgents) {
    // Group this agent's rows by period_id
    const rowsByPeriod = new Map<string, DashboardTemuanRow[]>();
    for (const r of agent.rows) {
      if (!rowsByPeriod.has(r.period_id)) {
        rowsByPeriod.set(r.period_id, []);
      }
      rowsByPeriod.get(r.period_id)!.push(r);
    }

    let agentScoreSum = 0;
    let agentPeriodsCount = 0;
    let agentFindings = 0;
    let agentCriticalFindings = 0;
    let agentSessions = 0;
    const agentParameterFindings: Record<string, number> = {};
    let hasCritical = false;

    for (const [pid, periodRows] of rowsByPeriod) {
      const svc = periodRows[0]?.service_type ?? "call";
      const context = getScoringContext(svc, pid);
      const scoreRows = normalizePeriodScoringRows(
        getScoreRows(periodRows),
        context,
      );
      const score = calculateQAScoreFromTemuan(
        context.indicators,
        scoreRows,
        context.weight,
        { excludeServiceBefore: sessionCutoffFor(pid) },
      );

      agentScoreSum += score.finalScore;
      agentPeriodsCount++;
      agentSessions += score.sessionCount;

      const findingRows = periodRows.filter((r) => r.is_countable);
      agentFindings += findingRows.length;
      countableFindingRows.push(...findingRows);

      const agentServiceType = svc;
      serviceDefects[agentServiceType] =
        (serviceDefects[agentServiceType] ?? 0) + findingRows.length;

      const periodHasCritical = periodRows.some((r) => {
        if (r.is_phantom_padding === true) return false;
        if (r.nilai === null || r.nilai === undefined || Number(r.nilai) !== 0)
          return false;
        const ind = findIndicatorForRow(r, context);
        return ind?.category === "critical";
      });
      if (periodHasCritical) hasCritical = true;

      for (const row of findingRows) {
        const ind = findIndicatorForRow(row, context);
        if (ind) {
          const key = formatQAIndicatorName(ind);
          agentParameterFindings[key] = (agentParameterFindings[key] ?? 0) + 1;
          paretoMap.set(key, {
            name: key,
            count: (paretoMap.get(key)?.count ?? 0) + 1,
            cat: toParetoCategory(ind.category),
          });
          if (ind.category === "critical") {
            criticalCount++;
            agentCriticalFindings++;
          } else if (ind.category === "non_critical") nonCriticalCount++;
        }
      }
    }

    const finalAgentScore =
      agentPeriodsCount > 0 ? agentScoreSum / agentPeriodsCount : 100;

    auditedAgentsWithMetrics.push(
      withDashboardAgentMetrics(agent, {
        finalAgentScore,
        agentFindings,
        hasCritical,
        criticalFindings: agentCriticalFindings,
        sessions: agentSessions,
        parameterFindings: agentParameterFindings,
      }),
    );

    totalFindings += agentFindings;
    totalScore += finalAgentScore;

    if (agentFindings === 0) zeroErrorCount++;
    if (finalAgentScore >= SIDAK_COMPLIANCE_TARGET) complianceCount++;
  }

  const trends = buildDashboardTrends({
    periods,
    rows,
    indicators,
    weightMap,
    year: params.year ?? getSidakOpenPeriod().year,
    startMonth: params.startMonth,
    endMonth: params.endMonth,
    isCountableFinding: (row) => row.is_countable,
    calculateScore: (scoreRows, serviceType, periodId) => {
      const context = getScoringContext(serviceType, periodId);
      return calculateQAScoreFromTemuan(
        context.indicators,
        normalizePeriodScoringRows(scoreRows, context),
        context.weight,
        { excludeServiceBefore: sessionCutoffFor(periodId) },
      ).finalScore;
    },
  });

  const totalAgents = auditedAgents.length;

  let summary: DashboardSummary;
  if (
    params.period_ids?.length === 1 &&
    params.service_type &&
    params.service_type !== "all"
  ) {
    summary = {
      totalDefects: totalFindings,
      totalTickets: countFindingTickets(countableFindingRows),
      zeroErrorRate: roundTo(
        totalAgents > 0 ? (zeroErrorCount / totalAgents) * 100 : 0,
        2,
      ),
      avgAgentScore: roundTo(totalAgents > 0 ? totalScore / totalAgents : 0, 2),
      complianceRate: roundTo(
        totalAgents > 0 ? (complianceCount / totalAgents) * 100 : 0,
        2,
      ),
      complianceCount,
      totalAgents,
    };
    // Keep dashboard summary on the app scoring engine; SQL MV/cache formulas are not scoring-equivalent.
  } else {
    if (trends.periodMetrics && trends.periodMetrics.length > 0) {
      const metrics = trends.periodMetrics;
      const totalDefects = metrics.reduce((acc, m) => acc + m.total, 0);
      const totalTickets = metrics.reduce((acc, m) => acc + m.totalTickets, 0);
      const totalAudited = metrics.reduce((acc, m) => acc + m.totalAudited, 0);
      const totalCompliant = metrics.reduce((acc, m) => acc + m.compliance, 0);
      const avgAgentScoreSum = metrics.reduce(
        (acc, m) => acc + m.avgAgentScore * m.totalAudited,
        0,
      );
      const totalZeroError = metrics.reduce((acc, m) => {
        const zCount = Math.round((m.zero / 100) * m.totalAudited);
        return acc + zCount;
      }, 0);

      summary = {
        totalDefects,
        totalTickets,
        zeroErrorRate:
          totalAudited > 0
            ? roundTo((totalZeroError / totalAudited) * 100, 2)
            : 0,
        avgAgentScore:
          totalAudited > 0 ? roundTo(avgAgentScoreSum / totalAudited, 2) : 0,
        complianceRate:
          totalAudited > 0
            ? roundTo((totalCompliant / totalAudited) * 100, 2)
            : 0,
        complianceCount:
          metrics.length > 0 ? roundTo(totalCompliant / metrics.length, 1) : 0,
        totalAgents,
      };
    } else {
      summary = {
        totalDefects: 0,
        totalTickets: 0,
        zeroErrorRate: 0,
        avgAgentScore: 0,
        complianceRate: 0,
        complianceCount: 0,
        totalAgents: 0,
      };
    }
  }

  const limit = params.limit !== undefined ? params.limit : 20;
  const topAgentsAll: TopAgentData[] = auditedAgentsWithMetrics
    .map((agent) => ({
      agentId: agent.id,
      nama: agent.nama,
      batch: agent.batch_name,
      tim: agent.tim,
      jabatan: agent.jabatan,
      defects: agent.agentFindings,
      score: roundTo(agent.finalAgentScore, 2),
      hasCritical: agent.hasCritical,
      criticalFindings: agent.criticalFindings ?? 0,
      sessions: agent.sessions,
      parameterFindings: agent.parameterFindings,
    }))
    .sort((a, b) => b.defects - a.defects || a.nama.localeCompare(b.nama));

  const topAgents = limit > 0 ? topAgentsAll.slice(0, limit) : topAgentsAll;

  const paretoArray: ParetoData[] = Array.from(paretoMap.entries())
    .map(([_key, val]) => ({
      name: val.name,
      fullName: val.name,
      count: val.count,
      cumulative: 0,
      category: val.cat,
    }))
    .sort((a, b) => b.count - a.count);

  // Reuse the already scoped countable rows. Only latest-period rows contribute
  // names/counts; raw indicator names match the keys used by paramTrend exactly.
  const open = getSidakOpenPeriod();
  const finished = splitRunningPeriod(
    trends,
    periods.find((p) => p.year === open.year && p.month === open.month)?.id,
  );
  const latestPeriodId = finished.periodMetrics.at(-1)?.periodId;
  const indicatorById = new Map(
    indicators.map((indicator) => [indicator.id, indicator]),
  );
  const parameterAgents = new Map<string, Map<string, DashboardInsightAgent>>();
  const parameterRows = new Map<string, DashboardTemuanRow[]>();
  for (const row of countableFindingRows) {
    if (row.period_id !== latestPeriodId) continue;
    const indicator = indicatorById.get(row.indicator_id);
    if (!indicator) continue;
    const name = formatQAIndicatorName(indicator);
    const agents =
      parameterAgents.get(name) ?? new Map<string, DashboardInsightAgent>();
    const agent = agents.get(row.peserta_id) ?? {
      agentId: row.peserta_id,
      nama: row.profiler_peserta?.nama ?? "Agen tanpa nama",
      tim: row.profiler_peserta?.tim ?? null,
      count: 0,
    };
    agent.count++;
    agents.set(row.peserta_id, agent);
    parameterAgents.set(name, agents);
    const findings = parameterRows.get(name) ?? [];
    findings.push(row);
    parameterRows.set(name, findings);
  }
  const { focus } = getDashboardParameterChanges(finished);
  const focusRows = focus ? (parameterRows.get(focus.name) ?? []) : [];
  const focusRowsWithNotes: DashboardTemuanRow[] = [];
  for (let start = 0; start < focusRows.length; start += 100) {
    const chunk = focusRows.slice(start, start + 100);
    const ids = chunk.map((row) => row.id!);
    const { data, error } = await supabaseAdmin
      .from("qa_temuan")
      .select("id, ketidaksesuaian, sebaiknya")
      .in("id", ids);
    if (error) throw error;
    const notesById = new Map((data ?? []).map((row) => [row.id, row]));
    for (const row of chunk) {
      const notes = notesById.get(row.id!);
      if (notes) focusRowsWithNotes.push({ ...row, ...notes });
    }
  }
  const insights = buildDashboardInsights({
    ...finished,
    paretoData: paretoArray,
    parameterAgents,
    parameterRows: focus
      ? new Map([[focus.name, focusRowsWithNotes]])
      : new Map(),
    indicators,
    periodById: new Map(periods.map((period) => [period.id, period])),
    hasFindings: totalFindings > 0,
  });

  let cumulative = 0;
  for (const p of paretoArray) {
    cumulative += p.count;
    p.cumulative = cumulative;
  }

  const folders =
    params.folder_ids && params.folder_ids.length > 0
      ? (folderFilter?.selectedFolders ?? [])
      : await getFolderOptions(params);

  const currentYear = params.year ?? getSidakOpenPeriod().year;
  const availableYears = availableYearsFromPeriods(periods, currentYear);

  const availableServices = allowedSvcs
    ? VALID_SERVICE_TYPES.filter((svc) => allowedSvcs.includes(svc))
    : [...VALID_SERVICE_TYPES];

  return {
    periods,
    folders,
    summary,
    insights,
    serviceData: Object.entries(serviceDefects).map(([svc, total]) => ({
      name: getDashboardServiceLabel(svc),
      serviceType: svc,
      total,
      severity:
        total > 50
          ? "Critical"
          : total > 30
            ? "High"
            : total > 15
              ? "Medium"
              : "Low",
    })),
    topAgents,
    paretoData: paretoArray,
    donutData: {
      critical: criticalCount,
      nonCritical: nonCriticalCount,
      total: criticalCount + nonCriticalCount,
    },
    ...trends,
    availableYears,
    currentYear,
    availableServices,
  };
}
