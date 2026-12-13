import type { CSSProperties } from "react";
import type { DashboardInsights } from "@trainers/types";
import { useSeenOnce } from "@/hooks/useSeenOnce";
import type { ParetoViewModel } from "./pareto-view-model";
import SidakDashboardPanel from "./SidakDashboardPanel";

interface Props {
  viewModel: ParetoViewModel;
  serviceLabel: string;
  insights?: DashboardInsights | null;
}

const COUNT = new Intl.NumberFormat("id-ID");
const VISIBLE_ROWS = 8;

/** Pareto as a ranked list: full parameter names, one axis, cumulative share as text. */
export default function SidakParameterRanking({
  viewModel,
  serviceLabel,
  insights,
}: Props) {
  const { chartData, insight } = viewModel;
  const focus = insights?.focusParameter;
  const focusedRow = chartData.find((row) => row.fullName === focus?.name);
  const rows =
    focusedRow && !chartData.slice(0, VISIBLE_ROWS).includes(focusedRow)
      ? [...chartData.slice(0, VISIBLE_ROWS - 1), focusedRow]
      : chartData.slice(0, VISIBLE_ROWS);
  const maxCount = Math.max(1, ...rows.map((row) => row.count));
  const total = insight?.totalCount ?? 0;
  const [listRef, barsSeen] = useSeenOnce<HTMLOListElement>(rows.length > 0);

  return (
    <SidakDashboardPanel
      id="sidak-parameter-ranking-title"
      title="Parameter teratas"
      description={`Sumber temuan terbanyak · ${serviceLabel}`}
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-label text-muted-foreground">
          Data kategori temuan belum tersedia.
        </p>
      ) : (
        <>
          <ol
            ref={listRef}
            data-shown={barsSeen ? "" : undefined}
            className="sidak-bar-list mb-5 space-y-3.5"
          >
            {rows.map((row, index) => {
              const share =
                total > 0 ? Math.round((row.count / total) * 100) : 0;
              const critical = row.category === "critical";
              const change = insights?.parameterChanges.find(
                (item) => item.name === row.fullName,
              )?.change;
              return (
                <li key={row.fullName} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 text-label leading-5 text-foreground">
                      <span className="font-medium">{row.fullName}</span>
                      {critical && (
                        <span className="ml-2 text-caption font-medium whitespace-nowrap text-destructive-text">
                          Kritikal
                        </span>
                      )}
                    </p>
                    <p className="shrink-0 text-label tabular-nums">
                      <span className="font-semibold text-foreground">
                        {COUNT.format(row.count)}
                      </span>
                      <span className="ml-2 inline-block w-10 text-right text-caption text-muted-foreground">
                        {share}%
                      </span>
                    </p>
                  </div>
                  <div
                    aria-hidden="true"
                    title={`${row.fullName}: ${row.count} temuan, kumulatif ${row.cumulative}%`}
                    className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg2/15"
                  >
                    <div
                      className={`sidak-bar-fill h-full rounded-full ${critical ? "bg-module-sidak" : "bg-foreground/70"}`}
                      style={
                        {
                          width: `${(row.count / maxCount) * 100}%`,
                          "--i": index,
                        } as CSSProperties
                      }
                    />
                  </div>
                  {change !== undefined &&
                    change !== null &&
                    insights?.previousLabel && (
                      <p
                        className={`mt-1 text-caption tabular-nums ${change > 0 ? "text-destructive-text" : change < 0 ? "text-success" : "text-muted-foreground"}`}
                      >
                        {change === 0
                          ? "tetap"
                          : `${change > 0 ? "+" : "−"}${COUNT.format(Math.abs(change))} vs ${insights.previousLabel}`}
                      </p>
                    )}
                </li>
              );
            })}
          </ol>
          {insight && (
            <p className="mt-auto border-t border-border pt-4 text-label text-fg2">
              <span className="font-semibold text-foreground">
                {insight.focusItems.length} parameter menyumbang{" "}
                {insight.focusShare}% dari {COUNT.format(insight.totalCount)}{" "}
                temuan.
              </span>{" "}
              Mulai review dari parameter ini.
              {focus &&
                ` ${focus.name} naik paling tajam, jadi prioritas pertama.`}
            </p>
          )}
        </>
      )}
    </SidakDashboardPanel>
  );
}
