import type {
  TelefunTranscriptEntry,
  VoiceQualityAssessment,
} from "@trainers/types";
import {
  TELEFUN_FIX_THRESHOLD,
  formatTelefunScore,
} from "../utils/reviewDisplay";
import { buildTelefunScoreDetails } from "../utils/reviewView";
import type { LineClock } from "./TelefunContentReview";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";

export function TelefunScoreDetails({
  assessment,
  transcript,
  onShowLine,
  clockOf,
}: {
  assessment: VoiceQualityAssessment;
  transcript: readonly TelefunTranscriptEntry[];
  onShowLine: (startMs: number) => void;
  clockOf: LineClock;
}) {
  const details = buildTelefunScoreDetails(assessment, transcript);
  return (
    <ol className="flex flex-col gap-3">
      {[...details]
        .sort(
          (a, b) => (a.aspect.score ?? Infinity) - (b.aspect.score ?? Infinity),
        )
        .map(({ aspect, metric, line, tip }) => {
          return (
            <li key={aspect.key}>
              <details
                id={`telefun-score-${aspect.key}`}
                open={
                  aspect.score !== null && aspect.score < TELEFUN_FIX_THRESHOLD
                }
                className="group/aspect border-b border-border"
              >
                <summary
                  aria-label={`Lihat penjelasan ${aspect.label}`}
                  className="grid min-h-[44px] cursor-pointer grid-cols-[auto_minmax(0,1fr)_1fr_auto] items-center gap-2 py-2 text-label font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <ChevronRight aria-hidden="true" className="size-4 group-open/aspect:rotate-90" />
                  <span>
                    {aspect.label}
                    {aspect.raw && (
                      <span className="block text-caption font-normal text-fg2">
                        {aspect.raw}
                      </span>
                    )}
                    {aspect.score !== null &&
                      aspect.score < TELEFUN_FIX_THRESHOLD && (
                        <span className="block text-caption font-normal text-fg2">
                          Perlu perbaikan
                        </span>
                      )}
                  </span>
                  <span
                    className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
                    aria-hidden="true"
                  >
                    {aspect.score !== null && (
                      <span
                        className={cn(
                          "block h-full",
                          aspect.score < TELEFUN_FIX_THRESHOLD
                            ? "bg-chart-orange"
                            : "bg-fg2",
                        )}
                        style={{
                          width: `${Math.max(0, Math.min(100, aspect.score * 10))}%`,
                        }}
                      />
                    )}
                  </span>
                  <span className="text-caption font-semibold text-foreground tabular-nums">
                    {aspect.score === null
                      ? "Belum ditelaah"
                      : `${formatTelefunScore(aspect.score)} / 10 · ${aspect.verdict}`}
                  </span>
                </summary>
                <div className="flex flex-col gap-2 pb-4">
                  {line && (
                    <button
                      type="button"
                      onClick={() => onShowLine(line.startMs)}
                      className="-my-2 min-h-[44px] self-start text-left font-mono text-caption font-medium text-module-telefun hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {clockOf(line.startMs)} · {aspect.label}
                    </button>
                  )}
                  <p className="text-label text-foreground">
                    {aspect.feedback ||
                      "Penjelasan penilaian belum tersedia untuk aspek ini."}
                  </p>
                  {tip && (
                    <p className="rounded-lg bg-muted px-3 py-2 text-label leading-6 text-foreground">
                      <span className="font-semibold">Latihan: </span>
                      {tip}
                    </p>
                  )}
                  {metric?.examplePhrase && (
                    <p className="text-label leading-6 text-fg2">
                      Contoh: “{metric.examplePhrase}”
                    </p>
                  )}
                </div>
              </details>
            </li>
          );
        })}
    </ol>
  );
}
