import type { ReactNode } from "react";
import type { SidakAgentQuickviewResponse } from "@trainers/types";
import { FORECAST_TONE } from "./AgentPerformanceQuickview";
import { SidakStatusText } from "./SidakStatusText";
import {
  formatSidakScore,
  sidakScoreLabel,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";

interface Props {
  /** Bulan terakhir yang punya audit pada cakupan ini. */
  latest: { monthName: string; score: number } | null;
  quickview: SidakAgentQuickviewResponse | null;
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-l border-border px-3 py-2.5 first:border-l-0">
      <dt className="truncate text-caption text-muted-foreground">{label}</dt>
      <dd className="font-display text-h3 font-extrabold leading-tight tabular-nums text-foreground">
        {value}
      </dd>
      <dd className="truncate text-caption font-semibold">{note}</dd>
    </div>
  );
}

/**
 * Tiga angka ringkas di kepala profil agen pada layar HP: skor terbaru,
 * peringkat tim gabungan, dan forecast. Rinciannya tetap ada di bagian
 * "Posisi agen" pada tab Ringkasan.
 */
export default function AgentStatStrip({ latest, quickview }: Props) {
  const rank = quickview?.combinedTeam;
  const hasRank = rank?.rank !== null && rank?.rank !== undefined;
  const forecast = quickview?.forecast ?? null;
  return (
    <dl
      aria-label="Ringkasan posisi agen"
      data-testid="agent-stat-strip"
      className="grid grid-cols-3 rounded-xl border border-border bg-card"
    >
      <Stat
        label={latest ? `Skor ${latest.monthName.slice(0, 3)}` : "Skor"}
        value={latest ? `${formatSidakScore(latest.score)}%` : "—"}
        note={
          latest ? (
            <SidakStatusText tone={sidakScoreTone(latest.score)}>
              {sidakScoreLabel(latest.score)}
            </SidakStatusText>
          ) : (
            <span className="text-muted-foreground">Belum ada audit</span>
          )
        }
      />
      <Stat
        label="Peringkat"
        value={hasRank ? `${rank.rank}/${rank.total}` : "—"}
        note={<span className="text-muted-foreground">Tim gabungan</span>}
      />
      <Stat
        label="Forecast"
        value="3 bln"
        note={
          forecast ? (
            <SidakStatusText tone={FORECAST_TONE[forecast.status]}>
              {forecast.label}
            </SidakStatusText>
          ) : (
            <span className="text-muted-foreground">Belum tersedia</span>
          )
        }
      />
    </dl>
  );
}
