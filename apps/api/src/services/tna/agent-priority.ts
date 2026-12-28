import {
  SIDAK_QA_TARGET,
  type ServiceType,
  type TnaAgentParameter,
  type TnaAgentPattern,
  type TnaAgentPriority,
  type TnaAgentPriorityDetail,
  type TnaAgentPriorityList,
  type TnaAgentTicket,
  type TnaAgentTraining,
  type TnaCoachingChanges,
  type TnaCoachingPattern,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { createTtlCache } from "../../lib/ttl-cache";
import { monthIndex, toMonth } from "../efek/report";
import { listEfekTrainingForAgent } from "../efek/training";
import { findingParameterName } from "../sidak/agent-month-score";
import { classifyFinding } from "../sidak/agent-root-causes";
import {
  withProfilerPhotoUrl,
  withProfilerPhotoUrls,
} from "../profiler-photo-storage";
import {
  hasLeft,
  leftByEndOf,
  loadAgentMonths,
  LOADED_MONTHS,
  properInputRule,
  type AgentHistory,
  type AgentMonthData,
} from "./agent-months";
import {
  judgeAgent,
  RECENT_MONTHS,
  recentParameters,
  type AgentVerdict,
} from "./agent-priority-rules";
import { TnaServiceError } from "./errors";

const CHANGE_HISTORY_MONTHS = 6;

// Every admin and trainer dashboard reads this, so it is kept for a minute.
const changesCache = createTtlCache<"all", TnaCoachingChanges | null>();

interface Judged {
  agent: AgentHistory;
  service: ServiceType;
  verdict: AgentVerdict;
}

/** The service audited in that period; the busiest one if there are several. */
function serviceAt(agent: AgentHistory, index: number): ServiceType | null {
  let best: { service: ServiceType; sessions: number } | null = null;
  for (const [service, months] of agent.services) {
    const sessions = months.get(index)?.sessions;
    if (sessions !== undefined && (!best || sessions > best.sessions))
      best = { service, sessions };
  }
  return best?.service ?? null;
}

const judge = (agent: AgentHistory, service: ServiceType, index: number) =>
  judgeAgent(agent.services.get(service)!, index, properInputRule(service));

/** Agents audited in the period, with their verdict at that time. */
function judgeAll(data: AgentMonthData, index: number): Map<string, Judged> {
  const judged = new Map<string, Judged>();
  for (const [id, agent] of data.agents) {
    if (leftByEndOf(agent, index) || (index === data.last && hasLeft(agent)))
      continue;
    const service = serviceAt(agent, index);
    if (service)
      judged.set(id, {
        agent,
        service,
        verdict: judge(agent, service, index),
      });
  }
  return judged;
}

const round = (n: number) => Math.round(n * 100) / 100;
const roundOrNull = (n: number | null) => (n === null ? null : round(n));

function toPriority(
  { agent, service, verdict }: Judged,
  last: number,
): TnaAgentPriority {
  const { person } = agent;
  return {
    peserta_id: person.id,
    nama: person.nama ?? "",
    tim: person.tim ?? null,
    foto_url: person.foto_url ?? null,
    photo_frame: person.photo_frame ?? null,
    service_type: service,
    category: verdict.category,
    months: verdict.recent.map((month, i) => ({
      ...toMonth(last - RECENT_MONTHS + 1 + i),
      score: roundOrNull(month?.score ?? null),
    })),
    mean: roundOrNull(verdict.mean),
    history_mean: roundOrNull(verdict.historyMean),
    history_months: verdict.historyMonths,
    history_low_months: verdict.historyLowMonths,
    pattern: verdict.pattern,
    proper_input_driven: verdict.properInputDriven,
    recently_improved:
      verdict.category !== "coaching" &&
      [1, 2, 3].some(
        (back) => judge(agent, service, last - back).category === "coaching",
      ),
    focus: verdict.focus,
  };
}

const CATEGORY_ORDER: Record<TnaAgentPriority["category"], number> = {
  coaching: 0,
  pantau: 1,
  perbaiki: 2,
  pertahankan: 3,
  data_kurang: 4,
};
// Share still below target three months later: recurring 67%, fresh drop 20%.
const PATTERN_ORDER: Record<TnaCoachingPattern, number> = {
  berulang: 0,
  riwayat_pendek: 1,
  baru_turun: 2,
};
const byUrgency = (a: TnaAgentPriority, b: TnaAgentPriority) =>
  CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] ||
  Number(a.proper_input_driven) - Number(b.proper_input_driven) ||
  (a.pattern && b.pattern
    ? PATTERN_ORDER[a.pattern] - PATTERN_ORDER[b.pattern]
    : 0) ||
  (a.mean ?? 0) - (b.mean ?? 0) ||
  a.nama.localeCompare(b.nama, "id");

export async function listTnaAgentPriorities(): Promise<TnaAgentPriorityList> {
  const data = await loadAgentMonths();
  const { last } = data;
  if (last === null)
    return { period: null, target: SIDAK_QA_TARGET, agents: [] };
  return {
    period: toMonth(last),
    target: SIDAK_QA_TARGET,
    agents: await withProfilerPhotoUrls(
      [...judgeAll(data, last).values()]
        .map((judged) => toPriority(judged, last))
        .sort(byUrgency),
    ),
  };
}

type TicketRow = {
  id: string;
  period_id: string;
  indicator_id: string;
  rule_indicator_id: string | null;
  no_tiket: string | null;
  tanggal_layanan: string | null;
  jam_layanan: string | null;
  ketidaksesuaian: string | null;
  sebaiknya: string | null;
  is_countable: boolean;
};

async function loadTickets(
  data: AgentMonthData,
  { agent, service }: Judged,
  last: number,
): Promise<{ tickets: TnaAgentTicket[]; patterns: TnaAgentPattern[] }> {
  const indexById = new Map<string, number>();
  for (let index = last - RECENT_MONTHS + 1; index <= last; index++) {
    const id = data.periodIds.get(index);
    if (id) indexById.set(id, index);
  }
  const rows = await fetchAllPages<TicketRow>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("qa_temuan")
        .select(
          "id, period_id, indicator_id, rule_indicator_id, no_tiket, tanggal_layanan, jam_layanan, ketidaksesuaian, sebaiknya, is_countable",
        )
        .eq("peserta_id", agent.person.id)
        .eq("service_type", service)
        .in("period_id", [...indexById.keys()])
        .order("id")
        .range(from, to),
  });
  const patterns = new Map<string, TnaAgentPattern>();
  const tickets: (TnaAgentTicket & { index: number })[] = [];
  for (const row of rows) {
    if (!row.is_countable) continue;
    const context = await data.contextFor(service, row.period_id);
    const parameter =
      findingParameterName(row, context) ?? "Parameter tidak dikenal";
    const cluster = classifyFinding(row, parameter, service);
    const pattern = patterns.get(cluster.clusterId);
    if (pattern) pattern.findings += 1;
    else
      patterns.set(cluster.clusterId, {
        cluster_id: cluster.clusterId,
        label: cluster.label,
        recommendation: cluster.recommendation,
        findings: 1,
      });
    const index = indexById.get(row.period_id)!;
    tickets.push({
      ...toMonth(index),
      index,
      id: row.id,
      no_tiket: row.no_tiket?.trim() || null,
      tanggal_layanan: row.tanggal_layanan,
      jam_layanan: row.jam_layanan,
      parameter,
      cluster_id: cluster.clusterId,
      ketidaksesuaian: row.ketidaksesuaian?.trim() || null,
      sebaiknya: row.sebaiknya?.trim() || null,
    });
  }
  const isOther = (p: TnaAgentPattern) => Number(p.cluster_id === "lainnya");
  return {
    tickets: tickets
      .sort(
        (a, b) =>
          b.index - a.index ||
          (b.tanggal_layanan ?? "").localeCompare(a.tanggal_layanan ?? "") ||
          a.id.localeCompare(b.id),
      )
      .map(({ index: _index, ...ticket }) => ticket),
    patterns: [...patterns.values()].sort(
      (a, b) =>
        isOther(a) - isOther(b) ||
        b.findings - a.findings ||
        a.label.localeCompare(b.label, "id"),
    ),
  };
}

async function loadTrainings(
  { agent, service }: Judged,
  last: number,
): Promise<TnaAgentTraining[]> {
  const months = agent.services.get(service)!;
  const meanOf = (from: number, to: number) => {
    const scores: number[] = [];
    for (let i = from; i <= Math.min(to, last); i++) {
      const score = months.get(i)?.score;
      if (score !== undefined) scores.push(score);
    }
    return scores.length
      ? round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null;
  };
  const indexOf = (date: string) =>
    monthIndex(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
  return (await listEfekTrainingForAgent(agent.person.id)).map((s) => ({
    session_id: s.sessionId,
    program_name: s.programName,
    title: s.title,
    start_date: s.startDate,
    end_date: s.endDate,
    score_before: meanOf(indexOf(s.startDate) - 3, indexOf(s.startDate) - 1),
    score_after: meanOf(indexOf(s.endDate) + 1, indexOf(s.endDate) + 3),
  }));
}

async function isAccountLinked(pesertaId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select("akun_id")
    .eq("id", pesertaId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.akun_id);
}

export async function getTnaAgentPriority(
  pesertaId: string,
): Promise<TnaAgentPriorityDetail> {
  const data = await loadAgentMonths();
  const { last } = data;
  const judged =
    last === null ? undefined : judgeAll(data, last).get(pesertaId);
  if (last === null || !judged)
    throw new TnaServiceError(
      "TNA_AGENT_NOT_FOUND",
      404,
      "Agen ini tidak diaudit di periode SIDAK terakhir, jadi belum ada prioritas coaching.",
    );
  const { agent, service, verdict } = judged;
  const isProperInput = properInputRule(service);
  const months = agent.services.get(service)!;

  const history: TnaAgentPriorityDetail["history"] = [];
  const start = Math.max(last - LOADED_MONTHS + 1, Math.min(...months.keys()));
  for (let index = start; index <= last; index++)
    history.push({
      ...toMonth(index),
      score: roundOrNull(months.get(index)?.score ?? null),
    });

  let since: number | null = null;
  for (
    let index = last;
    judge(agent, service, index).category === "coaching";
    index--
  )
    since = index;

  const parameters: TnaAgentParameter[] = recentParameters(verdict.recent)
    .map(({ name, perMonth }) => ({
      name,
      proper_input: isProperInput(name),
      findings: perMonth as [number, number, number],
    }))
    .sort((a, b) => Number(a.proper_input) - Number(b.proper_input));

  const [signedAgent, found, trainings, account_linked] = await Promise.all([
    withProfilerPhotoUrl(toPriority(judged, last)),
    loadTickets(data, judged, last),
    loadTrainings(judged, last),
    isAccountLinked(pesertaId),
  ]);
  return {
    period: toMonth(last),
    target: SIDAK_QA_TARGET,
    agent: signedAgent,
    history,
    coaching_since: since === null ? null : toMonth(since),
    parameters,
    ...found,
    trainings,
    account_linked,
  };
}

async function loadCoachingChanges(): Promise<TnaCoachingChanges | null> {
  const data = await loadAgentMonths();
  const { last } = data;
  if (last === null) return null;
  const at = Array.from({ length: CHANGE_HISTORY_MONTHS }, (_, i) =>
    judgeAll(data, last - CHANGE_HISTORY_MONTHS + 1 + i),
  );
  const now = at.at(-1)!;
  const before = at.at(-2)!;
  const isCoaching = (judged?: Judged) =>
    judged?.verdict.category === "coaching";
  const describe = ({ agent, service, verdict }: Judged) => ({
    peserta_id: agent.person.id,
    nama: agent.person.nama ?? "",
    service_type: service,
    mean: roundOrNull(verdict.mean),
  });
  const byName = (a: { nama: string }, b: { nama: string }) =>
    a.nama.localeCompare(b.nama, "id");

  const entered: TnaCoachingChanges["entered"] = [];
  for (const [id, judged] of now)
    if (isCoaching(judged) && !isCoaching(before.get(id)))
      entered.push({
        ...describe(judged),
        low_months: judged.verdict.recent.filter(
          (m) => m !== null && m.score < SIDAK_QA_TARGET,
        ).length,
      });

  const left: TnaCoachingChanges["left"] = [];
  for (const [id, previous] of before) {
    const current = now.get(id);
    if (!isCoaching(previous) || isCoaching(current)) continue;
    left.push(
      current
        ? {
            ...describe(current),
            reason:
              current.service === previous.service
                ? "membaik"
                : "pindah_layanan",
            category: current.verdict.category,
          }
        : {
            ...describe(previous),
            mean: null,
            reason: hasLeft(previous.agent) ? "resign" : "tidak_diaudit",
            category: null,
          },
    );
  }
  return {
    period: toMonth(last),
    previous: toMonth(last - 1),
    history: at.map((judged, i) => ({
      ...toMonth(last - CHANGE_HISTORY_MONTHS + 1 + i),
      count: [...judged.values()].filter(isCoaching).length,
    })),
    entered: entered.sort(byName),
    left: left.sort(byName),
  };
}

/** Who joined and left the coaching list since the previous closed period. */
export const getCoachingChanges = () =>
  changesCache.get("all", loadCoachingChanges);
