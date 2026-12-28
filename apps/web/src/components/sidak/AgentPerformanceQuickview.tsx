import { useRef, type ReactNode } from "react";
import type {
  SidakAgentForecastQuickview,
  SidakAgentQuickviewResponse,
  SidakAgentRankQuickview,
} from "@trainers/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SidakStatusText, type SidakStatusTone } from "./SidakStatusText";

/**
 * Satu baris daftar "Posisi agen": label di kiri, nilai di kanan, dan
 * keterangan opsional selebar baris di bawahnya.
 */
function PositionRow({
  label,
  value,
  note,
  groupLabel,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  /** Nama grup untuk pembaca layar (dan E2E). */
  groupLabel: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={groupLabel}
      className={cn(
        "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-border py-2.5",
        className,
      )}
    >
      <span className="min-w-0 text-label text-fg2">{label}</span>
      <span className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
        {value}
      </span>
      {note ? (
        <span className="basis-full text-caption text-muted-foreground">
          {note}
        </span>
      ) : null}
    </div>
  );
}

export const FORECAST_TONE: Record<SidakAgentForecastQuickview["status"], SidakStatusTone> = {
  improving: "ok",
  declining: "bad",
  stable: "neutral",
  insufficient_data: "warn",
};

interface AgentPerformanceQuickviewProps {
  data: SidakAgentQuickviewResponse | null;
  loading: boolean;
  error: string | null;
  scopeLabel?: string;
  onRetry: () => void;
  /** Hanya peringkat tim leader; sisanya sudah ada di `AgentStatStrip`. */
  compact?: boolean;
}

interface RankMetricProps {
  /** Nama cohort untuk nama grup (dipertahankan untuk E2E dan pembaca layar). */
  label: string;
  /** Label baris yang terlihat, mis. "Peringkat tim gabungan". */
  rowLabel: string;
  metric: SidakAgentRankQuickview | null;
  sameAsCombined?: boolean;
}

function RankMetric({
  label,
  rowLabel,
  metric,
  sameAsCombined = false,
}: RankMetricProps) {
  const hasRank = metric?.rank !== null && metric?.rank !== undefined;
  const supportingText = !metric
    ? "Peringkat belum tersedia"
    : sameAsCombined
      ? "Cakupan sama dengan Tim Gabungan"
      : hasRank
        ? null
        : metric.total > 0
          ? "Belum masuk peringkat pada cakupan ini"
          : "Belum ada agen pembanding";

  return (
    <PositionRow
      groupLabel={`${label}: ${hasRank ? `peringkat ${metric.rank}` : "belum tersedia"}`}
      label={rowLabel}
      value={hasRank ? `${metric.rank} dari ${metric.total}` : "—"}
      note={supportingText}
    />
  );
}

function ForecastMetric({
  forecast,
}: {
  forecast: SidakAgentForecastQuickview | null;
}) {
  if (!forecast) {
    return (
      <PositionRow
        groupLabel="Forecast: belum tersedia"
        label="Forecast 3 bulan"
        value="—"
        note="Forecast belum tersedia"
      />
    );
  }

  return (
    <PositionRow
      groupLabel={`Forecast: ${forecast.label}`}
      label="Forecast 3 bulan"
      value={
        <SidakStatusText tone={FORECAST_TONE[forecast.status]}>
          {forecast.label}
        </SidakStatusText>
      }
      note={forecast.supportingText}
    />
  );
}

function QuickviewSkeleton({ rows }: { rows: number }) {
  return (
    <section
      aria-label="Memuat peringkat dan forecast"
      className="flex flex-col"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex items-center justify-between gap-3 border-t border-border py-3"
        >
          <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-14 motion-reduce:animate-none" />
        </div>
      ))}
    </section>
  );
}

/**
 * Peringkat dua cohort dan forecast 3 bulan, sebagai baris lanjutan daftar
 * "Posisi agen". Hanya bagian ini yang dimuat ulang oleh "Coba lagi".
 */
export default function AgentPerformanceQuickview({
  data,
  loading,
  error,
  scopeLabel,
  onRetry,
  compact = false,
}: AgentPerformanceQuickviewProps) {
  const sectionRef = useRef<HTMLElement>(null);
  if (!data && !loading && !error) return null;

  let content: ReactNode;
  if (data) {
    const sameScope =
      data.combinedTeam?.scopeId !== null &&
      data.combinedTeam?.scopeId !== undefined &&
      data.combinedTeam.scopeId === data.leaderTeam?.scopeId;
    content = (
      <>
        {compact ? null : (
          <RankMetric
            label="Tim Gabungan"
            rowLabel="Peringkat tim gabungan"
            metric={data.combinedTeam}
          />
        )}
        <RankMetric
          label="Tim Leader"
          rowLabel={`Peringkat ${data.leaderTeam?.scopeLabel ?? "tim leader"}`}
          metric={data.leaderTeam}
          sameAsCombined={sameScope}
        />
        {compact ? null : <ForecastMetric forecast={data.forecast} />}
      </>
    );
  } else if (loading) {
    content = <QuickviewSkeleton rows={compact ? 1 : 3} />;
  } else {
    content = (
      <div className="flex flex-col items-start gap-2 border-t border-border py-3">
        <p role="status" className="text-label text-foreground">
          Peringkat dan forecast belum dapat dimuat
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-9 any-pointer-coarse:min-h-[44px]"
          onClick={() => {
            sectionRef.current?.focus({ preventScroll: true });
            onRetry();
          }}
        >
          Coba lagi
        </Button>
      </div>
    );
  }

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={scopeLabel ? `Performa ${scopeLabel}` : "Performa agen"}
      className="flex min-w-0 flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {content}
    </section>
  );
}
