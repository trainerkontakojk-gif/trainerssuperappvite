import { useEffect, useMemo, useState } from "react";
import type { DashboardData, SidakForecastSeriesSet } from "@trainers/types";

type Dataset = DashboardData["paramTrend"]["datasets"][number];

export const FORECAST_TOTAL_SERIES = "total";

/**
 * State seri grafik Forecast: satu seri terpilih ("total" atau label
 * parameter). Direset ke total saat filter dashboard (`resetKey`) berubah.
 * Prediksi selalu ikut tampil bila proyeksi ada.
 */
export function useForecastSeries({
  datasets,
  series,
  resetKey,
}: {
  datasets: Dataset[] | undefined;
  series: SidakForecastSeriesSet | null;
  resetKey: string;
}) {
  const [selected, setSelected] = useState<string>(FORECAST_TOTAL_SERIES);

  useEffect(() => {
    setSelected(FORECAST_TOTAL_SERIES);
  }, [resetKey]);

  const parameterLabels = useMemo(
    () =>
      (datasets ?? [])
        .filter((dataset) => !dataset.isTotal)
        .map((dataset) => dataset.label),
    [datasets],
  );
  // Label yang sudah tidak ada di data baru jatuh kembali ke total.
  const selectedSeries = parameterLabels.includes(selected)
    ? selected
    : FORECAST_TOTAL_SERIES;

  const chartDatasets = useMemo(
    () =>
      (datasets ?? []).filter((dataset) =>
        selectedSeries === FORECAST_TOTAL_SERIES
          ? dataset.isTotal
          : dataset.label === selectedSeries,
      ),
    [datasets, selectedSeries],
  );

  const forecastResults = useMemo(() => {
    if (!series) return [];
    const shown =
      selectedSeries === FORECAST_TOTAL_SERIES
        ? series.total
        : (series.parameters[selectedSeries] ?? null);
    return shown ? [shown] : [];
  }, [series, selectedSeries]);

  return {
    selectedSeries,
    selectSeries: setSelected,
    parameterLabels,
    chartDatasets,
    forecastResults,
  };
}
