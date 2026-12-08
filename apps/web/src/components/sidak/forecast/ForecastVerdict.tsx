import type { SidakForecastLookupResult } from "@trainers/types";
import {
  buildForecastVerdict,
  formatCount,
} from "../../../utils/forecastFormat";

function dataStatusSentence(status?: SidakForecastLookupResult["status"]) {
  if (status === "fresh") return "Data terbaru siap dipakai.";
  if (status === "stale") return "Data berubah. Perbarui proyeksi.";
  if (status === "missing") return "Belum ada data proyeksi.";
  return "Menunggu data proyeksi.";
}

function KeyFigure({
  term,
  value,
  testId,
  valueClassName,
}: {
  term: string;
  value: number;
  testId: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd
        data-testid={testId}
        className={`text-lg font-semibold tabular-nums ${valueClassName ?? "text-foreground"}`}
      >
        {formatCount(value)}
      </dd>
    </div>
  );
}

/**
 * Kesimpulan proyeksi layanan: satu kalimat, satu baris status data, dan strip
 * angka kunci. Periode berjalan hanya tampil bila ada periode QA yang berjalan.
 */
export default function ForecastVerdict({
  lookup,
  serviceLabel,
  runningPeriod,
}: {
  lookup: SidakForecastLookupResult | null;
  serviceLabel: string;
  runningPeriod: { label: string; value: number } | null;
}) {
  const series = lookup?.snapshot?.series.total ?? null;
  const verdict = buildForecastVerdict(serviceLabel, series);
  const lastCompleted = series?.historical.at(-1);
  const lastForecast = series?.forecast.at(-1);

  return (
    <div className="mt-2 flex flex-col gap-2">
      {verdict ? (
        <p
          data-testid="forecast-verdict"
          className="text-base font-semibold text-foreground"
        >
          {verdict}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {dataStatusSentence(lookup?.status)}
      </p>
      {lastCompleted && lastForecast ? (
        <dl
          data-testid="forecast-key-figures"
          className="grid grid-cols-2 gap-x-6 gap-y-3 pt-1 sm:flex sm:flex-wrap"
        >
          <KeyFigure
            term={`Bulan selesai terakhir (${lastCompleted.label})`}
            value={lastCompleted.value}
            testId="forecast-last-value"
          />
          {runningPeriod ? (
            <KeyFigure
              term={runningPeriod.label}
              value={runningPeriod.value}
              testId="forecast-running-value"
              valueClassName="text-warning"
            />
          ) : null}
          <KeyFigure
            term="Perkiraan per bulan"
            value={lastForecast.value}
            testId="forecast-month-value"
          />
        </dl>
      ) : null}
    </div>
  );
}
