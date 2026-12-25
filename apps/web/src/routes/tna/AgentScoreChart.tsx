import type { TnaAgentPriorityDetail } from "@trainers/types";
import { cn } from "@/lib/utils";
import { monthRange, scoreText } from "./agent-priority-copy";
import { periodLabel } from "./utils";

/**
 * Monthly QA score against the target; the shaded part is the last three
 * periods the category is based on. Points are HTML so they stay round while
 * the line stretches with the page.
 */
export function AgentScoreChart({
  history,
  target,
}: Pick<TnaAgentPriorityDetail, "history" | "target">) {
  const scores = history.flatMap((m) => (m.score === null ? [] : [m.score]));
  const floor = Math.min(target - 5, Math.floor(Math.min(...scores)) - 1);
  const x = (i: number) => ((i + 0.5) / history.length) * 100;
  const y = (score: number) => ((100 - score) / (100 - floor)) * 100;
  const line = history
    .flatMap((m, i) => (m.score === null ? [] : [`${x(i)},${y(m.score)}`]))
    .join(" ");
  const first = history[0]!;
  const last = history[history.length - 1]!;
  const low = scores.filter((s) => s < target).length;
  return (
    <div>
      <div
        role="img"
        aria-label={`Skor QA ${monthRange(first, last).replace("–", " sampai ")}: ${low} dari ${scores.length} bulan di bawah ${target}, terakhir ${scoreText(last.score)}.`}
        className="relative ml-8 h-[180px]"
      >
        <span
          className="absolute inset-y-0 rounded-md bg-border/60"
          style={{
            left: `${x(Math.max(0, history.length - 3)) - 50 / history.length}%`,
            right: 0,
          }}
        />
        <span
          className="absolute inset-x-0 border-t border-dashed border-destructive-text"
          style={{ top: `${y(target)}%` }}
        />
        {[100, target].map((value) => (
          <span
            key={value}
            className="absolute -left-8 -translate-y-1/2 text-caption tabular-nums text-fg2"
            style={{ top: `${y(value)}%` }}
          >
            {value}
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <polyline
            points={line}
            fill="none"
            stroke="var(--fg)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {history.map((m, i) =>
          m.score === null ? null : (
            <span
              key={`${m.year}-${m.month}`}
              title={`${periodLabel(m.year, m.month)}: ${scoreText(m.score)}`}
              className={cn(
                "absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full",
                m.score < target ? "bg-destructive-text" : "bg-foreground",
              )}
              style={{ left: `${x(i)}%`, top: `${y(m.score)}%` }}
            />
          ),
        )}
      </div>
      <div className="ml-8 mt-2 flex justify-between text-caption text-fg2">
        <span>{periodLabel(first.year, first.month)}</span>
        <span>{periodLabel(last.year, last.month)}</span>
      </div>
    </div>
  );
}
