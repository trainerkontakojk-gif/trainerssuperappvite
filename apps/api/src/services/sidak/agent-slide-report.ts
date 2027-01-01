import { loadPeriodTeams } from "./period-teams";
import {
  getSidakOpenPeriod,
  getSidakLatestSelectableMonth,
  type ServiceType,
  type SidakAgentSlideReport,
  type SidakAgentSlideReportQuery,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { UserFacingError } from "../../lib/user-facing-error";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { applyPesertaScope, pesertaScopeFromIds } from "../access/scope";
import {
  getAllFolders,
  normalizeFolderName,
  resolveAgentFolders,
  type SidakFilterScope,
  type SidakFolderRow,
} from "./access-scope";
import { getAgentDetail } from "./agent-directory";
import { assignRanks, compareLeastFindings } from "./agent-rank-order";
import { buildAgentSlideReport } from "./agent-slide-model";
import { getDashboardData } from "./dashboard-data";
import { getPeriods } from "./period-indicator";

export class AgentSlideReportError extends UserFacingError {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404,
  ) {
    super(message);
  }
}

interface ReportScope {
  accessibleAgentIds: string[] | null;
  filterScope: SidakFilterScope | null;
}

async function findDefaultService(
  agentId: string,
  year: number,
  allowed?: ServiceType[],
) {
  const rows = await fetchAllPages<{ service_type: ServiceType }>({
    build: ({ from, to }) => {
      const query = supabaseAdmin
        .from("qa_temuan")
        .select("service_type")
        .eq("peserta_id", agentId)
        .eq("tahun", year)
        .order("id")
        .range(from, to);
      return allowed?.length ? query.in("service_type", allowed) : query;
    },
  });
  const counts = new Map<ServiceType, number>();
  for (const row of rows)
    counts.set(row.service_type, (counts.get(row.service_type) ?? 0) + 1);
  const service = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!service)
    throw new AgentSlideReportError(
      "Agen belum memiliki sesi audit pada tahun ini.",
      404,
    );
  return service;
}

interface DurationRow {
  peserta_id: string;
  no_tiket: string | null;
  durasi_detik: number;
  profiler_peserta: { id: string; batch_name: string | null };
}

interface DurationTicket {
  agent: string;
  batch: string;
  seconds: number;
  findings: number;
}

function summarizeDurations(tickets: DurationTicket[]) {
  const values = tickets.map((ticket) => ticket.seconds).sort((a, b) => a - b);
  const medianIndex = Math.floor(values.length / 2);
  return {
    tickets: tickets.length,
    agents: new Set(tickets.map((ticket) => ticket.agent)).size,
    average: values.length
      ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
      : null,
    median: values.length
      ? (values[medianIndex] + values[Math.floor((values.length - 1) / 2)]) / 2
      : null,
    perTicket: tickets.length
      ? Math.round(
          (tickets.reduce((sum, ticket) => sum + ticket.findings, 0) /
            tickets.length) *
            100,
        ) / 100
      : null,
  };
}

async function getDurationBenchmarks(
  agentId: string,
  batch: string,
  year: number,
  service: ServiceType,
  startMonth: number,
  endMonth: number,
  accessibleAgentIds: string[] | null,
) {
  const periods = (await getPeriods()).filter(
    (period) =>
      period.year === year &&
      period.month >= startMonth &&
      period.month <= endMonth,
  );
  // Only request comparison rows for IDs the caller may access. For the
  // self-service agent view, the caller receives the same aggregates as detail.
  const otherIds = accessibleAgentIds?.filter((id) => id !== agentId) ?? null;
  const scope = pesertaScopeFromIds(otherIds);
  const rows =
    periods.length && scope.kind !== "none"
      ? await fetchAllPages<DurationRow>({
          build: ({ from, to }) =>
            applyPesertaScope(
              supabaseAdmin
                .from("qa_temuan")
                .select(
                  "peserta_id, no_tiket, durasi_detik, profiler_peserta!inner(id, batch_name)",
                )
                .in(
                  "period_id",
                  periods.map((period) => period.id),
                )
                .eq("service_type", service)
                .not("is_phantom_padding", "is", true)
                .not("durasi_detik", "is", null)
                .neq("peserta_id", agentId)
                .order("id")
                .range(from, to),
              scope,
            ).overrideTypes<DurationRow[], { merge: false }>(),
        })
      : [];
  const teams = await loadPeriodTeams();
  const tickets = new Map<string, DurationTicket>();
  for (const row of rows) {
    const key = JSON.stringify([row.peserta_id, row.no_tiket]);
    const ticket = tickets.get(key) ?? {
      agent: row.peserta_id,
      batch: normalizeFolderName(
        teams.at(row.profiler_peserta, { year, month: endMonth }).batch_name,
      ),
      seconds: 0,
      findings: 0,
    };
    ticket.seconds = Math.max(ticket.seconds, row.durasi_detik);
    ticket.findings++;
    tickets.set(key, ticket);
  }
  const all = [...tickets.values()];
  const team = normalizeFolderName(batch);
  return {
    team: summarizeDurations(all.filter((ticket) => ticket.batch === team)),
    service: summarizeDurations(all),
  };
}

export type SlideDurationBenchmarks = Awaited<
  ReturnType<typeof getDurationBenchmarks>
>;

export async function getSidakAgentSlideReport(
  agentId: string,
  query: SidakAgentSlideReportQuery,
  { filterScope, accessibleAgentIds }: ReportScope,
  now = new Date(),
): Promise<SidakAgentSlideReport> {
  const current = getSidakOpenPeriod(now);
  const year = query.year ?? current.year;
  const lastMonth = getSidakLatestSelectableMonth(year, now);
  const endMonth = query.endMonth ?? lastMonth;
  if (
    lastMonth === 0 ||
    endMonth > lastMonth ||
    (query.startMonth ?? 1) > endMonth
  ) {
    throw new AgentSlideReportError("Periode laporan slide tidak valid.", 400);
  }

  const allowed = filterScope?.allowedServices;
  if (query.service && allowed?.length && !allowed.includes(query.service)) {
    throw new AgentSlideReportError(
      "Anda tidak memiliki akses ke layanan ini.",
      403,
    );
  }
  const service =
    query.service ?? (await findDefaultService(agentId, year, allowed));
  const annual = await getAgentDetail(
    agentId,
    year,
    service,
    undefined,
    undefined,
    allowed,
    accessibleAgentIds,
  );
  const auditedMonths = annual.scoreHistory
    .filter(
      (score) =>
        score.year === year &&
        score.sessionCount > 0 &&
        score.month <= endMonth,
    )
    .map((score) => score.month);
  if (!auditedMonths.length) {
    throw new AgentSlideReportError(
      "Agen belum memiliki sesi audit pada periode ini.",
      404,
    );
  }
  const startMonth = query.startMonth ?? Math.min(...auditedMonths);
  if (!auditedMonths.some((month) => month >= startMonth)) {
    throw new AgentSlideReportError(
      "Agen belum memiliki sesi audit pada periode ini.",
      404,
    );
  }

  const folders = filterScope
    ? filterScope.allowedFolders
    : await getAllFolders();
  // Team at the end of the reported window, not necessarily today's.
  const teams = await loadPeriodTeams();
  const team = teams.at(annual.peserta, { year, month: endMonth });
  const peserta = {
    ...annual.peserta,
    batch_name: team.batch_name ?? "",
    tim: team.tim ?? "",
  };
  const { leaderFolder, combinedFolder } = resolveAgentFolders(
    peserta.batch_name,
    peserta.tim,
    folders,
  );

  async function getRank(
    folder: SidakFolderRow | null,
    from?: number,
    to?: number,
  ) {
    if (!folder) return null;
    const { topAgents } = await getDashboardData({
      service_type: service,
      year,
      startMonth: from,
      endMonth: to,
      folder_ids: [folder.id],
      agent_ids: accessibleAgentIds ?? undefined,
      allowedServiceTypes: allowed,
      limit: 0,
    });
    return {
      label: folder.name,
      rank: assignRanks(topAgents, compareLeastFindings).get(agentId) ?? null,
      total: topAgents.length,
    };
  }

  async function getRanks(from?: number, to?: number) {
    const leaderRequest = getRank(leaderFolder, from, to);
    const combinedRequest =
      combinedFolder?.id === leaderFolder?.id
        ? leaderRequest
        : getRank(combinedFolder, from, to);
    const [leader, combined] = await Promise.all([
      leaderRequest,
      combinedRequest,
    ]);
    return { leader, combined };
  }

  const windowDetail = await getAgentDetail(
    agentId,
    year,
    service,
    startMonth,
    endMonth,
    allowed,
    accessibleAgentIds,
  );
  const windowRanks = await getRanks(startMonth, endMonth);
  const annualRanks =
    startMonth === 1 && endMonth === 12 ? windowRanks : await getRanks();
  const benchmarks =
    service === "call"
      ? await getDurationBenchmarks(
          agentId,
          peserta.batch_name,
          year,
          service,
          startMonth,
          endMonth,
          accessibleAgentIds,
        )
      : null;

  return buildAgentSlideReport({
    windowDetail,
    year,
    service,
    startMonth,
    endMonth,
    now,
    teamLabel:
      query.teamLabel || `tim ${peserta.batch_name || peserta.tim || "agen"}`,
    windowRanks,
    annualRanks,
    benchmarks,
  });
}
