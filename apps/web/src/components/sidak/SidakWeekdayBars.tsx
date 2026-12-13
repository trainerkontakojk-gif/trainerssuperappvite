import { useMemo, type CSSProperties } from "react";
import { useSeenOnce } from "@/hooks/useSeenOnce";
import { WEEKDAY_FULL, buildHeatmapInsights } from "./heatmap-insights";
import type { HeatmapDay } from "./SidakHeatmapCalendar";

const INTEGER = new Intl.NumberFormat("id-ID");
const PERCENT = new Intl.NumberFormat("id-ID", {
  style: "percent",
  maximumFractionDigits: 0,
});

/** Porsi satu hari dari total temuan Senin–Minggu, dibulatkan, mis. "84%". */
function formatShare(total: number, sum: number) {
  return PERCENT.format(sum > 0 ? total / sum : 0);
}
const WEEKDAY_SHORT = WEEKDAY_FULL.map((label) => label.slice(0, 3));

/**
 * Bar jumlah temuan per hari dalam minggu (Senin–Minggu). Dipakai Dashboard
 * dan di bawah kalender Heatmap supaya hari bisa dibandingkan sekilas. Angka
 * tiap bar tertulis, dengan persentase (porsi dari total Senin–Minggu) di
 * bawahnya bila hari itu ada temuan; bar tertinggi diberi warna penuh.
 */
export function SidakWeekdayBars({
  totals,
  year,
}: {
  totals: readonly number[];
  year: number;
}) {
  const max = Math.max(...totals);
  const sum = totals.reduce((acc, total) => acc + total, 0);
  const describe = (total: number, index: number) =>
    `${WEEKDAY_FULL[index]}: ${INTEGER.format(total)} temuan (${formatShare(total, sum)})`;
  return (
    <div
      role="img"
      aria-label={`Temuan per hari dalam minggu ${year}: ${totals
        .map(describe)
        .join(", ")}`}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="relative min-h-32 flex-1 border-b border-border">
        <div className="absolute inset-0 flex items-end gap-2 pt-10">
          {totals.map((total, index) => {
            const isPeak = total > 0 && total === max;
            return (
              <div
                key={WEEKDAY_FULL[index]}
                className="flex h-full flex-1 items-end"
              >
                {/* Tinggi di `.sidak-weekday-col` (berpindah pelan saat data
                    berganti); isinya `.sidak-weekday-fill` yang tumbuh dari
                    bawah, jadi angka di atas batang tidak ikut ditarik. */}
                <div
                  className="sidak-weekday-col relative w-full"
                  style={{
                    height:
                      total > 0
                        ? `${Math.max(4, (total / max) * 100)}%`
                        : "2px",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={`sidak-weekday-fill absolute inset-0 rounded-t-[3px] ${
                      isPeak ? "bg-foreground" : "bg-foreground/45"
                    }`}
                    style={{ "--i": index } as CSSProperties}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-full mb-1 flex flex-col items-center leading-4 tabular-nums"
                  >
                    <span
                      className={`text-caption ${
                        isPeak
                          ? "font-semibold text-foreground"
                          : "font-medium text-fg2"
                      }`}
                    >
                      {INTEGER.format(total)}
                    </span>
                    {total > 0 ? (
                      <span className="text-caption whitespace-nowrap text-muted-foreground">
                        {formatShare(total, sum)}
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mt-1.5 flex gap-2 text-center text-caption text-muted-foreground"
      >
        {WEEKDAY_SHORT.map((label) => (
          <span key={label} className="flex-1">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Bagian "Per hari" di Heatmap: satu bar horizontal per hari (Senin di atas),
 * angka dan porsi di ujung baris. Hari puncak ditebalkan dan diberi
 * `data-peak`, jadi tidak hanya dibedakan lewat warna.
 */
export function SidakWeekdayPattern({
  days,
  year,
}: {
  days: HeatmapDay[];
  year: number;
}) {
  const insights = useMemo(() => buildHeatmapInsights(days), [days]);
  const totals = insights.weekdayTotals;
  const max = Math.max(...totals);
  const sum = totals.reduce((acc, total) => acc + total, 0);
  const [listRef, barsSeen] = useSeenOnce<HTMLUListElement>(true);
  return (
    <div
      role="group"
      aria-labelledby="sidak-weekday-pattern-title"
      className={`flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5`}
    >
      <h3
        id="sidak-weekday-pattern-title"
        className="font-display text-body font-bold tracking-tight text-foreground"
      >
        Per hari
      </h3>
      <ul
        ref={listRef}
        role="list"
        aria-label={`Temuan per hari dalam minggu ${year}`}
        data-shown={barsSeen ? "" : undefined}
        className="sidak-bar-list flex flex-col gap-1.5"
      >
        {totals.map((total, index) => {
          const isPeak = total > 0 && total === max;
          return (
            <li
              key={WEEKDAY_FULL[index]}
              data-peak={isPeak || undefined}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)_5rem] items-center gap-3 text-label"
            >
              <span
                className={
                  isPeak ? "font-semibold text-foreground" : "text-fg2"
                }
              >
                <span aria-hidden="true">{WEEKDAY_SHORT[index]}</span>
                <span className="sr-only">{WEEKDAY_FULL[index]}</span>
              </span>
              <span
                aria-hidden="true"
                className="h-5 overflow-hidden rounded-[5px] bg-muted"
              >
                <span
                  className={`sidak-bar-fill block h-full rounded-[5px] forced-color-adjust-none forced-colors:bg-[CanvasText] ${isPeak ? "bg-foreground" : "bg-foreground/40"}`}
                  style={
                    {
                      width:
                        total > 0 ? `${Math.max(2, (total / max) * 100)}%` : 0,
                      "--i": index,
                    } as CSSProperties
                  }
                />
              </span>
              <span className="flex items-baseline justify-end gap-1.5 tabular-nums">
                <span
                  className={`font-mono ${isPeak ? "font-semibold text-foreground" : "font-medium text-fg2"}`}
                >
                  {INTEGER.format(total)}
                  <span className="sr-only"> temuan</span>
                </span>
                {total > 0 ? (
                  <span className="text-caption text-muted-foreground">
                    {formatShare(total, sum)}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
