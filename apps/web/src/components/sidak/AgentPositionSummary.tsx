import { useId, type ComponentProps } from "react";
import type { EfekTrainingEntry } from "@trainers/types";
import AgentEfekTraining from "./AgentEfekTraining";
import AgentPerformanceQuickview, { PositionRow } from "./AgentPerformanceQuickview";
import { ScoreSourceInfoTip } from "./ScoreSourceInfoTip";
import { SidakStatusText } from "./SidakStatusText";
import {
  SIDAK_QA_TARGET,
  formatSidakScore,
  sidakScoreLabel,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";

interface Props {
  /** Bulan terakhir yang punya audit pada cakupan ini. */
  latest: { monthName: string; year: number; score: number } | null;
  quickview: ComponentProps<typeof AgentPerformanceQuickview>;
  efekTraining?: EfekTrainingEntry[];
}

/**
 * "Posisi agen" (skor terbaru, dua peringkat, forecast) dan "Ikut pelatihan".
 * Di desktop tampil di sidebar profil; di bawah `lg` di awal tab Ringkasan,
 * supaya tab tetap dekat dengan bagian atas halaman.
 */
export default function AgentPositionSummary({
  latest,
  quickview,
  efekTraining,
}: Props) {
  const headingId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section
        aria-labelledby={headingId}
        className="flex min-w-0 flex-col border-t border-border"
      >
        <h2
          id={headingId}
          className="pt-3.5 pb-1 font-display text-h3 font-bold tracking-tight text-foreground"
        >
          Posisi agen
        </h2>
        <div className="flex min-w-0 flex-col [&>[role=group]:first-child]:border-t-0">
          {latest ? (
            <PositionRow
              groupLabel="Skor terbaru"
              label={
                <span className="inline-flex items-center gap-1">
                  Skor {latest.monthName} {latest.year}
                  <ScoreSourceInfoTip className="-my-1" />
                </span>
              }
              value={`${formatSidakScore(latest.score)}%`}
              note={
                <>
                  <SidakStatusText tone={sidakScoreTone(latest.score)}>
                    {sidakScoreLabel(latest.score)}
                  </SidakStatusText>
                  {` · target ${SIDAK_QA_TARGET}%`}
                </>
              }
            />
          ) : null}
          <AgentPerformanceQuickview {...quickview} />
        </div>
      </section>
      <AgentEfekTraining entries={efekTraining} />
    </div>
  );
}
