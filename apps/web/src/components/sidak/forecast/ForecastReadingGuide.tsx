import { ChevronDown } from "lucide-react";
import type {
  SidakBatchForecastSnapshot,
  SidakForecastSeries,
} from "@trainers/types";
import { forecastMethodLabel, safeLabel } from "../../../utils/forecastFormat";
import ForecastInsightPanel from "../ForecastInsightPanel";

/** "Cara membaca perkiraan": metode, jumlah bulan data, dan insight AI, tertutup bawaan. */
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
    <details className="group border-t border-border">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
        />
        Cara membaca perkiraan
      </summary>
      <div className="flex flex-col gap-3 pb-2 pt-1">
        <p className="text-xs leading-5 text-muted-foreground">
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
    </details>
  );
}
