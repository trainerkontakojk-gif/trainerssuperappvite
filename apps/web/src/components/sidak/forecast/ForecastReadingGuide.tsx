import type {
  SidakBatchForecastSnapshot,
  SidakForecastSeries,
  SidakForecastSummary,
} from "@trainers/types";
import { InfoTip } from "../InfoTip";
import ForecastInsightPanel from "../ForecastInsightPanel";
import ForecastMethodNote from "./ForecastMethodNote";

const CONFIDENCE: Record<SidakForecastSummary["confidence"], string> = {
  high: "tinggi",
  medium: "sedang",
  low: "rendah",
};

/** Satu baris kepercayaan (metode di balik ⓘ), lalu penjelasan proyeksi AI. */
export default function ForecastReadingGuide({
  total,
  snapshot,
}: {
  total: SidakForecastSeries;
  snapshot: SidakBatchForecastSnapshot | null;
}) {
  const { confidence, method, sourcePointCount } = total.summary;
  return (
    <div className="flex flex-col gap-6">
      <p className="flex items-center gap-x-1 text-label text-fg2">
        Kepercayaan proyeksi {CONFIDENCE[confidence]}, dihitung dari{" "}
        {sourcePointCount ?? 0} bulan data.
        <InfoTip label="Tentang metode proyeksi">
          <ForecastMethodNote method={method} />
        </InfoTip>
      </p>
      <ForecastInsightPanel forecastResult={snapshot} />
    </div>
  );
}
