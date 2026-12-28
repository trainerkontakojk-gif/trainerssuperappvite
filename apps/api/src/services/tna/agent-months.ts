import {
  getSidakOpenPeriod,
  getSidakPeriodStartDate,
  wibToday,
  type QAPeriod,
  type ServiceType,
} from "@trainers/types";
import {
  DEFAULT_SERVICE_WEIGHTS,
  isAgentExcluded,
  isServiceType,
} from "../../lib/scoring";
import { supabaseAdmin } from "../../lib/supabase";
import { isProperInputIndicator } from "../efek/proper-input";
import { monthIndex, toMonth } from "../efek/report";
import {
  findingParameterName,
  scoreAgentMonth,
} from "../sidak/agent-month-score";
import { getIndicators, getPeriods } from "../sidak/period-indicator";
import {
  createPeriodScoringLoaders,
  getAllServiceWeights,
  loadPeriodScoringContext,
  mergeServiceWeights,
  type PeriodScoringContext,
} from "../sidak/period-scoring-context";
import { loadSessionCutoffResolver } from "../sidak/scoring-policy";
import {
  getDashboardPeserta,
  getYearTemuanRows,
  type CachedPeserta,
  type CachedTemuanRow,
} from "../sidak/temuan-row-cache";
import type { AgentMonth } from "./agent-priority-rules";

/** Closed periods kept: the 24 the charts show also cover every rule window. */
export const LOADED_MONTHS = 24;

/** Recording quality is the Pencatatan service's actual job. */
export const properInputRule = (service: ServiceType) =>
  service === "pencatatan" ? () => false : isProperInputIndicator;

export interface AgentHistory {
  person: CachedPeserta;
  /** Last working date of an open resignation. */
  lastWorkingDate: string | null;
  services: Map<ServiceType, Map<number, AgentMonth & { sessions: number }>>;
}
export interface AgentMonthData {
  /** Month index of the last closed period with audits; null without any. */
  last: number | null;
  agents: Map<string, AgentHistory>;
  /** Period id by month index. */
  periodIds: ReadonlyMap<number, string>;
  contextFor: (
    service: ServiceType,
    periodId: string,
  ) => Promise<PeriodScoringContext>;
}

async function loadOpenResignations() {
  const { data, error } = await supabaseAdmin
    .from("profiler_resignations")
    .select("peserta_id, last_working_date")
    .eq("status", "open");
  if (error) throw error;
  return new Map(data.map((r) => [r.peserta_id, r.last_working_date]));
}

/** Had the agent stopped working before the period after `index` began? */
export function leftByEndOf(agent: AgentHistory, index: number): boolean {
  return (
    agent.lastWorkingDate !== null &&
    agent.lastWorkingDate < getSidakPeriodStartDate(toMonth(index + 1))
  );
}
export const hasLeft = (agent: AgentHistory) =>
  agent.lastWorkingDate !== null && agent.lastWorkingDate < wibToday();

/**
 * Every agent's monthly score and findings for the last closed SIDAK periods,
 * scored like the SIDAK agent page. Rows come from the per-year SIDAK cache.
 */
export async function loadAgentMonths(): Promise<AgentMonthData> {
  const open = getSidakOpenPeriod();
  const openIndex = monthIndex(open.year, open.month);
  const first = openIndex - LOADED_MONTHS;
  const [periods, indicators, weights, people, resignations] =
    await Promise.all([
      getPeriods(),
      getIndicators(),
      getAllServiceWeights(),
      getDashboardPeserta(),
      loadOpenResignations(),
    ]);
  if (weights.error) throw weights.error;
  const closed = new Map<string, number>();
  const years = new Set<number>();
  for (const p of periods as QAPeriod[]) {
    const index = monthIndex(p.year, p.month);
    if (index < first || index >= openIndex) continue;
    closed.set(p.id, index);
    years.add(p.year);
  }
  const [cutoffFor, ...yearRows] = await Promise.all([
    loadSessionCutoffResolver(periods),
    ...[...years].map(getYearTemuanRows),
  ]);

  const serviceWeights = mergeServiceWeights(
    DEFAULT_SERVICE_WEIGHTS,
    weights.data ?? [],
  );
  const loaders = createPeriodScoringLoaders(periods);
  const contexts = new Map<string, Promise<PeriodScoringContext>>();
  const contextFor: AgentMonthData["contextFor"] = (service, periodId) => {
    const key = `${service}|${periodId}`;
    let context = contexts.get(key);
    if (!context) {
      context = loadPeriodScoringContext(
        service,
        periodId,
        indicators,
        serviceWeights[service],
        loaders,
      );
      contexts.set(key, context);
    }
    return context;
  };

  const agents = new Map<string, AgentHistory>();
  for (const person of people)
    if (!isAgentExcluded(person.tim, person.batch_name, person.jabatan))
      agents.set(person.id, {
        person,
        lastWorkingDate: resignations.get(person.id) ?? null,
        services: new Map(),
      });

  const groups = new Map<
    string,
    {
      agent: AgentHistory;
      service: ServiceType;
      periodId: string;
      rows: CachedTemuanRow[];
    }
  >();
  for (const row of yearRows.flat()) {
    const agent = agents.get(row.peserta_id);
    const service = row.service_type;
    if (!agent || !service || !isServiceType(service)) continue;
    if (!closed.has(row.period_id)) continue;
    const key = `${row.peserta_id}|${service}|${row.period_id}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else
      groups.set(key, {
        agent,
        service,
        periodId: row.period_id,
        rows: [row],
      });
  }

  // Load every rule set at once; one by one costs a round trip per version.
  await Promise.all(
    [...groups.values()].map((g) => contextFor(g.service, g.periodId)),
  );
  let last: number | null = null;
  for (const { agent, service, periodId, rows } of groups.values()) {
    const context = await contextFor(service, periodId);
    const cutoff = cutoffFor(periodId);
    const stat = scoreAgentMonth(rows, context, cutoff);
    if (!stat) continue;
    const findings = new Map<string, number>();
    for (const row of rows) {
      if (!row.is_countable) continue;
      const name =
        findingParameterName(row, context) ?? "Parameter tidak dikenal";
      findings.set(name, (findings.get(name) ?? 0) + 1);
    }
    const index = closed.get(periodId)!;
    last = Math.max(last ?? index, index);
    let months = agent.services.get(service);
    if (!months) agent.services.set(service, (months = new Map()));
    months.set(index, {
      score: stat.score,
      scoreWithoutProperInput: scoreAgentMonth(
        rows,
        context,
        cutoff,
        properInputRule(service),
      )!.score,
      sessions: stat.sessions,
      findings,
    });
  }
  return {
    last,
    agents,
    periodIds: new Map([...closed].map(([id, index]) => [index, id])),
    contextFor,
  };
}
