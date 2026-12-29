import {
  describeFindingsChange,
  WAITING_FINISHED_PERIODS_TEXT,
  formatInsightNumber,
  type DashboardData,
  type DashboardInsightAgent,
  type DashboardInsights,
  type QAIndicator,
  type QAPeriod,
} from "@trainers/types";
import { isServiceType } from "../../lib/scoring";
import { roundTo } from "../../lib/math-utils";
import {
  deriveAgentRootCauses,
  FALLBACK_ROOT_CAUSE_RECOMMENDATION,
} from "./agent-root-causes";
import type { DashboardTemuanRow } from "./dashboard-types";
import { SIDAK_COMPLIANCE_TARGET } from "./shared-constants";

interface Input {
  periodMetrics: DashboardData["periodMetrics"];
  paramTrend: DashboardData["paramTrend"];
  paretoData: DashboardData["paretoData"];
  parameterAgents: ReadonlyMap<
    string,
    ReadonlyMap<string, DashboardInsightAgent>
  >;
  parameterRows: ReadonlyMap<string, DashboardTemuanRow[]>;
  indicators: QAIndicator[];
  periodById: Map<string, QAPeriod>;
  hasFindings: boolean;
  runningPeriod: DashboardInsights["runningPeriod"];
}
const fmt = formatInsightNumber;
/** Kenaikan absolut minimal agar sebuah parameter menjadi fokus. */
const FOCUS_MIN_INCREASE = 5;

/**
 * Pisahkan periode yang masih berjalan supaya angka yang belum penuh tidak
 * dibandingkan dengan periode penuh. Bila hanya periode itu yang dipilih,
 * angkanya tetap dipakai, tanpa pembanding.
 */
export function splitRunningPeriod(
  trends: Pick<Input, "paramTrend" | "periodMetrics">,
  runningPeriodId: string | undefined,
): Pick<Input, "paramTrend" | "periodMetrics" | "runningPeriod"> {
  const { paramTrend, periodMetrics } = trends;
  const last = periodMetrics.at(-1);
  if (!last || last.periodId !== runningPeriodId)
    return { paramTrend, periodMetrics, runningPeriod: null };
  const runningPeriod = { label: last.label, total: last.total };
  if (periodMetrics.length === 1)
    return { paramTrend, periodMetrics, runningPeriod };
  return {
    periodMetrics: periodMetrics.slice(0, -1),
    paramTrend: {
      labels: paramTrend.labels.slice(0, -1),
      datasets: paramTrend.datasets.map((ds) => ({
        ...ds,
        data: ds.data.slice(0, -1),
      })),
    },
    runningPeriod,
  };
}

export function getDashboardParameterChanges(
  input: Pick<Input, "paramTrend" | "periodMetrics">,
) {
  const previous = input.periodMetrics.at(-2);
  const parameterChanges = input.paramTrend.datasets
    .filter((ds) => !ds.isTotal)
    .map((ds) => {
      const last = ds.data.at(-1) ?? 0;
      const prev = ds.data.at(-2);
      return {
        name: ds.label,
        latestCount: last,
        change: previous && prev !== undefined ? last - prev : null,
      };
    });
  const focus = parameterChanges
    .filter((p) => p.change !== null && p.change >= FOCUS_MIN_INCREASE)
    .sort(
      (a, b) => b.change! - a.change! || a.name.localeCompare(b.name, "id"),
    )[0];
  return { parameterChanges, focus };
}

/** Pure, deterministic summary. All inputs must already have the caller's SIDAK scope. */
export function buildDashboardInsights(input: Input): DashboardInsights | null {
  const latest = input.periodMetrics.at(-1);
  const previous = input.periodMetrics.at(-2);
  if (!latest) return null;
  const perLatest =
    latest.totalAudited > 0 ? latest.total / latest.totalAudited : null;
  const perPrevious =
    previous && previous.totalAudited > 0
      ? previous.total / previous.totalAudited
      : null;
  const changePct =
    previous && previous.total > 0
      ? ((latest.total - previous.total) / previous.total) * 100
      : null;
  const what: DashboardInsights["what"] = {
    ...describeFindingsChange(
      {
        label: latest.label,
        total: latest.total,
        audited: latest.totalAudited,
      },
      previous && {
        label: previous.label,
        total: previous.total,
        audited: previous.totalAudited,
      },
    ),
    findingsChangePct: changePct === null ? null : roundTo(changePct, 1),
    perAuditedLatest: perLatest === null ? null : roundTo(perLatest, 1),
    perAuditedPrevious: perPrevious === null ? null : roundTo(perPrevious, 1),
  };
  // "Pilih rentang minimal dua bulan" keliru bila bulan keduanya belum selesai.
  if (!previous && input.runningPeriod)
    what.text = WAITING_FINISHED_PERIODS_TEXT;
  const { parameterChanges, focus } = getDashboardParameterChanges(input);
  let focusParameter: DashboardInsights["focusParameter"] = null;
  if (focus) {
    const temuan = (input.parameterRows.get(focus.name) ?? []).flatMap(
      (row, index) => {
        if (!isServiceType(row.service_type)) return [];
        return [
          {
            id: row.id ?? `finding-${index}`,
            period_id: row.period_id,
            indicator_id: row.indicator_id,
            service_type: row.service_type,
            no_tiket: row.no_tiket ?? null,
            nilai: row.nilai ?? 3,
            tahun: row.tahun ?? undefined,
            ketidaksesuaian: row.ketidaksesuaian ?? null,
            sebaiknya: row.sebaiknya ?? null,
            is_phantom_padding: row.is_phantom_padding ?? false,
          },
        ];
      },
    );
    const causes = deriveAgentRootCauses({
      temuan,
      indicators: input.indicators,
      periodById: input.periodById,
      maxResults: 1,
    });
    focusParameter = {
      name: focus.name,
      category:
        input.paretoData.find((p) => p.name === focus.name)?.category ?? "none",
      latestCount: focus.latestCount,
      change: focus.change!,
      recommendation:
        causes[0]?.recommendation ?? FALLBACK_ROOT_CAUSE_RECOMMENDATION,
      agents: [...(input.parameterAgents.get(focus.name)?.values() ?? [])]
        .sort(
          (a, b) =>
            b.count - a.count ||
            a.nama.localeCompare(b.nama, "id") ||
            a.agentId.localeCompare(b.agentId),
        )
        .slice(0, 10),
    };
  }
  const target = SIDAK_COMPLIANCE_TARGET;
  const below =
    latest.totalAudited > 0
      ? Math.max(0, latest.totalAudited - latest.compliance)
      : null;
  const gap =
    latest.totalAudited > 0 && latest.avgAgentScore < target
      ? roundTo(target - latest.avgAgentScore, 1)
      : null;
  const soWhat: DashboardInsights["soWhat"] = {
    headline: "Belum ada skor",
    text: `Belum ada skor audit untuk ${latest.label}.`,
    tone: "neutral",
    scoreGapToTarget: gap,
    belowTargetCount: below,
  };
  if (below !== null) {
    const score = `Skor rata-rata ${fmt(latest.avgAgentScore)}% di ${latest.label}`;
    if (gap !== null) {
      soWhat.headline = `Kurang ${fmt(gap)} poin dari target ${target}`;
      soWhat.text = `${score}, ${fmt(gap)} poin di bawah target ${target}; ${fmt(below)} agen masih di bawah ${target}.`;
      soWhat.tone = "bad";
    } else {
      soWhat.headline =
        below === 0
          ? `Target ${target} tercapai`
          : latest.avgAgentScore > target
            ? `Rata-rata skor di atas target ${target}`
            : `Rata-rata skor tepat pada target ${target}`;
      const scoreVsTarget =
        latest.avgAgentScore > target
          ? `di atas target ${target}`
          : `tepat pada target ${target}`;
      soWhat.text =
        below === 0
          ? `${score}, ${scoreVsTarget}; semua agen yang diaudit sudah mencapai ${target}.`
          : `${score}, ${scoreVsTarget}; tetapi ${fmt(below)} agen masih di bawah ${target}.`;
      soWhat.tone = below === 0 ? "good" : "neutral";
    }
  }
  const nowWhat: DashboardInsights["nowWhat"] = focusParameter?.agents.length
    ? {
        headline: `Coaching ${focusParameter.agents.length} agen untuk ${focusParameter.name}`,
        text: focusParameter.recommendation,
        action: "coach_focus_agents",
      }
    : input.hasFindings
      ? {
          headline: "Mulai dari agen dengan temuan terbanyak",
          text: previous
            ? `Tidak ada parameter yang naik ${FOCUS_MIN_INCREASE} temuan atau lebih dari ${previous.label}.`
            : "Belum ada periode pembanding untuk menentukan parameter fokus.",
          action: "open_ranking",
        }
      : {
          headline: "Belum ada yang perlu ditindaklanjuti",
          text: "Tidak ada temuan untuk filter ini.",
          action: "none",
        };
  return {
    latestLabel: previous ? latest.label : null,
    previousLabel: previous?.label ?? null,
    what,
    soWhat,
    focusParameter,
    nowWhat,
    runningPeriod: input.runningPeriod,
    parameterChanges,
  };
}
