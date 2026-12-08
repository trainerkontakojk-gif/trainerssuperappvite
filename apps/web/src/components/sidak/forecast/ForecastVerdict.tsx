import type { SidakForecastLookupResult } from "@trainers/types";
import {
  buildForecastVerdict,
  formatCount,
} from "../../../utils/forecastFormat";

/** Angka proyeksi selalu terkini; status hanya menyangkut penjelasan AI. */
function dataStatusSentence(status?: SidakForecastLookupResult["status"]) {
  if (status === "stale")
    return "Data berubah sejak penjelasan AI terakhir. Tekan Perbarui untuk memperbaruinya.";
  if (status === "missing")
    return "Penjelasan AI belum dibuat untuk filter ini. Tekan Perbarui.";
  if (status === undefined) return "Menunggu data proyeksi.";
  return null;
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
        className={`text-base font-semibold tabular-nums ${valueClassName ?? "text-foreground"}`}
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
  const series = lookup?.series?.total ?? null;
  const verdict = buildForecastVerdict(serviceLabel, series);
  const lastCompleted = series?.historical.at(-1);
  const lastForecast = series?.forecast.at(-1);
  const statusSentence = dataStatusSentence(lookup?.status);

  return (
    <div className="mt-2 flex flex-col gap-2">
      {verdict ? (
        <p
          data-testid="forecast-verdict"
          className="text-lg font-semibold leading-snug text-foreground text-pretty sm:text-xl"
        >
          {verdict}
        </p>
      ) : null}
      {statusSentence ? (
        <p className="text-sm text-muted-foreground">{statusSentence}</p>
      ) : null}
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
            term={`Perkiraan (${lastForecast.label})`}
            value={lastForecast.value}
            testId="forecast-month-value"
          />
        </dl>
      ) : null}
    </div>
  );
}
