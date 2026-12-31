import type { PdktEvaluationResult } from "@trainers/types";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { pdktReviewDimensionRows } from "../utils/reviewSummary";

export function PdktScoreBreakdown({
  result,
  canRerun,
}: {
  result: PdktEvaluationResult;
  /** Pembaca ini punya tombol "Telaah ulang" untuk telaah ini. */
  canRerun: boolean;
}) {
  const rows = pdktReviewDimensionRows(result);
  if (rows.length === 0) return null;

  return (
    <section
      aria-label="Rincian skor"
      className="flex flex-col gap-2 border-t border-border pt-4"
    >
      <h3 className="font-display text-h3 font-bold text-foreground">
        Rincian skor
      </h3>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.dimension}>
            <details open={row.low} className="group/aspect">
              <summary className="grid min-h-[44px] cursor-pointer grid-cols-[auto_minmax(0,1fr)_minmax(32px,1fr)_auto] items-center gap-2 py-2">
                <ChevronRight aria-hidden="true" className="size-4 group-open/aspect:rotate-90" />
                <span className="text-label font-medium text-foreground">
                  {row.label}
                  {row.low && (
                    <span className="block text-caption text-fg2">
                      Perlu perbaikan
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 overflow-hidden rounded-full bg-muted"
                >
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      row.low ? "bg-chart-orange" : "bg-foreground/70",
                    )}
                    style={{
                      width: `${Math.max(0, Math.min(100, row.value))}%`,
                    }}
                  />
                </span>
                <strong className="text-label tabular-nums">{row.value}</strong>
              </summary>
              <div className="flex flex-col gap-2 pb-3">
                <p className="text-label text-fg2">{row.description}</p>
                {row.explanation ? (
                  <div className="flex flex-col gap-1 text-label leading-6">
                    <p>
                      <span className="font-semibold">Alasan penilaian: </span>
                      {row.explanation.reason}
                    </p>
                    <blockquote className="border-l-2 border-border pl-3 text-fg2">
                      Di balasan Anda: “{row.explanation.quote}”
                    </blockquote>
                  </div>
                ) : (
                  <p className="text-label leading-6 text-muted-foreground">
                    Alasan penilaian dengan kutipan belum tersedia untuk aspek
                    ini.
                    {canRerun && " Telaah ulang dapat melengkapinya."}
                  </p>
                )}
                {row.tip && (
                  <p className="text-caption leading-5 text-muted-foreground">
                    <span className="font-semibold">Saran latihan: </span>
                    {row.tip}
                  </p>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
