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
    <ol aria-label="Skor per aspek" className="divide-y divide-border">
      {details.map(({ aspect, metric, line, tip }) => {
        const weak =
          aspect.score !== null && aspect.score < TELEFUN_FIX_THRESHOLD;
        return (
          <li key={aspect.key}>
            <details
              id={`telefun-score-${aspect.key}`}
              className="group/aspect"
            >
              <summary className="grid min-h-[52px] cursor-pointer list-none grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.25rem_1rem] items-center gap-x-3 rounded-md py-1.5 text-label hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_2.25rem_1rem] [&::-webkit-details-marker]:hidden">
                <span className="font-medium text-foreground">
                  {aspect.label}
                  {(weak || aspect.raw) && (
                    <span className="block text-caption font-normal text-muted-foreground">
                      {weak ? "Perlu perbaikan" : aspect.raw}
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
                >
                  {aspect.score !== null && (
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        weak ? "bg-chart-orange" : "bg-fg2",
                      )}
                      style={{
                        width: `${Math.max(0, Math.min(100, aspect.score * 10))}%`,
                      }}
                    />
                  )}
                </span>
                <span className="text-right text-body font-bold text-foreground tabular-nums">
                  {aspect.score === null
                    ? "–"
                    : formatTelefunScore(aspect.score)}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-muted-foreground motion-safe:transition-transform group-open/aspect:rotate-90"
                />
              </summary>
              <div className="flex max-w-[65ch] flex-col gap-2 pt-1 pb-4 text-label leading-6">
                {weak && aspect.raw && (
                  <p className="text-caption text-muted-foreground">
                    {aspect.raw}
                  </p>
                )}
                {aspect.score !== null && aspect.verdict && (
                  <p className="font-medium text-foreground">
                    {aspect.verdict}
                  </p>
                )}
                <p className="text-fg2">
                  {aspect.feedback ||
                    "Penjelasan penilaian belum tersedia untuk aspek ini."}
                </p>
                {tip && (
                  <p className="text-foreground">
                    <span className="font-semibold">Latihan: </span>
                    {tip}
                  </p>
                )}
                {metric?.examplePhrase && (
                  <p className="text-fg2">Contoh: “{metric.examplePhrase}”</p>
                )}
                {line && (
                  <button
                    type="button"
                    onClick={() => onShowLine(line.startMs)}
                    className="min-h-[44px] self-start text-left font-mono text-caption font-medium text-module-telefun hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {clockOf(line.startMs)} · {aspect.label}
                  </button>
                )}
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
