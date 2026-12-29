import type { ReactNode } from "react";
import type { SidakAgentQuickviewResponse } from "@trainers/types";
import { FORECAST_TONE } from "./AgentPerformanceQuickview";
import { SidakStatusText, type SidakStatusTone } from "./SidakStatusText";
import {
  SIDAK_SCORE_TEXT,
  formatSidakScore,
  sidakScoreLabel,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";

interface Props {
  /** Bulan terakhir yang punya audit pada cakupan ini. */
  latest: { monthName: string; score: number; running: boolean } | null;
  quickview: SidakAgentQuickviewResponse | null;
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-l border-border px-3 py-2.5 first:border-l-0">
      <dt className="truncate text-caption text-muted-foreground">{label}</dt>
      <dd className="truncate font-display text-h3 font-extrabold leading-tight tabular-nums text-foreground">
        {value}
      </dd>
      <dd className="truncate text-caption font-semibold">{note}</dd>
    </div>
  );
}

/**
 * Status forecast yang ditulis besar. Dipendekkan supaya muat di sepertiga
 * lebar HP 320px.
 */
const FORECAST_SHORT: Record<
  NonNullable<SidakAgentQuickviewResponse["forecast"]>["status"],
  string
> = {
  improving: "Membaik",
  declining: "Memburuk",
  stable: "Stabil",
  insufficient_data: "—",
};

function forecastValueClass(tone: SidakStatusTone): string {
  return tone === "neutral" ? "text-foreground" : SIDAK_SCORE_TEXT[tone];
}

/**
 * Tiga angka ringkas di kepala profil agen pada layar HP: skor terbaru,
 * peringkat tim gabungan, dan forecast. "Posisi agen" pada tab Ringkasan hanya
 * menambah peringkat tim leader.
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
            <SidakStatusText
              tone={latest.running ? "warn" : sidakScoreTone(latest.score)}
            >
              {latest.running ? "Berjalan" : sidakScoreLabel(latest.score)}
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
        value={
          forecast && forecast.status !== "insufficient_data" ? (
            // Tanpa titik status: di kolom sepertiga lebar HP, kata saja sudah
            // membawa arti, warnanya hanya penguat.
            <span className={forecastValueClass(FORECAST_TONE[forecast.status])}>
              {FORECAST_SHORT[forecast.status]}
            </span>
          ) : (
            "—"
          )
        }
        note={
          <span className="text-muted-foreground">
            {forecast?.status === "insufficient_data"
              ? "Data belum cukup"
              : forecast
                ? "3 bln ke depan"
                : "Belum tersedia"}
          </span>
        }
      />
    </dl>
  );
}
