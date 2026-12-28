import { Link } from "@tanstack/react-router";
import type {
  SidakForecastLookupStatus,
  SidakForecastSummary,
} from "@trainers/types";
import { ForecastActionButton } from "./ForecastActionButton";

interface Props {
  summary: SidakForecastSummary | null;
  status: SidakForecastLookupStatus;
  loading: boolean;
  /** Minimal dua periode selesai untuk filter ini. */
  hasEnoughPeriods: boolean;
  onUpdate: () => void;
}

const COUNT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

const DIRECTION: Record<
  SidakForecastSummary["direction"],
  { word: string; tone: string }
> = {
  up: { word: "naik", tone: "text-destructive-text" },
  down: { word: "turun", tone: "text-success" },
  stable: { word: "stabil", tone: "text-foreground" },
};

function ForecastText({
  summary,
  loading,
  hasEnoughPeriods,
}: Pick<Props, "summary" | "loading" | "hasEnoughPeriods">) {
  if (summary) {
    const { word, tone } = DIRECTION[summary.direction];
    return (
      <>
        Perkiraan{" "}
        <span className={`font-semibold ${tone}`}>
          {summary.direction === "stable"
            ? word
            : `${word} ${COUNT.format(Math.abs(summary.projectedChange))} temuan`}
        </span>{" "}
        dibanding rata-rata sebelumnya
      </>
    );
  }
  if (loading) return <>Memuat proyeksi…</>;
  return hasEnoughPeriods ? (
    <>Belum ada proyeksi untuk filter ini.</>
  ) : (
    <>Proyeksi butuh minimal dua periode.</>
  );
}

/** Perkiraan temuan dalam satu baris di kepala panel Tren temuan. */
export default function SidakForecastLine({
  summary,
  status,
  loading,
  hasEnoughPeriods,
  onUpdate,
}: Props) {
  return (
    <div
      role="group"
      aria-label="Perkiraan temuan"
      aria-busy={loading}
      className="-my-2 flex flex-wrap items-center gap-x-1 max-sm:[&>button]:-ml-2"
    >
      <p role="status" className="mr-2 text-label text-fg2">
        <ForecastText
          summary={summary}
          loading={loading}
          hasEnoughPeriods={hasEnoughPeriods}
        />
      </p>
      <ForecastActionButton
        status={status}
        loading={loading}
        disabled={!hasEnoughPeriods}
        onClick={onUpdate}
        quiet
      />
      <Link
        to="/sidak/forecast"
        className="inline-flex min-h-[44px] items-center rounded-md px-2 text-label font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Analisis lengkap
      </Link>
    </div>
  );
}
