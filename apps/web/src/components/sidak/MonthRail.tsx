import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  SIDAK_QA_TARGET,
  SIDAK_SCORE_TEXT,
  formatSidakScore,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";
import { isSidakRunningPeriod } from "../../utils/sidakRunningPeriod";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

interface MonthSummary {
  month: number;
  year: number;
  finalScore: number;
  findingsCount: number;
}

interface Props {
  summaries: MonthSummary[];
  selectedMonth: number | null;
  onMonthSelect: (month: number) => void;
}

/**
 * Grafik batang skor Jan–Des dengan garis target QA. Bulan berdata adalah
 * tombol pemilih bulan; bulan tanpa audit tampil sebagai slot kosong. Batang
 * netral, bulan terpilih berwarna teks; warna status hanya di angka skor.
 * Periode berjalan belum dinilai: angkanya netral dan bulannya bertitik amber.
 */
export default function MonthRail({
  summaries,
  selectedMonth,
  onMonthSelect,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasMonths = summaries.length > 0;
  const [isScrollable, setIsScrollable] = useState(false);

  useLayoutEffect(() => {
    const rail = scrollRef.current;
    if (!hasMonths || !rail || !rail.firstElementChild) return;

    const measure = () => setIsScrollable(rail.scrollWidth > rail.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    observer.observe(rail.firstElementChild);
    return () => observer.disconnect();
  }, [hasMonths]);

  if (!hasMonths) return null;

  const byMonth = new Map(summaries.map((summary) => [summary.month, summary]));
  const year = summaries[0]!.year;

  // Sumbu bawah dibulatkan ke kelipatan 10 di bawah skor terendah supaya
  // selisih antarbulan terlihat, tapi tidak pernah di atas 60.
  const lowest = Math.min(...summaries.map((summary) => summary.finalScore));
  const floor = Math.max(0, Math.min(60, Math.floor((lowest - 5) / 10) * 10));
  const toPct = (score: number) =>
    Math.max(
      2,
      Math.min(100, ((Math.min(100, score) - floor) / (100 - floor)) * 100),
    );
  const targetPct = toPct(SIDAK_QA_TARGET);

  return (
    <div className="flex min-w-0 flex-col gap-2">

      <div
        ref={scrollRef}
        role="region"
        aria-label="Gulir grafik skor per bulan"
        tabIndex={isScrollable ? 0 : undefined}
        data-scroll-x="agent-months"
        className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring any-pointer-coarse:overflow-x-auto any-pointer-coarse:overscroll-x-contain"
      >
        <div className="relative grid grid-cols-12 gap-1 sm:gap-2 any-pointer-coarse:w-max any-pointer-coarse:min-w-full any-pointer-coarse:grid-cols-[repeat(12,minmax(44px,1fr))]">
          <div
            aria-hidden="true"
            data-testid="qa-target-line"
            className="pointer-events-none absolute inset-x-0 flex h-0 items-start justify-end border-t border-dashed border-foreground/40"
            style={{
              bottom: `calc(1.75rem + (100% - 3.25rem) * ${targetPct / 100})`,
            }}
          >
            <span className="sticky right-0 -mt-2.5 bg-background pl-1.5 text-caption text-fg2">
              Target {SIDAK_QA_TARGET}%
            </span>
          </div>

          {MONTHS_SHORT.map((label, index) => {
            const month = index + 1;
            const summary = byMonth.get(month);

            if (!summary) {
              return (
                <div
                  key={month}
                  className="flex h-48 flex-col items-center gap-1 sm:h-56"
                >
                  <span className="h-5" />
                  <span className="flex w-full flex-1 items-end justify-center">
                    <span className="h-px w-full bg-border" />
                  </span>
                  <span className="flex h-6 items-center text-caption text-muted-foreground">
                    {label}
                  </span>
                </div>
              );
            }

            const isActive = selectedMonth === month;
            const isBelowQaTarget = summary.finalScore < SIDAK_QA_TARGET;
            const isRunning = isSidakRunningPeriod(summary);
            const tone = sidakScoreTone(summary.finalScore);
            const note = isRunning
              ? ", periode berjalan, belum final"
              : isBelowQaTarget
                ? `, QA di bawah target ${SIDAK_QA_TARGET} persen`
                : "";

            return (
              <button
                key={month}
                type="button"
                onClick={() => onMonthSelect(month)}
                aria-pressed={isActive}
                aria-label={`Pilih bulan ${label} ${year}, skor ${formatSidakScore(summary.finalScore)} persen, ${summary.findingsCount} temuan${note}`}
                className="group flex h-48 flex-col items-center gap-1 rounded-lg px-0.5 transition-transform duration-150 ease-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-56"
              >
                <span
                  className={cn(
                    "flex h-5 items-end text-caption font-semibold tabular-nums",
                    isRunning ? "text-foreground" : SIDAK_SCORE_TEXT[tone],
                    // Di layar sempit tanpa gulir, hanya angka bulan terpilih.
                    !isActive && "any-pointer-fine:max-[26rem]:invisible",
                  )}
                >
                  {formatSidakScore(summary.finalScore)}
                </span>
                <span className="flex w-full flex-1 items-end justify-center">
                  <span
                    data-bar
                    className={cn(
                      "block w-full max-w-9 rounded-t-md transition-colors duration-150 ease-out motion-reduce:transition-none forced-colors:bg-[CanvasText]",
                      isActive
                        ? "bg-foreground forced-colors:bg-[Highlight]"
                        : "bg-foreground/15 group-hover:bg-foreground/30",
                    )}
                    style={{ height: `${toPct(summary.finalScore)}%` }}
                  />
                </span>
                <span
                  className={cn(
                    "flex h-6 items-center gap-1 text-caption",
                    isActive
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {isRunning && (
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-warning forced-colors:bg-[CanvasText]"
                    />
                  )}
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-caption tabular-nums text-muted-foreground" aria-hidden="true">
        Skala grafik {floor}–100%
      </p>
    </div>
  );
}
