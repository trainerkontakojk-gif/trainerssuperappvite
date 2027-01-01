import { loadPeriodTeams } from "./period-teams";
import { supabaseAdmin } from "../../lib/supabase";
import { UserFacingError } from "../../lib/user-facing-error";
import type {
  ServiceType,
  SidakAgentForecastEntry,
  SidakAgentForecastQuickview,
  SidakAgentQuickviewResponse,
  SidakAgentRankQuickview,
} from "@trainers/types";
import { getDashboardData } from "./dashboard-data";
import { assignRanks, compareLeastFindings } from "./agent-rank-order";
import { generateSidakAgentForecast } from "./forecast";
import {
  getAllFolders,
  resolveScopedServiceType,
  resolveAgentFolders,
  type SidakFilterScope,
  type SidakFolderRow,
} from "./access-scope";

export interface GetSidakAgentQuickviewParams {
  agentId: string;
  year: number;
  requestedServiceType?: string;
  accessibleAgentIds: string[] | null;
  filterScope: SidakFilterScope | null;
}

const FORECAST_COPY: Record<
  SidakAgentForecastEntry["forecastStatus"],
  Pick<SidakAgentForecastQuickview, "label" | "supportingText">
> = {
  improving: {
    label: "Membaik",
    supportingText: "Temuan diproyeksikan turun",
  },
  declining: {
    label: "Memburuk",
    supportingText: "Temuan diproyeksikan naik",
  },
  stable: {
    label: "Stabil/Stagnan",
    supportingText: "Perubahan temuan belum signifikan",
  },
  insufficient_data: {
    label: "Data belum cukup",
    supportingText: "Butuh minimal 3 periode audit",
  },
};

async function getRankForFolder(params: {
  agentId: string;
  year: number;
  serviceType: ServiceType;
  folder: SidakFolderRow;
  accessibleAgentIds: string[] | null;
  allowedServiceTypes?: ServiceType[];
}): Promise<SidakAgentRankQuickview> {
  const dashboard = await getDashboardData({
    service_type: params.serviceType,
    folder_ids: [params.folder.id],
    year: params.year,
    agent_ids: params.accessibleAgentIds ?? undefined,
    allowedServiceTypes: params.allowedServiceTypes,
    limit: 0,
  });
  const ranks = assignRanks(dashboard.topAgents, compareLeastFindings);

  return {
    rank: ranks.get(params.agentId) ?? null,
    total: dashboard.topAgents.length,
    scopeId: params.folder.id,
    scopeLabel: params.folder.name,
    basis: "least_findings_ytd",
  };
}

function mapForecastEntry(
  entry: SidakAgentForecastEntry | null,
): SidakAgentForecastQuickview | null {
  if (!entry) return null;

  const copy = FORECAST_COPY[entry.forecastStatus];
  return {
    status: entry.forecastStatus,
    ...copy,
    findingsTrend:
      entry.forecastStatus === "insufficient_data" ? null : entry.findingsTrend,
    sourcePointCount: entry.sourcePointCount,
    confidence: entry.confidence,
    horizonMonths: 3,
  };
}

function settledValue<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

export async function getSidakAgentQuickview(
  params: GetSidakAgentQuickviewParams,
): Promise<SidakAgentQuickviewResponse> {
  if (
    params.accessibleAgentIds !== null &&
    !params.accessibleAgentIds.includes(params.agentId)
  ) {
    throw new UserFacingError("Agent tidak dapat diakses.");
  }

  const { data: participant, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select("id, batch_name, tim")
    .eq("id", params.agentId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!participant) throw new UserFacingError("Agent tidak ditemukan.");

  let leaderFolder: SidakFolderRow | null = null;
  let combinedFolder: SidakFolderRow | null = null;
  try {
    const folders = params.filterScope
      ? params.filterScope.allowedFolders
      : await getAllFolders();
    // The ranks cover the viewed year, so use the team at its end.
    const team = (await loadPeriodTeams()).at(participant, {
      year: params.year,
      month: 12,
    });
    const resolvedFolders = resolveAgentFolders(
      team.batch_name ?? "",
      team.tim ?? "",
      folders,
    );
    leaderFolder = resolvedFolders.leaderFolder;
    combinedFolder = resolvedFolders.combinedFolder;
  } catch {
    // Ranking segments are optional; forecast remains available without a
    // folder filter when the folder catalog cannot be resolved.
  }
  const effectiveServiceType = (resolveScopedServiceType(
    params.requestedServiceType,
    params.filterScope,
  ) ?? "call") as ServiceType;
  const allowedServiceTypes = params.filterScope?.allowedServices;

  const combinedRankPromise = combinedFolder
    ? getRankForFolder({
        agentId: params.agentId,
        year: params.year,
        serviceType: effectiveServiceType,
        folder: combinedFolder,
        accessibleAgentIds: params.accessibleAgentIds,
        allowedServiceTypes,
      })
    : Promise.resolve(null);
  const leaderRankPromise =
    leaderFolder && leaderFolder.id === combinedFolder?.id
      ? combinedRankPromise
      : leaderFolder
        ? getRankForFolder({
            agentId: params.agentId,
            year: params.year,
            serviceType: effectiveServiceType,
            folder: leaderFolder,
            accessibleAgentIds: params.accessibleAgentIds,
            allowedServiceTypes,
          })
        : Promise.resolve(null);
  const forecastPromise = generateSidakAgentForecast({
    request: {
      year: params.year,
      serviceType: effectiveServiceType,
      startMonth: 1,
      horizonMonths: 3,
    },
    // Only this agent's entry is used; access was checked above.
    accessibleAgentIds: [params.agentId],
    allowedServiceTypes,
  }).then((forecastResponse) => {
    const entries = [
      ...forecastResponse.improvingAgents,
      ...forecastResponse.decliningAgents,
      ...forecastResponse.stableAgents,
      ...forecastResponse.watchlistAgents,
    ];
    return mapForecastEntry(
      entries.find((item) => item.agentId === params.agentId) ?? null,
    );
  });

  const [combinedRankResult, leaderRankResult, forecastResult] =
    await Promise.allSettled([
      combinedRankPromise,
      leaderRankPromise,
      forecastPromise,
    ]);

  return {
    context: {
      agentId: params.agentId,
      year: params.year,
      serviceType: effectiveServiceType,
      periodMode: "ytd",
    },
    combinedTeam: settledValue(combinedRankResult),
    leaderTeam: settledValue(leaderRankResult),
    forecast: settledValue(forecastResult),
  };
}
