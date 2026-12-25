import {
  SIDAK_QA_TARGET,
  type TnaAgentCategory,
  type TnaCoachingPattern,
} from "@trainers/types";

/**
 * Coaching priority rules (plans/markdown/tna-prioritas-agen.md), approved by
 * Fajar 2026-12-25. Pure: months in, category out.
 */
export const RECENT_MONTHS = 3;
const HISTORY_MONTHS = 12;
const MIN_HISTORY = 3;
const DROP_POINTS = 2;

export interface AgentMonth {
  score: number;
  /** Score as if Proper Input findings had not lost any point. */
  scoreWithoutProperInput: number;
  /** Findings per parameter name. */
  findings: ReadonlyMap<string, number>;
}
/** One agent's months in one service, by month index. */
export type AgentMonths = ReadonlyMap<number, AgentMonth>;

export interface AgentVerdict {
  category: TnaAgentCategory;
  recent: (AgentMonth | null)[];
  mean: number | null;
  historyMean: number | null;
  historyMonths: number;
  historyLowMonths: number;
  pattern: TnaCoachingPattern | null;
  properInputDriven: boolean;
  focus: { name: string; months: number; findings: number } | null;
}

const isLow = (score: number) => score < SIDAK_QA_TARGET;
const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const needsCoaching = (scores: number[]) =>
  isLow(average(scores)) && scores.filter(isLow).length >= 2;

/** Findings per parameter over the recent months, most recurrent first. */
export function recentParameters(recent: (AgentMonth | null)[]) {
  const names = new Set(recent.flatMap((m) => [...(m?.findings.keys() ?? [])]));
  return [...names]
    .map((name) => {
      const perMonth = recent.map((m) => m?.findings.get(name) ?? 0);
      return {
        name,
        perMonth,
        months: perMonth.filter((n) => n > 0).length,
        findings: perMonth.reduce((a, b) => a + b, 0),
      };
    })
    .sort(
      (a, b) =>
        b.months - a.months ||
        b.findings - a.findings ||
        a.name.localeCompare(b.name, "id"),
    );
}

/** Verdict for the three periods that end at month index `last`. */
export function judgeAgent(
  months: AgentMonths,
  last: number,
  isProperInput: (parameterName: string) => boolean,
): AgentVerdict {
  const window = (from: number, to: number) => {
    const found: (AgentMonth | null)[] = [];
    for (let i = from; i <= to; i++) found.push(months.get(i) ?? null);
    return found;
  };
  const recent = window(last - RECENT_MONTHS + 1, last);
  const history = window(
    last - RECENT_MONTHS - HISTORY_MONTHS + 1,
    last - RECENT_MONTHS,
  ).filter((m) => m !== null);
  const historyMean =
    history.length >= MIN_HISTORY ? average(history.map((m) => m.score)) : null;
  const historyLowMonths = history.filter((m) => isLow(m.score)).length;

  const parameters = recentParameters(recent);
  const others = parameters.filter((p) => !isProperInput(p.name));
  // Proper Input almost always recurs, so it is the focus only when nothing
  // else does.
  const top =
    others[0] && others[0].months > 1
      ? others[0]
      : (parameters.find((p) => p.months > 1) ?? others[0] ?? parameters[0]);

  const base = {
    recent,
    historyMean,
    historyMonths: history.length,
    historyLowMonths,
    pattern: null,
    properInputDriven: false,
    focus: top
      ? { name: top.name, months: top.months, findings: top.findings }
      : null,
  };
  const audited = recent.filter((m) => m !== null);
  if (audited.length < RECENT_MONTHS)
    return { ...base, category: "data_kurang", mean: null };

  const scores = audited.map((m) => m.score);
  const mean = average(scores);
  if (needsCoaching(scores))
    return {
      ...base,
      category: "coaching",
      mean,
      pattern:
        history.length < MIN_HISTORY
          ? "riwayat_pendek"
          : historyLowMonths * 2 >= history.length
            ? "berulang"
            : "baru_turun",
      properInputDriven: !needsCoaching(
        audited.map((m) => m.scoreWithoutProperInput),
      ),
    };
  const dropped = historyMean !== null && historyMean - mean >= DROP_POINTS;
  const category: TnaAgentCategory =
    scores.some(isLow) || dropped
      ? "pantau"
      : others.some((p) => p.months === RECENT_MONTHS)
        ? "perbaiki"
        : "pertahankan";
  return { ...base, category, mean };
}
