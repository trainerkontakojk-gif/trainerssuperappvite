import type { ReactNode } from "react";
import type { SidakAgentForecastEntry } from "@trainers/types";
import { cn } from "cn";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  agentInitials,
  formatCount,
  formatSignedCount,
  safeLabel,
} from "../../../utils/forecastFormat";
import { FORECAST_CONFIDENCE } from "../forecast-status";
import AgentFindingsSparkline from "./AgentFindingsSparkline";

/**
 * Kolom baris agen di desktop. Header dan baris memakai template yang sama
 * supaya angka antar agen sejajar; di bawah `lg` sel bertumpuk berlabel.
 */
const AGENT_ROW_GRID =
  "lg:grid lg:grid-cols-[minmax(13rem,1.8fr)_repeat(4,minmax(6.5rem,1fr))_7rem] lg:items-center lg:gap-x-4";

const TREND_COLUMN = "Tren temuan";
const SHIFT_LABEL = "vs rata-rata lama";
// Sama dengan `recentRateShift` di API: rata-rata tiga periode terakhir
// dikurangi rata-rata periode sebelumnya; uji Poisson-nya menentukan tab.
const SHIFT_EXPLANATION =
  "Rata-rata 3 bulan terakhir dibanding rata-rata bulan sebelumnya. Agen masuk tab Memburuk atau Membaik hanya bila selisih ini terlalu besar untuk kebetulan sampel.";

const COLUMNS = ["Agen", "Temuan", SHIFT_LABEL, "Skor", "Data", TREND_COLUMN];

/** Header kolom, hanya di desktop; di layar sempit tiap sel membawa labelnya. */
export function AgentRowHeader() {
  return (
    <div
      aria-hidden="true"
      data-testid="agent-row-header"
      className={cn(
        "hidden border-b border-border px-3 pb-2 text-xs font-medium text-muted-foreground",
        AGENT_ROW_GRID,
      )}
    >
      {COLUMNS.map((column) => (
        <span key={column} className={column === TREND_COLUMN ? "text-right" : undefined}>
          {column}
        </span>
      ))}
    </div>
  );
}

/** Panah "menjadi": terlihat sebagai →, terbaca sebagai kata. */
function Arrow() {
  return (
    <>
      <span aria-hidden="true" className="mx-1 font-normal text-muted-foreground">
        →
      </span>
      <span className="sr-only"> menjadi </span>
    </>
  );
}

/** Sel berlabel: label terlihat saat bertumpuk, hanya untuk pembaca layar di desktop. */
function Cell({
  label,
  children,
  testId,
}: {
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p
      data-testid={testId}
      className="order-2 flex flex-col gap-0.5 text-sm lg:order-none lg:block"
    >
      <span className="text-xs text-muted-foreground lg:sr-only">{label}</span>
      <span className="font-semibold tabular-nums text-foreground">{children}</span>
    </p>
  );
}

export default function AgentRow({
  entry,
  showContext,
}: {
  entry: SidakAgentForecastEntry;
  showContext: boolean;
}) {
  const groupLabel = safeLabel(entry.batchName || entry.tim);
  const roleLabel =
    entry.jabatan && entry.jabatan.toLocaleLowerCase("id-ID") !== "agent"
      ? safeLabel(entry.jabatan)
      : null;
  const contextLabel = [groupLabel, roleLabel].filter(Boolean).join(" · ");
  const confidence = FORECAST_CONFIDENCE[entry.confidence];

  return (
    <article
      className={cn(
        // Bertumpuk: nama + tren, lalu tiga angka, lalu baris data.
        "grid grid-cols-3 gap-x-4 gap-y-2.5 p-3",
        AGENT_ROW_GRID,
      )}
    >
      <div className="col-span-2 flex min-w-0 items-center gap-2.5 lg:col-span-1">
        <Avatar size="sm" className="rounded-lg bg-muted after:rounded-lg">
          {entry.foto_url ? (
            <AvatarImage
              src={entry.foto_url}
              alt={entry.nama}
              className="rounded-lg"
            />
          ) : null}
          <AvatarFallback className="rounded-lg font-heading text-[12px] font-semibold text-foreground group-data-[size=sm]/avatar:text-[12px]">
            {agentInitials(entry.nama)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h3 className="truncate font-heading text-sm font-semibold tracking-tight text-foreground">
            {entry.nama}
          </h3>
          {showContext && contextLabel ? (
            <p className="break-words text-[12px] leading-4 text-muted-foreground">
              {contextLabel}
            </p>
          ) : null}
        </div>
      </div>

      <Cell label="Temuan" testId="agent-findings">
        {formatCount(entry.latestFindingsCount)}
        <Arrow />
        {formatCount(entry.projectedFindings)}
      </Cell>
      <Cell label={SHIFT_LABEL} testId="agent-findings-shift">
        <span title={SHIFT_EXPLANATION}>
          {formatSignedCount(entry.findingsTrend)}
          <span className="font-normal text-muted-foreground"> temuan</span>
        </span>
      </Cell>
      <Cell label="Skor">
        {formatCount(entry.latestScore)}
        <Arrow />
        {formatCount(entry.projectedScore)}
      </Cell>
      <p className="order-3 col-span-3 flex flex-wrap items-baseline gap-x-1.5 text-xs lg:order-none lg:col-span-1 lg:block lg:text-sm">
        <span className="text-muted-foreground lg:sr-only">Data</span>
        <span className={cn("font-semibold", confidence.textClass)}>
          {confidence.label}
        </span>
        <span className="text-xs text-muted-foreground lg:block">
          {entry.sourcePointCount} bulan · s.d. {entry.latestPeriodLabel}
        </span>
      </p>
      <div className="order-1 flex items-center justify-end lg:order-none">
        <AgentFindingsSparkline
          values={entry.historical.map((point) => point.findingsCount)}
          projected={entry.projectedFindings}
        />
      </div>
    </article>
  );
}
