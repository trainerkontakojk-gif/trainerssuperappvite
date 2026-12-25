import { calculateQAScoreFromTemuan } from "../../lib/scoring";
import { getScoreRows } from "./dashboard-aggregation";
import {
  normalizePeriodScoringRows,
  type PeriodScoringContext,
  type PeriodScoringRow,
} from "./period-scoring-context";

export type AgentMonthRow = PeriodScoringRow & {
  is_countable: boolean;
  is_phantom_padding?: boolean | null;
};

export interface AgentMonthScore {
  score: number;
  sessions: number;
  findings: number;
}

/** Name of the parameter a row points at, in the period's rule version. */
export function findingParameterName(
  row: Pick<PeriodScoringRow, "indicator_id" | "rule_indicator_id">,
  context: PeriodScoringContext,
): string | undefined {
  const rawId = row.rule_indicator_id || row.indicator_id;
  const scoreId = context.scoreIdByAnyId.get(rawId) ?? rawId;
  return context.indicators.find((i) => i.id === scoreId)?.name;
}

/**
 * One agent's SIDAK score for one service and period, from its raw temuan.
 * Parameters matching `isIgnored` lose no points and count no findings. Null
 * when the policy leaves no session to score.
 */
export function scoreAgentMonth(
  rows: AgentMonthRow[],
  context: PeriodScoringContext,
  excludeServiceBefore: string | null | undefined,
  isIgnored: (parameterName: string) => boolean = () => false,
): AgentMonthScore | null {
  const ignoredIds = new Set(
    context.indicators.filter((i) => isIgnored(i.name)).map((i) => i.id),
  );
  const normalized = normalizePeriodScoringRows(getScoreRows(rows), context);
  const score = calculateQAScoreFromTemuan(
    context.indicators,
    ignoredIds.size
      ? normalized.map((row) =>
          ignoredIds.has(row.indicator_id) ? { ...row, nilai: 3 } : row,
        )
      : normalized,
    context.weight,
    { excludeServiceBefore },
  );
  if (!score.sessionCount) return null;
  return {
    score: score.finalScore,
    sessions: score.sessionCount,
    findings: rows.filter((row) => {
      const rawId = row.rule_indicator_id || row.indicator_id;
      return (
        row.is_countable &&
        !ignoredIds.has(context.scoreIdByAnyId.get(rawId) ?? rawId)
      );
    }).length,
  };
}
