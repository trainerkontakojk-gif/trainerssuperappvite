import type { SidakForecastSummary } from "@trainers/types";
import { forecastMethodLabel } from "../../../utils/forecastFormat";

const METHOD_EXPLANATION: Record<SidakForecastSummary["method"], string> = {
  "exponential-smoothing":
    "rata-rata tertimbang yang memberi bobot lebih besar ke bulan terbaru (α 0,4), sehingga satu lonjakan tidak langsung membalik arah.",
};

/**
 * Catatan metode di bawah grafik Tren layanan: metode sekarang, apa
 * artinya, dan metode sebelumnya beserta alasan penggantiannya.
 * Rujukan: `docs/forecasting-sidak.md`.
 */
export default function ForecastMethodNote({
  method,
}: {
  method: SidakForecastSummary["method"];
}) {
  return (
    <p
      data-testid="forecast-method-note"
      className="max-w-3xl text-xs leading-5 text-muted-foreground text-pretty"
    >
      <span className="font-semibold text-foreground">
        Metode: {forecastMethodLabel(method).toLocaleLowerCase("id-ID")}
      </span>{" "}
      — {METHOD_EXPLANATION[method]} Sebelum 8 Desember 2026: regresi linear
      (garis lurus), diganti karena pada uji data Jan–Nov 2026 tebakannya lebih
      meleset daripada &ldquo;bulan depan sama dengan bulan terakhir&rdquo;.
    </p>
  );
}
