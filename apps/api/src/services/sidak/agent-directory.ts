import {
  periodDuty,
  historyFields,
  employment,
  type History,
} from "../employment";
import { applyPesertaScope, pesertaScopeFromIds } from "../access/scope";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { roundTo } from "../../lib/math-utils";
import { createTtlCache } from "../../lib/ttl-cache";
import { UserFacingError } from "../../lib/user-facing-error";
import {
  getYearTemuanRows,
  invalidateTemuanRowCache,
  type CachedTemuanRow,
} from "./temuan-row-cache";
import {
  EXCLUDED_FOLDERS,
  EXCLUDED_JABATAN,
  isCountableFinding,
  availableYearsFromPeriods,
} from "./shared-constants";
import { deriveAgentRootCauses } from "./agent-root-causes";
import { getPeriods, getIndicators } from "./period-indicator";
import { loadPeriodTeams } from "./period-teams";
import { getScoreRows } from "./dashboard-aggregation";
import {
  calculateQAScoreFromTemuan,
  DEFAULT_SERVICE_WEIGHTS,
  VALID_SERVICE_TYPES,
  isServiceType,
  resolveServiceTypeFromTeam,
  type QAScoreOptions,
} from "../../lib/scoring";
import {
  getSidakSessionSelection,
  sessionCutoffForPeriod,
} from "./scoring-policy";
import {
  createPeriodScoringLoaders,
  getAllServiceWeights,
  loadPeriodScoringContext,
  normalizePeriodScoringRows,
  mergeServiceWeights,
  type PeriodScoringContext,
} from "./period-scoring-context";
import type {
  AgentDetailData,
  AgentDirectoryEntry,
  AgentDirectoryPeriodEntry,
  AgentDirectoryPeriodResponse,
  AgentDirectoryResponse,
  AgentComparisonTable,
  AgentComparisonScope,
  AgentComparisonRow,
  ServiceType,
  AgentPeriodSummary,
  QAIndicator,
  ServiceWeight,
  PhotoFrameValue,
  SidakSessionSelection,
} from "@trainers/types";
import { formatQAIndicatorName, getSidakLatestSelectableMonth, getSidakOpenPeriod } from "@trainers/types";
import { toDashboardScoreRows, type DashboardTemuanRow } from "./dashboard-types";

const SERVICE_LABELS: Record<ServiceType, string> = {
  call: "Call",
  chat: "Chat",
  email: "Email",
  cso: "CSO",
  pencatatan: "Pencatatan",
  bko: "BKO",
  slik: "SLIK",
};

export function isAgentExcluded(
  tim?: string | null,
  batchName?: string | null,
  jabatan?: string | null,
): boolean {
  const t = (tim ?? "").toLowerCase().trim();
  const b = (batchName ?? "").toLowerCase().trim();
  const j = (jabatan ?? "").toLowerCase().trim();
  return (
    EXCLUDED_FOLDERS.includes(t) ||
    EXCLUDED_FOLDERS.includes(b) ||
    EXCLUDED_JABATAN.includes(j)
  );
}

export async function getSoftDeletedPesertaIds(): Promise<string[]> {
  type AccountStatus = { is_deleted: boolean; status: string };
  const participants = await fetchAllPages<
    History & {
      id: string;
      akun: AccountStatus | AccountStatus[] | null;
    }
  >({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_peserta")
        .select(
          `id, akun:profiles!akun_id(is_deleted, status),${historyFields}`,
        )
        .order("id", { ascending: true })
        .range(from, to),
  });

  return participants
    .filter(({ akun, exits }) => {
      const accounts = Array.isArray(akun) ? akun : akun ? [akun] : [];
      return accounts.some(
        (account) =>
          account.is_deleted ||
          (account.status === "inactive" &&
            !exits?.some((x) => x.status !== "cancelled")),
      );
    })
    .map(({ id }) => id);
}

export async function getAgents(params: {
  batch_name?: string;
  tim?: string;
  search?: string;
  agent_ids?: string[];
  showArchived?: boolean;
}): Promise<any[]> {
  const excludedIds = params.showArchived
    ? []
    : await getSoftDeletedPesertaIds();

  const data = await fetchAllPages<any>({
    build: ({ from, to }) => {
      let q = supabaseAdmin
        .from("profiler_peserta")
        .select(
          `id, nama, tim, batch_name, foto_url, photo_frame, jabatan,${historyFields}`,
        )
        .order("nama")
        .order("id", { ascending: true })
        .range(from, to);

      if (params.batch_name) q = q.eq("batch_name", params.batch_name);
      if (params.tim) q = q.eq("tim", params.tim);
      if (params.search) q = q.ilike("nama", `%${params.search}%`);
      q = applyPesertaScope(q, pesertaScopeFromIds(params.agent_ids), "id");

      if (excludedIds.length > 0) {
        q = q.not("id", "in", `(${excludedIds.join(",")})`);
      }

      return q;
    },
  });
  return data;
}

type DirectoryAudit = {
  year: number;
  month: number;
  service: string;
  score: number | null;
  legacyScore: number | null;
  findingsCount: number;
};

type DirectoryRecord = {
  agent: AgentDirectoryEntry;
  audits: DirectoryAudit[];
};

type AuditMonth = number | "latest";

/**
 * Compact scores by agent, month and service. The caller's access scope and
 * the choice of a shared month are applied after reading the cache.
 */
const directoryCache = createTtlCache<string, DirectoryRecord[]>();

/**
 * Call after any write to `qa_temuan` or `profiler_peserta`: clears the
 * shared year rows and the scored directory built on them.
 */
export function invalidateSidakTemuanCaches(): void {
  invalidateTemuanRowCache();
  directoryCache.invalidate();
}

export function getAgentDirectorySummary(
  year: number,
  agentIds: string[] | undefined,
  includeExcluded: boolean | undefined,
  allowedServiceTypes: ServiceType[] | undefined,
  auditMonth: AuditMonth,
): Promise<AgentDirectoryPeriodResponse>;
export function getAgentDirectorySummary(
  year?: number,
  agentIds?: string[],
  includeExcluded?: boolean,
  allowedServiceTypes?: ServiceType[],
): Promise<AgentDirectoryResponse>;
export async function getAgentDirectorySummary(
  year = getSidakOpenPeriod().year,
  agentIds?: string[],
  includeExcluded?: boolean,
  allowedServiceTypes?: ServiceType[],
  auditMonth?: AuditMonth,
): Promise<AgentDirectoryResponse | AgentDirectoryPeriodResponse> {
  const services = allowedServiceTypes?.length
    ? [...allowedServiceTypes].sort()
    : undefined;
  const selection = await getSidakSessionSelection();
  const all = await directoryCache.get(
    `${year}|${services?.join(",") ?? "*"}|${selection}`,
    () => buildAgentDirectory(year, services, selection),
  );

  const idSet = agentIds && new Set(agentIds);
  const records = all.filter(
    ({ agent }) =>
      (!idSet || idSet.has(agent.id)) &&
      (includeExcluded ||
        !isAgentExcluded(agent.tim, agent.batch_name, agent.jabatan)),
  );
  const batches = [
    ...new Set(records.map(({ agent }) => agent.batch).filter(Boolean)),
  ];

  if (auditMonth === undefined) {
    return { agents: records.map(projectLegacyDirectoryEntry), batches };
  }
  // Pemilih Tahun halaman Agen: daftar dari periode QA, aturan tahun bersama.
  const availableYears = availableYearsFromPeriods(await getPeriods(), year);
  return {
    ...projectDirectoryPeriod(records, batches, year, auditMonth),
    availableYears,
  };
}

function applyDirectoryScore(
  agent: AgentDirectoryEntry,
  audit: DirectoryAudit | undefined,
  score: number | null,
  comparison: number | null,
): AgentDirectoryEntry {
  if (score === null) return agent;
  const avgScore = Math.round(score * 100) / 100;
  const trendValue =
    comparison === null ? null : Math.round((score - comparison) * 100) / 100;
  return {
    ...agent,
    avgScore,
    atRisk: avgScore < 95,
    periodMonth: audit?.month ?? null,
    trendValue,
    trend:
      trendValue === null
        ? "none"
        : trendValue > 0
          ? "up"
          : trendValue < 0
            ? "down"
            : "same",
  };
}

function projectLegacyDirectoryEntry({
  agent,
  audits,
}: DirectoryRecord): AgentDirectoryEntry {
  const latest = audits[0];
  const comparison = audits
    .slice(1)
    .find((audit) => audit.service === latest?.service);
  return applyDirectoryScore(
    agent,
    latest,
    latest?.legacyScore ?? null,
    comparison?.legacyScore ?? null,
  );
}

function projectDirectoryPeriod(
  records: DirectoryRecord[],
  batches: string[],
  year: number,
  selection: AuditMonth,
): Omit<AgentDirectoryPeriodResponse, "availableYears"> {
  const maxMonth = getSidakLatestSelectableMonth(year);
  const scoped = records.map(({ agent, audits }) => ({
    agent,
    audits: audits.filter(
      (audit) => audit.year === year && audit.month <= maxMonth,
    ),
  }));
  const latestMonth =
    scoped.reduce(
      (latest, { audits }) => Math.max(latest, audits[0]?.month ?? 0),
      0,
    ) || null;
  const month = selection === "latest" ? (latestMonth ?? maxMonth) : selection;
  const agents = scoped
    .filter(
      ({ agent, audits }) =>
        !agent.excludedMonths?.includes(month) ||
        audits.some((a) => a.month === month),
    )
    .map(({ agent, audits }): AgentDirectoryPeriodEntry => {
      const audit = audits.find((entry) => entry.month === month);
      const earlier = audits.filter((entry) => entry.month < month);
      const comparison =
        audit && earlier.find((entry) => entry.service === audit.service);
      const previousScore = !audit
        ? earlier.find((entry) => entry.score !== null)
        : undefined;
      const scored = applyDirectoryScore(
        agent,
        audit,
        audit?.score ?? null,
        comparison?.score ?? null,
      );
      return {
        ...scored,
        periodMonth: audit?.month ?? null,
        hasAuditRecord: Boolean(audit),
        hasAuditHistory: audits.length > 0,
        lastAuditMonth: earlier[0]?.month ?? null,
        previousAuditScore:
          previousScore?.score != null
            ? {
                month: previousScore.month,
                score: Math.round(previousScore.score * 100) / 100,
              }
            : null,
        trendMonth:
          scored.trendValue === null ? null : (comparison?.month ?? null),
        findingsCount: audit?.findingsCount ?? null,
      };
    });

  return {
    agents,
    batches,
    period: {
      year,
      month,
      latestMonth,
      recordedAgents: agents.filter((agent) => agent.hasAuditRecord).length,
    },
  };
}

type DirectoryAuditRows = {
  periodId: string;
  year: number;
  month: number;
  service: string;
  rows: CachedTemuanRow[];
};

function calculateDirectoryScore(
  rows: Parameters<typeof calculateQAScoreFromTemuan>[1],
  indicators: QAIndicator[],
  weight: ServiceWeight,
  options: QAScoreOptions,
): number | null {
  if (indicators.length === 0) return null;
  try {
    const { finalScore } = calculateQAScoreFromTemuan(
      indicators,
      rows,
      weight,
      options,
    );
    return Number.isFinite(finalScore) ? finalScore : null;
  } catch {
    return null;
  }
}

async function buildAgentDirectory(
  year: number,
  allowedServiceTypes: ServiceType[] | undefined,
  selection: SidakSessionSelection,
): Promise<DirectoryRecord[]> {
  const services = allowedServiceTypes ?? VALID_SERVICE_TYPES;
  const [profiles, allTemuan, periods, indicatorLists, weights, teams] =
    await Promise.all([
      fetchAllPages<
        History & {
          id: string;
          nama: string;
          tim: string | null;
          batch_name: string | null;
          foto_url: string | null;
          photo_frame: PhotoFrameValue | null;
          jabatan: string | null;
        }
      >({
        build: ({ from, to }) =>
          supabaseAdmin
            .from("profiler_peserta")
            .select(
              `id, nama, tim, batch_name, foto_url, photo_frame, jabatan,${historyFields}`,
            )
            .order("nama")
            .order("id", { ascending: true })
            .range(from, to),
      }),
      getYearTemuanRows(year),
      getPeriods(),
      Promise.all(services.map((service) => getIndicators(service))),
      getAllServiceWeights(),
      loadPeriodTeams(),
    ]);
  const periodsById = new Map(periods.map((period) => [period.id, period]));
  const indicatorsByService = new Map(
    services.map((service, index) => [service, indicatorLists[index]!]),
  );
  const primaryServiceByAgent = new Map(
    profiles.map(({ id, tim }) => [id, resolveServiceTypeFromTeam(tim ?? "")]),
  );
  const rowsByAgent = new Map<string, Map<string, DirectoryAuditRows>>();
  const allowed = allowedServiceTypes && new Set<string>(allowedServiceTypes);
  const scoringLoaders = createPeriodScoringLoaders(periods);
  const fallbackWeights = weights.error
    ? null
    : mergeServiceWeights(DEFAULT_SERVICE_WEIGHTS, weights.data ?? []);
  const scoringContexts = new Map<
    string,
    Promise<PeriodScoringContext | null>
  >();

  const descending = (a = "", b = "") => (a < b ? 1 : a > b ? -1 : 0);
  allTemuan.sort(
    (a, b) => descending(a.created_at, b.created_at) || descending(a.id, b.id),
  );
  for (const row of allTemuan) {
    const period = periodsById.get(row.period_id);
    const primary = primaryServiceByAgent.get(row.peserta_id);
    if (
      !period ||
      !primary ||
      (allowed && !allowed.has(row.service_type ?? ""))
    )
      continue;

    const service = (row.service_type || primary).toLowerCase();
    let auditGroups = rowsByAgent.get(row.peserta_id);
    if (!auditGroups) {
      auditGroups = new Map();
      rowsByAgent.set(row.peserta_id, auditGroups);
    }
    const key = `${period.id}:${service}`;
    const group = auditGroups.get(key);
    if (group) group.rows.push(row);
    else
      auditGroups.set(key, {
        periodId: period.id,
        year: period.year,
        month: period.month,
        service,
        rows: [row],
      });

    if (fallbackWeights && !scoringContexts.has(key)) {
      const scoringService = isServiceType(service) ? service : "call";
      scoringContexts.set(
        key,
        loadPeriodScoringContext(
          scoringService,
          period.id,
          indicatorsByService.get(scoringService) ?? [],
          fallbackWeights[scoringService],
          scoringLoaders,
        ).catch(() => null),
      );
    }
  }
  const contexts = new Map(
    await Promise.all(
      [...scoringContexts].map(
        async ([key, context]) => [key, await context] as const,
      ),
    ),
  );

  return profiles.map((profile): DirectoryRecord => {
    const primary = primaryServiceByAgent.get(profile.id);
    const audits = [...(rowsByAgent.get(profile.id)?.values() ?? [])]
      .map(({ rows, service, periodId, ...period }): DirectoryAudit => {
        const scoringService = isServiceType(service) ? service : "call";
        const context = contexts.get(`${periodId}:${service}`);
        const scoreOptions: QAScoreOptions = {
          excludeServiceBefore: sessionCutoffForPeriod(period, selection),
        };
        return {
          ...period,
          service,
          score: context
            ? calculateDirectoryScore(
                normalizePeriodScoringRows(getScoreRows(rows), context),
                context.indicators,
                context.weight,
                scoreOptions,
              )
            : null,
          legacyScore: calculateDirectoryScore(
            toDashboardScoreRows(rows),
            indicatorsByService.get(scoringService) ?? [],
            DEFAULT_SERVICE_WEIGHTS[scoringService],
            scoreOptions,
          ),
          findingsCount: rows.filter(
            (row) => row.is_phantom_padding !== true && row.is_countable,
          ).length,
        };
      })
      .sort(
        (a, b) =>
          b.year - a.year ||
          b.month - a.month ||
          Number(b.service === primary) - Number(a.service === primary) ||
          b.service.localeCompare(a.service),
      );
    const { exits, ...identity } = profile;
    const periodIdsByDuty = (duty: "none" | "partial") =>
      exits?.length
        ? periods
            .filter((p) => periodDuty({ exits }, p.year, p.month) === duty)
            .map((p) => p.id)
        : [];
    const agent: AgentDirectoryEntry = {
      ...identity,
      lastWorkingDate: employment({ exits }).lastWorkingDate,
      excludedPeriods: periodIdsByDuty("none"),
      partialPeriods: periodIdsByDuty("partial"),
      ...(teams.hasHistory(profile.id) && {
        teamByPeriod: Object.fromEntries(
          periods.flatMap(({ id }) => {
            const { batch_name, tim } = teams.inPeriod(profile, id);
            return batch_name === profile.batch_name && tim === profile.tim
              ? []
              : [[id, { batch_name: batch_name ?? "", tim: tim ?? "" }]];
          }),
        ),
      }),
      excludedMonths: exits?.length
        ? Array.from({ length: 12 }, (_, i) => i + 1).filter(
            (m) => periodDuty({ exits }, year, m) === "none",
          )
        : [],
      tim: profile.tim ?? "",
      batch: profile.batch_name ?? "",
      batch_name: profile.batch_name ?? "",
      avgScore: null,
      trend: "none",
      trendValue: null,
      atRisk: false,
      periodMonth: null,
    };
    return { agent, audits };
  });
}

export async function getAgentDetail(
  agentId: string,
  year?: number,
  serviceType?: string,
  startMonth?: number,
  endMonth?: number,
  allowedServiceTypes?: ServiceType[],
  accessibleAgentIds?: string[] | null,
): Promise<AgentDetailData> {
  const [peserta, indicators, periods, weightsResult] = await Promise.all([
    supabaseAdmin
      .from("profiler_peserta")
      .select("*")
      .eq("id", agentId)
      .single(),
    getIndicators(serviceType),
    getPeriods(),
    getAllServiceWeights(),
  ]);

  if (peserta.error) throw new UserFacingError("Agent tidak ditemukan");
  if (weightsResult.error) throw new Error(weightsResult.error.message);

  const currentYear = year ?? getSidakOpenPeriod().year;
  const hasMonthRangeFilter =
    startMonth !== undefined || endMonth !== undefined;
  const periodIdsInRange = periods
    .filter((period) => period.year === currentYear)
    .filter((period) => startMonth === undefined || period.month >= startMonth)
    .filter((period) => endMonth === undefined || period.month <= endMonth)
    .map((period) => period.id);

  const temuan =
    hasMonthRangeFilter && periodIdsInRange.length === 0
      ? []
      : await fetchAllPages<any>({
          build: ({ from, to }) => {
            let q = supabaseAdmin
              .from("qa_temuan")
              .select("*")
              .eq("peserta_id", agentId)
              .eq("tahun", currentYear)
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(from, to);

            if (allowedServiceTypes && allowedServiceTypes.length > 0) {
              q = q.in("service_type", allowedServiceTypes);
            }
            if (hasMonthRangeFilter) {
              q = q.in("period_id", periodIdsInRange);
            }

            return q;
          },
        });

  const rows = temuan;

  const rawWeights = weightsResult?.data ?? [];
  const resolvedWeights = mergeServiceWeights(
    DEFAULT_SERVICE_WEIGHTS,
    rawWeights,
  );

  const periodServiceRows = new Map<string, DashboardTemuanRow[]>();
  for (const row of rows) {
    const svc: string | null | undefined = row.service_type;
    const service = svc && isServiceType(svc) ? svc : null;
    if (!service || !row.period_id) continue;
    if (serviceType && service !== serviceType) continue;
    const key = `${row.period_id}:${service}`;
    const bucket = periodServiceRows.get(key) ?? [];
    bucket.push(row);
    periodServiceRows.set(key, bucket);
  }

  const periodById = new Map(periods.map((p) => [p.id, p]));

  // Derive root causes from raw temuan rows (before phantom padding filtering)
  const rootCauses = deriveAgentRootCauses({
    temuan: rows,
    indicators,
    periodById,
    serviceType:
      serviceType && isServiceType(serviceType)
        ? (serviceType as ServiceType)
        : undefined,
  });

  const selection = await getSidakSessionSelection();

  const summaries: AgentPeriodSummary[] = await Promise.all(
    [...periodServiceRows.entries()].map(async ([key, periodRows]) => {
      const separator = key.lastIndexOf(":");
      const periodId = key.slice(0, separator);
      const rawService = key.slice(separator + 1);
      if (!isServiceType(rawService)) {
        throw new Error(`Layanan SIDAK tidak valid: ${rawService}`);
      }

      const period = periodById.get(periodId);
      if (!period) {
        throw new Error(`Periode SIDAK tidak ditemukan: ${periodId}`);
      }

      const activeSvc = rawService;
      const activeWeight =
        resolvedWeights[activeSvc] ?? DEFAULT_SERVICE_WEIGHTS.call;

      const context = await loadPeriodScoringContext(
        activeSvc,
        periodId,
        indicators,
        activeWeight,
      );

      const scoreRows = getScoreRows(periodRows);
      const normalizedRows = normalizePeriodScoringRows(scoreRows, context);
      const score = calculateQAScoreFromTemuan(
        context.indicators,
        normalizedRows,
        context.weight,
        { excludeServiceBefore: sessionCutoffForPeriod(period, selection) },
      );

      const findingRows = periodRows.filter((r) => isCountableFinding(r));

      return {
        id: period.id,
        month: period.month,
        year: period.year,
        label: `${String(period.month).padStart(2, "0")}/${period.year}`,
        serviceType: activeSvc,
        finalScore: roundTo(score.finalScore, 2),
        nonCriticalScore: roundTo(score.nonCriticalScore, 2),
        criticalScore: roundTo(score.criticalScore, 2),
        sessionCount: score.sessionCount,
        findingsCount: findingRows.length,
      } satisfies AgentPeriodSummary;
    }),
  );

  const scoreHistory = summaries.map((s) => ({
    month: s.month,
    year: s.year,
    finalScore: s.finalScore,
    nonCriticalScore: s.nonCriticalScore,
    criticalScore: s.criticalScore,
    sessionCount: s.sessionCount,
    service_type: s.serviceType,
  }));

  const sortedSummaries = summaries.sort(
    (a, b) => b.year - a.year || b.month - a.month,
  );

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
  const trendPeriods = periods
    .filter((p: any) => p.year === currentYear)
    .filter((p: any) => !startMonth || p.month >= startMonth)
    .filter((p: any) => !endMonth || p.month <= endMonth)
    .sort((a: any, b: any) => a.month - b.month);

  let personalTrend: {
    labels: string[];
    datasets: { label: string; data: number[]; isTotal: boolean }[];
  };

  if (trendPeriods.length > 0 && rows.length > 0) {
    const validPeriodIds = new Set(trendPeriods.map((p: any) => p.id));
    const paramCounts: Record<string, Record<string, number>> = {};
    const totalFindingsByPeriod: Record<string, number> = {};

    for (const row of rows) {
      if (!validPeriodIds.has(row.period_id)) continue;
      if (!isCountableFinding(row)) continue;
      if (serviceType && row.service_type !== serviceType) continue;
      const pid = row.period_id;
      totalFindingsByPeriod[pid] = (totalFindingsByPeriod[pid] || 0) + 1;
      const indicator = indicators.find((i: any) => i.id === row.indicator_id);
      if (!indicator) continue;
      const paramName = formatQAIndicatorName(indicator);
      if (!paramCounts[paramName]) paramCounts[paramName] = {};
      paramCounts[paramName][pid] = (paramCounts[paramName][pid] || 0) + 1;
    }

    const topParams = Object.entries(paramCounts)
      .map(([name, periodCounts]) => ({
        name,
        total: Object.values(periodCounts).reduce(
          (a: number, b: number) => a + b,
          0,
        ),
      }))
      .sort((a, b) => b.total - a.total)
      .map((p) => p.name);

    const labels = trendPeriods.map(
      (p: any) => `${MONTHS_SHORT[p.month - 1]} ${String(p.year).slice(-2)}`,
    );

    const datasets = [
      {
        label: "Total Temuan",
        data: trendPeriods.map((p: any) => totalFindingsByPeriod[p.id] || 0),
        isTotal: true,
      },
      ...topParams.map((name) => ({
        label: name,
        data: trendPeriods.map((p: any) => paramCounts[name][p.id] || 0),
        isTotal: false,
      })),
    ];

    personalTrend = { labels, datasets };
  } else {
    personalTrend = { labels: [], datasets: [] };
  }

  const availableYears = availableYearsFromPeriods(periods, currentYear);

  const comparisonTable = await buildAgentComparisonTable({
    agentId,
    year: currentYear,
    serviceType,
    startMonth,
    endMonth,
    periodIdsInRange,
    indicators,
    peserta,
    allowedServiceTypes,
    accessibleAgentIds,
  });

  return {
    indicators,
    periodSummaries: sortedSummaries,
    temuan: rows.filter((r) => !r.is_phantom_padding),
    phantomSessions: rows.filter((r) => r.is_phantom_padding),
    weights: resolvedWeights as Record<ServiceType, ServiceWeight>,
    comparisonTable,
    rootCauses,
    personalTrend,
    scoreHistory,
    sessionSelection: selection,
    initialYear: currentYear,
    initialService: (serviceType as ServiceType) ?? "call",
    initialTrendRange: { start: startMonth ?? 1, end: endMonth ?? 12 },
    availableYears,
    peserta: {
      id: peserta.data.id,
      nama: peserta.data.nama ?? "Unknown",
      tim: peserta.data.tim ?? "",
      batch_name: peserta.data.batch_name ?? "",
      jabatan: peserta.data.jabatan ?? null,
      foto_url: peserta.data.foto_url ?? null,
      photo_frame: peserta.data.photo_frame ?? null,
      bergabung_date: peserta.data.bergabung_date ?? null,
    },
  };
}

interface BuildComparisonArgs {
  agentId: string;
  year: number;
  serviceType?: string;
  startMonth?: number;
  endMonth?: number;
  periodIdsInRange: string[];
  indicators: any[];
  peserta: any;
  allowedServiceTypes?: ServiceType[];
  accessibleAgentIds?: string[] | null;
}

/**
 * Builds the benchmark comparison table for an agent's cumulative findings
 * across the trend period range. Cohorts:
 *  - agent:   rows belonging to the viewed agent
 *  - team:    audited agents sharing the viewed agent's batch_name (fallback
 *             tim) in the last month of the range
 *  - service: all accessible audited agents for the selected service/range
 * Only findings marked is_countable are tallied.
 */
async function buildAgentComparisonTable({
  agentId,
  year,
  serviceType,
  startMonth,
  endMonth,
  periodIdsInRange,
  indicators,
  peserta,
  allowedServiceTypes,
  accessibleAgentIds,
}: BuildComparisonArgs): Promise<AgentComparisonTable> {
  const effectiveServiceType: ServiceType = isServiceType(serviceType)
    ? serviceType
    : allowedServiceTypes?.length === 1
      ? allowedServiceTypes[0]
      : "call";
  const teams = await loadPeriodTeams();
  const rangeEnd = { year, month: endMonth ?? 12 };
  const viewedTeam = teams.at(peserta.data, rangeEnd);
  const scope: AgentComparisonScope = {
    year,
    serviceType: effectiveServiceType,
    startMonth: startMonth ?? 1,
    endMonth: endMonth ?? 12,
    teamLabel: viewedTeam.batch_name || viewedTeam.tim || "—",
    serviceLabel: SERVICE_LABELS[effectiveServiceType],
  };

  const emptyTable: AgentComparisonTable = { scope, rows: [] };
  if (periodIdsInRange.length === 0) return emptyTable;

  // Fetch all temuan rows in the range, joined to the participant for
  // cohorting (batch_name / tim).
  let temuanRows = await fetchAllPages<any>({
    build: ({ from, to }) => {
      let q = supabaseAdmin
        .from("qa_temuan")
        .select(
          "id, peserta_id, indicator_id, nilai, no_tiket, is_countable, is_phantom_padding, service_type, period_id, tahun, profiler_peserta!inner(id, batch_name, tim)",
        )
        .eq("tahun", year)
        .in("period_id", periodIdsInRange)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);

      q = q.eq("service_type", effectiveServiceType);
      if (allowedServiceTypes && allowedServiceTypes.length > 0) {
        q = q.in("service_type", allowedServiceTypes);
      }
      if (accessibleAgentIds && accessibleAgentIds.length > 0) {
        q = q.in("peserta_id", accessibleAgentIds);
      }

      return q;
    },
  });

  if (temuanRows.length === 0) return emptyTable;

  // Defense-in-depth: ensure only accessible agents are included in the
  // cohort even if the underlying query is not fully scoped.
  if (accessibleAgentIds && accessibleAgentIds.length > 0) {
    const allowed = new Set(accessibleAgentIds);
    temuanRows = temuanRows.filter((r: any) => allowed.has(r.peserta_id));
  }

  const participantMap = new Map<string, { batch: string; tim: string }>();
  for (const row of temuanRows) {
    const pid = row.peserta_id;
    if (!pid || participantMap.has(pid)) continue;
    const team = row.profiler_peserta
      ? teams.at(row.profiler_peserta, rangeEnd)
      : null;
    participantMap.set(pid, {
      batch: team?.batch_name ?? "",
      tim: team?.tim ?? "",
    });
  }
  // Ensure the viewed agent is present even if not in the temuan result.
  if (!participantMap.has(agentId)) {
    participantMap.set(agentId, {
      batch: viewedTeam.batch_name ?? "",
      tim: viewedTeam.tim ?? "",
    });
  }

  interface AgentTally {
    total: number;
    byIndicator: Map<string, number>;
  }
  const tallies = new Map<string, AgentTally>();

  for (const row of temuanRows) {
    if (!row.is_countable) continue;
    const pid = row.peserta_id;
    if (!tallies.has(pid)) {
      tallies.set(pid, { total: 0, byIndicator: new Map() });
    }
    const tally = tallies.get(pid)!;
    tally.total += 1;
    if (row.indicator_id) {
      tally.byIndicator.set(
        row.indicator_id,
        (tally.byIndicator.get(row.indicator_id) ?? 0) + 1,
      );
    }
  }

  const viewedBatch = viewedTeam.batch_name ?? "";
  const viewedTim = viewedTeam.tim ?? "";
  const teamKeyOf = (pid: string): string => {
    const p = participantMap.get(pid);
    const batch = p?.batch ?? "";
    return batch || p?.tim || "";
  };
  const viewedTeamKey = viewedBatch || viewedTim || "";

  const teamAgentIds: string[] = [];
  const serviceAgentIds: string[] = [];
  for (const pid of tallies.keys()) {
    serviceAgentIds.push(pid);
    if (viewedTeamKey && teamKeyOf(pid) === viewedTeamKey) {
      teamAgentIds.push(pid);
    }
  }

  const agentTally = tallies.get(agentId);

  const computeAverage = (
    cohortIds: string[],
    selector: (t: AgentTally) => number,
  ): { average: number; count: number } => {
    if (cohortIds.length === 0) return { average: 0, count: 0 };
    const sum = cohortIds.reduce((acc, pid) => {
      const t = tallies.get(pid);
      return acc + (t ? selector(t) : 0);
    }, 0);
    return {
      average: roundTo(sum / cohortIds.length, 2),
      count: cohortIds.length,
    };
  };

  const rows: AgentComparisonRow[] = [];

  // Total row (pinned first).
  const totalTeam = computeAverage(teamAgentIds, (t) => t.total);
  const totalService = computeAverage(serviceAgentIds, (t) => t.total);
  rows.push({
    key: "total",
    label: "Total Temuan",
    agentCount: agentTally?.total ?? 0,
    teamAverage: totalTeam.average,
    serviceAverage: totalService.average,
    teamAgentCount: totalTeam.count,
    serviceAgentCount: totalService.count,
  });

  // Parameter rows (one per service indicator that has any countable finding).
  const paramRows: AgentComparisonRow[] = [];
  for (const ind of indicators) {
    const anyFindings = serviceAgentIds.some((pid) => {
      const t = tallies.get(pid);
      return t ? (t.byIndicator.get(ind.id) ?? 0) > 0 : false;
    });
    if (!anyFindings) continue;

    const agentCount = agentTally?.byIndicator.get(ind.id) ?? 0;
    const team = computeAverage(
      teamAgentIds,
      (t) => t.byIndicator.get(ind.id) ?? 0,
    );
    const service = computeAverage(
      serviceAgentIds,
      (t) => t.byIndicator.get(ind.id) ?? 0,
    );

    paramRows.push({
      key: ind.id,
      label: formatQAIndicatorName(ind),
      agentCount,
      teamAverage: team.average,
      serviceAverage: service.average,
      teamAgentCount: team.count,
      serviceAgentCount: service.count,
    });
  }

  // Sort param rows by highest agent count, then highest team average.
  paramRows.sort((a, b) => {
    if (b.agentCount !== a.agentCount) return b.agentCount - a.agentCount;
    return b.teamAverage - a.teamAverage;
  });

  rows.push(...paramRows);

  return { scope, rows };
}
