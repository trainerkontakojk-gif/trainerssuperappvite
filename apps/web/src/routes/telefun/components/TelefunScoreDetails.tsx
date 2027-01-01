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
import { ScoreRow } from "@/components/simulation/ReviewRows";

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
          <ScoreRow
            key={aspect.key}
            id={`telefun-score-${aspect.key}`}
            label={aspect.label}
            hint={aspect.raw}
            weak={weak}
            percent={aspect.score === null ? null : aspect.score * 10}
            score={
              aspect.score === null ? "–" : formatTelefunScore(aspect.score)
            }
          >
            {weak && aspect.raw && (
              <p className="text-caption text-muted-foreground">{aspect.raw}</p>
            )}
            {aspect.score !== null && aspect.verdict && (
              <p className="font-medium text-foreground">{aspect.verdict}</p>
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
          </ScoreRow>
        );
      })}
    </ol>
  );
}
