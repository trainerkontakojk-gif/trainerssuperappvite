import type { PdktEvaluationResult } from "@trainers/types";
import { ScoreRow } from "@/components/simulation/ReviewRows";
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
    <ol aria-label="Skor per aspek" className="divide-y divide-border">
      {rows.map((row) => (
        <ScoreRow
          key={row.dimension}
          label={row.label}
          percent={row.value}
          score={String(row.value)}
          weak={row.low}
        >
          <p className="text-muted-foreground">Dinilai: {row.description}.</p>
          {row.explanation ? (
            <>
              <p>
                <span className="font-semibold">Alasan penilaian: </span>
                {row.explanation.reason}
              </p>
              <p className="text-fg2">
                Di balasan Anda: “{row.explanation.quote}”
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">
              Alasan penilaian dengan kutipan belum tersedia untuk aspek ini.
              {canRerun && " Telaah ulang dapat melengkapinya."}
            </p>
          )}
          {row.tip && (
            <p>
              <span className="font-semibold">Saran latihan: </span>
              {row.tip}
            </p>
          )}
        </ScoreRow>
      ))}
    </ol>
  );
}
