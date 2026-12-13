import { useMemo, type ReactNode } from "react";
import type { HeatmapDay } from "./SidakHeatmapCalendar";
import { CountUp } from "../motion/CountUp";
import {
  buildHeatmapInsights,
  formatInsightDateShort,
} from "./heatmap-insights";

const INTEGER = new Intl.NumberFormat("id-ID");
const DECIMAL = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

/**
 * Strip angka heatmap: lima fakta volume dalam satu baris, tanpa kartu. Puncak
 * adalah tombol yang memilih tanggal itu di kalender.
 */
/** Jumlah hari kalender setahun; kalender selalu menggambar setahun penuh. */
function daysInYear(year: number) {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
}

export function SidakHeatmapStats({
  year,
  days,
  missingDateFindings,
  onSelectDay,
}: {
  year: number;
  days: HeatmapDay[];
  missingDateFindings: number;
  onSelectDay: (day: HeatmapDay) => void;
}) {
  const data = useMemo(() => buildHeatmapInsights(days), [days]);
  const peak = data.busiestDay;

  return (
    <div
      role="group"
      aria-label="Ringkasan angka heatmap"
      className="grid grid-cols-6 border-y border-border lg:grid-cols-5"
    >
      <Stat id="total" label="Total temuan">
        <CountUp value={data.total} />
      </Stat>
      <Stat id="days" label="Hari dengan temuan">
        <CountUp value={data.activeDays} />
        <Unit>/ {INTEGER.format(daysInYear(year))}</Unit>
      </Stat>
      <Stat id="peak" label="Puncak">
        {peak ? (
          <button
            type="button"
            onClick={() => onSelectDay(peak)}
            aria-label={`${formatInsightDateShort(peak.date)}, ${INTEGER.format(peak.count)} temuan: pilih di kalender`}
            className="group -mx-1 flex min-h-[44px] flex-wrap items-baseline gap-x-1.5 rounded-md px-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="font-sans underline decoration-border decoration-2 underline-offset-[6px] transition-colors group-hover:decoration-foreground motion-reduce:transition-none">
              {formatInsightDateShort(peak.date)}
            </span>
            <Unit>{INTEGER.format(peak.count)} temuan</Unit>
          </button>
        ) : (
          "—"
        )}
      </Stat>
      <Stat id="average" label="Rata-rata per hari aktif">
        {data.averagePerActiveDay === null
          ? "—"
          : DECIMAL.format(data.averagePerActiveDay)}
      </Stat>
      <Stat
        id="missing"
        label="Tanpa tanggal"
        note="semua tahun · di luar kalender"
        muted
      >
        {INTEGER.format(missingDateFindings)}
      </Stat>
    </div>
  );
}

function Stat({
  id,
  label,
  note,
  muted = false,
  children,
}: {
  id: string;
  label: string;
  note?: string;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-testid={`heatmap-stat-${id}`}
      className="flex min-w-0 flex-col gap-0.5 border-border py-3 pr-3 max-lg:col-span-2 max-lg:[&:nth-child(n+4)]:col-span-3 max-lg:[&:nth-child(n+4)]:border-t max-lg:[&:not(:first-child):not(:nth-child(4))]:border-l max-lg:[&:not(:first-child):not(:nth-child(4))]:pl-3 lg:gap-1 lg:py-4 lg:pr-4 lg:[&:not(:first-child)]:border-l lg:[&:not(:first-child)]:pl-5"
    >
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <div
        className={`heatmap-stat-value font-mono text-xl leading-tight font-semibold tracking-tight tabular-nums lg:text-h2 ${muted ? "text-fg2" : "text-foreground"}`}
      >
        {children}
      </div>
      {note ? <p className="text-caption text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function Unit({ children }: { children: ReactNode }) {
  return (
    <span className="ml-1 font-sans text-label font-medium tracking-normal text-fg2">
      {children}
    </span>
  );
}
