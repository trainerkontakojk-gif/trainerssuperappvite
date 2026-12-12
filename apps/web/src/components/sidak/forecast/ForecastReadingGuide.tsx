import type {
  SidakBatchForecastSnapshot,
  SidakForecastSeries,
} from "@trainers/types";
import { forecastMethodLabel, safeLabel } from "../../../utils/forecastFormat";
import ForecastInsightPanel from "../ForecastInsightPanel";

/** Metode, jumlah bulan data, dan penjelasan proyeksi AI, langsung tampil di bawah grafik. */
export default function ForecastReadingGuide({
  total,
  snapshot,
  horizonMonths,
}: {
  total: SidakForecastSeries;
  snapshot: SidakBatchForecastSnapshot | null;
  horizonMonths: number;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border pb-2 pt-3">
      <p className="text-caption leading-5 text-muted-foreground">
        {[
          forecastMethodLabel(total.summary.method),
          `${total.summary.sourcePointCount ?? 0} bulan data`,
          `proyeksi ${horizonMonths} bulan`,
          `periode terakhir ${safeLabel(total.historical.at(-1)?.label)}`,
        ].join(" · ")}
      </p>
      <ForecastInsightPanel
        forecastResult={snapshot}
        summary={total.summary}
        horizonMonths={horizonMonths}
      />
    </div>
  );
}
