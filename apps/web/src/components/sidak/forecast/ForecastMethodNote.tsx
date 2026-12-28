import type { SidakForecastSummary } from "@trainers/types";

const METHOD_NAME: Record<SidakForecastSummary["method"], string> = {
  "exponential-smoothing":
    "SES (Simple Exponential Smoothing), pemulusan eksponensial sederhana",
};

/**
 * Isi ⓘ di bawah grafik Tren layanan: hanya nama metode sekarang dan
 * metode sebelumnya. Penjelasan dan alasan penggantian ada di
 * `docs/forecasting-sidak.md`.
 */
export default function ForecastMethodNote({
  method,
}: {
  method: SidakForecastSummary["method"];
}) {
  return (
    <p data-testid="forecast-method-note">
      Metode {METHOD_NAME[method]}. Sebelum 8 Desember 2026: regresi linear
      sederhana.
    </p>
  );
}
