import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
  ReferenceArea,
  ReferenceLine,
} from "recharts";
import {
  getSidakForecastMonthOffset,
  type SidakForecastSeries,
} from "@trainers/types";
import { getRunningForecastDetails, getSidakForecastCutoffOffset } from "../../utils/forecastFormat";
import { Skeleton } from "@/components/ui/skeleton";
import {
  RunningBand,
  RunningCount,
  RunningDetailsCard,
  RunningDetailsSummary,
  RunningGap,
  RunningHitArea,
} from "./forecast/ForecastRunningAnnotations";

interface TrendDataset {
  label: string;
  data: number[];
  isTotal?: boolean;
}

interface Props {
  labels: string[];
  datasets: TrendDataset[];
  showParameters?: boolean;
  hiddenKeys?: Set<string>;
  hideTotal?: boolean;
  filterLabel?: string;
  isFiltered?: boolean;
  colorMap?: Record<string, string>;
  forecastResult?: SidakForecastSeries | null;
  forecastResults?: SidakForecastSeries[];
  forecastYear?: number;
  /** Use image semantics when the surrounding view provides the data in text. */
  accessibleSummary?: { label: string; descriptionId: string };
  /** Gambar pita kisaran juga untuk seri parameter (halaman Forecast, satu seri tampil). */
  parameterRange?: boolean;
  /** Halaman Forecast menampilkan anotasi periode berjalan untuk satu seri terpilih. */
  showForecastAnnotations?: boolean;
  /** Garis putus-putus datar sebagai pembanding (mis. rata-rata tim per bulan). */
  averageLine?: { value: number; label: string };
}

const VALUE_FORMAT = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

type ChartRow = Record<string, string | number | number[] | null>;

const RANGE_KEY = "forecast_range";
const RANGE_LABEL = "Kisaran perkiraan";

/** Monthly counts: straight segments, no curve that suggests values between months. */
const CURVE = "linear";

const formatRange = (range: readonly number[]) =>
  `${VALUE_FORMAT.format(range[0])}–${VALUE_FORMAT.format(range[1])}`;

interface SquareDotProps {
  cx?: number;
  cy?: number;
  index: number;
  value?: unknown;
  payload?: ChartRow;
}

interface PointLabelProps {
  x?: number | string;
  y?: number | string;
  value?: unknown;
  index?: number;
}

/**
 * Indeks titik aktual yang diberi angka: bulan terakhir, tertinggi dan
 * terendah. Angka di setiap titik membuat grafik sesak; nilai lain ada di tooltip.
 */
function keyPointIndexes(rows: ChartRow[], dataKey: string) {
  const points = rows.flatMap((row, index) =>
    typeof row[dataKey] === "number"
      ? [{ index, value: row[dataKey] as number }]
      : [],
  );
  if (points.length === 0) return new Set<number>();
  const pick = (better: (a: number, b: number) => boolean) =>
    points.reduce((best, point) => (better(point.value, best.value) ? point : best))
      .index;
  return new Set([
    points[points.length - 1].index,
    pick((a, b) => a > b),
    pick((a, b) => a < b),
  ]);
}

/**
 * Angka di atas titik. Aktual: hanya titik kunci (lihat keyPointIndexes).
 * Proyeksi: hanya bulan mendatang; bulan terakhir sudah berlabel aktualnya.
 * Proyeksi periode berjalan tidak diberi angka di halaman Forecast: angkanya
 * menumpuk dengan titik berjalan, jadi tampil di kotak Gap dan kartu detail.
 * Tepi warna kartu (halo) menjaga angka terbaca di atas pita kisaran.
 */
function pointLabel(
  kind: "actual" | "forecast",
  rows: ChartRow[],
  dataKey: string,
  detailedForecast = false,
) {
  const labelled = kind === "actual" ? keyPointIndexes(rows, dataKey) : null;
  const forecastIndexes = detailedForecast && kind === "forecast"
    ? rows.flatMap((row, index) => typeof row[dataKey] === "number" && row.isForecast === 1 ? [index] : [])
    : [];
  return function PointLabel({ x, y, value, index }: PointLabelProps) {
    if (typeof value !== "number" || x === undefined || y === undefined) {
      return null;
    }
    if (kind === "forecast" && rows[index ?? -1]?.isForecast !== 1) return null;
    if (labelled && !labelled.has(index ?? -1)) return null;
    const isRunning = rows[index ?? -1]?.isPartial === 1;
    if (kind === "forecast" && detailedForecast && isRunning) return null;
    const compactLabel = forecastIndexes.length > 3 && !isRunning &&
      index !== forecastIndexes[0] && index !== forecastIndexes.at(-1);
    return (
        <text
          data-chart-label={kind}
          className={compactLabel ? "hidden @min-[720px]/forecast-chart:block" : undefined}
          x={Number(x)}
          y={Number(y) - 10}
          textAnchor="middle"
          fontSize={12}
          fontWeight={kind === "actual" ? 600 : 500}
          fill={
            kind === "actual" ? "var(--foreground)" : "var(--muted-foreground)"
          }
          stroke="var(--card)"
          strokeWidth={4}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {VALUE_FORMAT.format(value)}
        </text>
    );
  };
}

/**
 * Penanda kotak seperti grafik Beranda: penuh di titik kunci aktual, kosong
 * untuk periode berjalan dan proyeksi (proyeksi lebih pudar).
 */
function squareDot(
  kind: "actual" | "partial" | "forecast",
  rows: ChartRow[] = [],
  dataKey = "",
) {
  const keys = kind === "actual" ? keyPointIndexes(rows, dataKey) : null;
  const stroke =
    kind === "actual"
      ? "var(--card)"
      : kind === "partial"
        ? "var(--foreground)"
        : "var(--fg2)";
  return function SquareDot({ cx, cy, index, value, payload }: SquareDotProps) {
    const key = `${kind}-${index}`;
    if (typeof cx !== "number" || typeof cy !== "number" || value == null || (keys && !keys.has(index)) ||
      // Titik sambung proyeksi sudah ditandai sebagai titik aktual.
      (kind === "forecast" && payload?.isForecast !== 1))
      return <g key={key} />;
    return (
      <rect
        key={key}
        className={`sidak-chart-${kind}-dot`}
        data-cx={cx}
        data-cy={cy}
        x={cx - 4}
        y={cy - 4}
        width={8}
        height={8}
        fill={keys ? "var(--foreground)" : "var(--card)"}
        stroke={stroke}
        strokeWidth={1.5}
      />
    );
  };
}

export default function ParamTrendChart({
  labels,
  datasets,
  showParameters,
  hiddenKeys,
  hideTotal,
  filterLabel,
  isFiltered,
  colorMap,
  forecastResult,
  forecastResults,
  forecastYear,
  accessibleSummary,
  parameterRange = false,
  showForecastAnnotations = false,
  averageLine,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [containerReady, setContainerReady] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [runningCardOpen, setRunningCardOpen] = useState(false);
  const [chartOverlay, setChartOverlay] = useState<HTMLDivElement | null>(null);
  const closeRunningCard = useCallback(() => setRunningCardOpen(false), []);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    const element = chartContainerRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setContainerReady(rect.width > 0 && rect.height > 0);
    };

    if (typeof ResizeObserver === "undefined") {
      setContainerReady(true);
      return;
    }

    const observer = new ResizeObserver(updateSize);
    updateSize();
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const normalizedForecastResults = useMemo(
    () =>
      forecastResults ??
      (forecastResult ? [forecastResult] : []),
    [forecastResult, forecastResults],
  );

  const cutoff = forecastYear === undefined ? null : getSidakForecastCutoffOffset(forecastYear);

  const chartData = useMemo(() => {
    const rows = new Map<string, ChartRow>();
    const bandAllowed = (series: SidakForecastSeries) =>
      series.scope.type === "total" || parameterRange;
    labels.forEach((name, index) => {
      const offset = forecastYear === undefined ? null : getSidakForecastMonthOffset(name, forecastYear);
      if (cutoff !== null && offset !== null && offset > cutoff) return;
      const partial = cutoff !== null && offset === cutoff;
      const row: ChartRow = { name, offset, isPartial: partial ? 1 : 0 };
      datasets.forEach((ds, di) => {
        row[`actual_dataset_${di}`] = partial ? null : (ds.data[index] ?? 0);
        row[`partial_dataset_${di}`] = partial ? (ds.data[index] ?? 0) : null;
      });
      rows.set(name, row);
    });

    for (const series of normalizedForecastResults) {
      let seriesHasRange = false;
      const index = datasets.findIndex((ds) =>
        series.scope.type === "total" ? ds.isTotal : ds.label === series.scope.parameterId,
      );
      if (index < 0) continue;

      const anchor = series.historical.at(-1);
      const anchorRow = anchor && rows.get(anchor.label);
      const forecastKey = `forecast_dataset_${index}`;
      if (anchorRow && typeof anchorRow[`actual_dataset_${index}`] === "number") {
        anchorRow[forecastKey] = anchorRow[`actual_dataset_${index}`];
      }

      for (const point of series.forecast) {
        const row = rows.get(point.label) ?? {
          name: point.label,
          offset: forecastYear === undefined ? null : getSidakForecastMonthOffset(point.label, forecastYear),
        };
        row.isForecast = 1;
        row[forecastKey] = point.value;
        // Band untuk total, atau parameter bila parameterRange; titik tanpa
        // expectedError tidak diberi nilai.
        if (bandAllowed(series) && point.expectedError != null) {
          row[RANGE_KEY] = [
            Math.max(0, point.value - point.expectedError),
            point.value + point.expectedError,
          ];
          seriesHasRange = true;
        }
        rows.set(point.label, row);
      }
      if (seriesHasRange && anchorRow) {
        const anchorValue = anchorRow[`actual_dataset_${index}`];
        if (typeof anchorValue === "number") {
          anchorRow[RANGE_KEY] = [anchorValue, anchorValue];
        }
      }
    }

    return [...rows.values()].sort((a, b) =>
      typeof a.offset === "number" && typeof b.offset === "number"
        ? a.offset - b.offset : 0,
    );
  }, [labels, datasets, normalizedForecastResults, cutoff, forecastYear, parameterRange]);

  const hasRange = chartData.some((row) => row.isForecast === 1 && Array.isArray(row[RANGE_KEY]));
  // Band total ikut tersembunyi bersama total; band parameter hanya bila parameterRange.
  const bandVisible =
    hasRange &&
    (!hideTotal || normalizedForecastResults.some((series) => series.scope.type !== "total"));
  const hasPartial = chartData.some((row) => row.isPartial === 1);

  const forecastedDatasetKeys = useMemo(
    () =>
      new Set(
        normalizedForecastResults.map((series) =>
          series.scope.type === "total"
            ? "__total__"
            : (series.scope.parameterId ?? ""),
        ),
      ),
    [normalizedForecastResults],
  );

  const projectionRange = useMemo(() => {
    const firstForecast = chartData.findIndex((row) => row.isForecast === 1);
    if (firstForecast < 1) return null;
    return {
      from: String(chartData[firstForecast - 1].name),
      to: String(chartData[chartData.length - 1].name),
    };
  }, [chartData]);

  const runningIndex = showForecastAnnotations && datasets.length === 1
    ? chartData.findIndex((row) => row.isPartial === 1) : -1;
  const runningRow = chartData[runningIndex];
  const runningValue = runningRow?.partial_dataset_0;
  const projectedValue = runningRow?.forecast_dataset_0;
  const running = typeof runningValue === "number" ? {
    month: String(runningRow.name),
    from: chartData[runningIndex - 1]?.name?.toString(),
    to: chartData[runningIndex + 1]?.name?.toString(),
    details: getRunningForecastDetails(runningValue, typeof projectedValue === "number" ? projectedValue : null),
    value: runningValue,
    projectedValue: typeof projectedValue === "number" ? projectedValue : null,
    range: Array.isArray(runningRow[RANGE_KEY]) ? formatRange(runningRow[RANGE_KEY]) : null,
  } : null;

  if (!mounted || !containerReady) {
    return (
      <div
        ref={chartContainerRef}
        className="h-full w-full rounded-xl bg-muted/10"
        aria-hidden="true"
      >
        <Skeleton className="size-full rounded-xl motion-reduce:animate-none" />
      </div>
    );
  }

  if (!chartData.length) return null;

  const defaultColors = [
    "var(--chart-green)",
    "var(--chart-amber)",
    "var(--chart-blue)",
    "var(--chart-red)",
    "var(--chart-violet)",
    "var(--chart-cyan)",
  ];
  const getColor = (ds: TrendDataset, i: number) => {
    if (colorMap && colorMap[ds.label]) return colorMap[ds.label];
    return defaultColors[i % defaultColors.length];
  };
  const animationEnabled = !prefersReducedMotion && !showForecastAnnotations;
  const totalColor = showForecastAnnotations ? "var(--foreground)" : "var(--primary)";
  const partialPoint = (label: string, index: number) => hasPartial && (
    <Area
      name={`${label} (berjalan)`}
      dataKey={`partial_dataset_${index}`}
      stroke="none"
      fill="none"
      activeDot={false}
      isAnimationActive={false}
      dot={showForecastAnnotations ? squareDot("partial") : { r: 4, fill: "var(--card)", stroke: "var(--warning)", strokeWidth: 1.5, className: "sidak-chart-partial-dot" }}
    >
      {running && (
        <LabelList content={({ x, y, value }) => typeof value === "number" && x != null && y != null ? (
          <RunningCount x={Number(x)} y={Number(y)} projectedValue={running.projectedValue} details={running.details} />
        ) : null} />
      )}
    </Area>
  );

  return (
    <div
      ref={chartContainerRef}
      className={showForecastAnnotations
        ? "@container/forecast-chart flex h-full w-full flex-col"
        : "flex h-full w-full flex-col animate-in fade-in duration-700 motion-reduce:animate-none"}
    >
      <div ref={setChartOverlay} className="relative min-h-0 flex-1">
      <ResponsiveContainer
        width="100%"
        height="100%"
        minWidth={0}
        minHeight={0}
        initialDimension={{ width: 1, height: 1 }}
      >
        <AreaChart
          data={chartData}
          margin={showForecastAnnotations
            ? { top: running ? 34 : 24, right: 24, left: 0, bottom: 4 }
            : { top: 24, right: 16, left: -20, bottom: 0 }}
          accessibilityLayer={!accessibleSummary}
          role={accessibleSummary ? "img" : undefined}
          aria-label={accessibleSummary?.label}
          aria-describedby={accessibleSummary?.descriptionId}
        >
          {running && (
            <ReferenceArea
              className="forecast-running-band"
              x1={running.from}
              x2={running.to}
              shape={(geometry) => <RunningBand {...geometry} />}
            />
          )}
          {running && typeof projectedValue === "number" && typeof runningValue === "number" &&
            (["line", "box"] as const).map((part) => (
              <ReferenceLine
                key={part}
                className={part === "line" ? "forecast-gap-line" : undefined}
                segment={[
                  { x: running.month, y: projectedValue },
                  { x: running.month, y: runningValue },
                ]}
                // Kotak di atas seri (area/garis 100–400), di bawah titik aktif dan label.
                zIndex={part === "line" ? 100 : 650}
                shape={(geometry) => <RunningGap {...geometry} details={running.details} part={part} />}
              />
            ))}
          {running && (
            <ReferenceArea
              x1={running.from}
              x2={running.to}
              zIndex={1500}
              shape={(geometry) => (
                <RunningHitArea {...geometry} month={running.month} open={runningCardOpen}
                  onToggle={() => setRunningCardOpen((open) => !open)} />
              )}
            />
          )}
          {projectionRange && !running ? (
            <ReferenceArea
              x1={projectionRange.from}
              x2={projectionRange.to}
              fill="var(--muted)"
              fillOpacity={0.5}
              stroke="none"
              ifOverflow="extendDomain"
            />
          ) : null}
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={showForecastAnnotations ? 0.12 : 0.05} />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            dy={10}
          />
          <YAxis
            width={showForecastAnnotations ? "auto" : undefined}
            padding={running ? { top: 24 } : undefined}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "8px",
              border: "1px solid var(--border)",
              backgroundColor: "var(--card)",
              boxShadow: "none",
              fontSize: "12px",
              fontWeight: "500",
              color: "var(--foreground)",
              maxWidth: "min(16rem, 62vw)",
              whiteSpace: "normal",
            }}
            formatter={(value: any, name: any, props: any) => {
              const isForecastSeries = String(props.dataKey).startsWith("forecast_");
              const isForecast = props.payload.isForecast === 1;
              if (props.dataKey === RANGE_KEY) {
                if (!isForecast || !Array.isArray(value)) return null;
                return [formatRange(value), RANGE_LABEL];
              }
              if (isForecastSeries && !isForecast) return null;
              return [
                <span key="val" className="flex items-center gap-1.5">
                  {value} {isForecastSeries && <span className="rounded bg-primary/20 px-1 py-0.5 text-caption font-bold text-primary">Proyeksi</span>}
                </span>,
                name
              ];
            }}
          />

          {averageLine ? (
            <ReferenceLine
              className="trend-average-line"
              y={averageLine.value}
              stroke="var(--fg2)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              ifOverflow="extendDomain"
            />
          ) : null}

          {showParameters &&
            datasets.map((ds, i) => {
              if (ds.isTotal) return null;
              if (isFiltered && ds.label !== filterLabel) return null;
              if (!isFiltered && hiddenKeys?.has(ds.label)) return null;
              const color = showForecastAnnotations ? totalColor : getColor(ds, i);
              const isForecastingThis = forecastedDatasetKeys.has(ds.label);

              return (
                <g key={`param-group-${i}`}>
                  {hasRange && isForecastingThis && (
                    <Area
                      key={`param-range-${i}`}
                      className="forecast-range-band"
                      name={RANGE_LABEL}
                      type={CURVE}
                      dataKey={RANGE_KEY}
                      stroke="none"
                      fill={totalColor}
                      fillOpacity={showForecastAnnotations ? 0.16 : 0.14}
                      isAnimationActive={false}
                      dot={false}
                      activeDot={false}
                    />
                  )}
                  <Area
                    key={`param-${i}`}
                    name={ds.label}
                    type={CURVE}
                    dataKey={`actual_dataset_${i}`}
                    stroke={color}
                    strokeWidth={isFiltered ? 2.5 : 1.5}
                    fill={color}
                    fillOpacity={showForecastAnnotations ? 0 : isFiltered ? 0.15 : 0.05}
                    isAnimationActive={animationEnabled}
                    animationDuration={1000}
                    dot={showForecastAnnotations ? squareDot("actual", chartData, `actual_dataset_${i}`) : isFiltered || isForecastingThis ? { r: 3.5, fill: "var(--card)", strokeWidth: 1.5, stroke: color } : false}
                    connectNulls
                  >
                    {showForecastAnnotations || isFiltered || isForecastingThis ? (
                      <LabelList
                        dataKey={`actual_dataset_${i}`}
                        content={pointLabel("actual", chartData, `actual_dataset_${i}`)}
                      />
                    ) : null}
                  </Area>
                  {partialPoint(ds.label, i)}
                  {isForecastingThis && (
                    <Area
                      key={`param-forecast-${i}`}
                      name={`Proyeksi ${ds.label}`}
                      type={CURVE}
                      dataKey={`forecast_dataset_${i}`}
                      stroke={color}
                      strokeWidth={2.5}
                      strokeDasharray="5 5"
                      fill="transparent"
                      isAnimationActive={animationEnabled}
                      animationDuration={1000}
                      dot={showForecastAnnotations ? squareDot("forecast") : { r: 3, fill: "var(--card)", strokeWidth: 1, stroke: color }}
                    >
                      <LabelList
                        dataKey={`forecast_dataset_${i}`}
                        content={pointLabel("forecast", chartData, `forecast_dataset_${i}`, showForecastAnnotations)}
                      />
                    </Area>
                  )}
                </g>
              );
            })}

          {datasets.map((ds, i) => {
            if (!ds.isTotal) return null;
            if (hideTotal) return null;
            if (isFiltered && ds.label !== filterLabel) return null;
            const isForecastingTotal = forecastedDatasetKeys.has("__total__");

            return (
              <g key={`total-group-${i}`}>
                {hasRange && isForecastingTotal && (
                  <Area
                    key={`total-range-${i}`}
                    className="forecast-range-band"
                    name={RANGE_LABEL}
                    type={CURVE}
                    dataKey={RANGE_KEY}
                    stroke="none"
                    fill={totalColor}
                    fillOpacity={showForecastAnnotations ? 0.16 : 0.14}
                    isAnimationActive={false}
                    dot={false}
                    activeDot={false}
                  />
                )}
                <Area
                  key={`total-${i}`}
                  name={ds.label}
                  type={CURVE}
                  dataKey={`actual_dataset_${i}`}
                  stroke={totalColor}
                  strokeWidth={2.5}
                  fill={totalColor}
                  fillOpacity={showForecastAnnotations ? 0 : 0.06}
                  isAnimationActive={animationEnabled}
                  animationDuration={1500}
                  dot={showForecastAnnotations ? squareDot("actual", chartData, `actual_dataset_${i}`) : { r: 3.5, fill: "var(--card)", strokeWidth: 1.5, stroke: totalColor }}
                  activeDot={{ r: 5, strokeWidth: 0, fill: totalColor }}
                  connectNulls
                >
                  <LabelList
                    dataKey={`actual_dataset_${i}`}
                    content={pointLabel("actual", chartData, `actual_dataset_${i}`)}
                  />
                </Area>
                {partialPoint(ds.label, i)}
                {isForecastingTotal && (
                  <Area
                    key={`total-forecast-${i}`}
                    name={`Proyeksi ${ds.label}`}
                    type={CURVE}
                    dataKey={`forecast_dataset_${i}`}
                    stroke={totalColor}
                    strokeWidth={2.5}
                    strokeDasharray="5 5"
                    fill="transparent"
                    isAnimationActive={animationEnabled}
                    animationDuration={1500}
                    dot={showForecastAnnotations ? squareDot("forecast") : { r: 3, fill: "var(--card)", strokeWidth: 1, stroke: totalColor }}
                  >
                    <LabelList
                      dataKey={`forecast_dataset_${i}`}
                      content={pointLabel("forecast", chartData, `forecast_dataset_${i}`, showForecastAnnotations)}
                    />
                  </Area>
                )}
              </g>
            );
          })}
          {running && runningCardOpen && (
            <RunningDetailsCard month={running.month} value={running.value} overlay={chartOverlay}
              details={running.details} range={running.range} onClose={closeRunningCard} />
          )}
        </AreaChart>
      </ResponsiveContainer>
      </div>
      {running && <RunningDetailsSummary month={running.month} details={running.details} />}
      {projectionRange || hasPartial ? (
        <p
          data-testid="chart-legend"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-caption text-muted-foreground"
        >
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-foreground" />
            Aktual
          </span>
          {hasPartial && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={showForecastAnnotations ? "size-2 border border-foreground" : "size-2 rounded-full border border-warning"} />
              Periode berjalan
            </span>
          )}
          {projectionRange && (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0 w-4 border-t-2 border-dashed border-muted-foreground"
              />
              Proyeksi
            </span>
          )}
          {projectionRange && bandVisible && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={showForecastAnnotations
                ? "h-2 w-4 rounded-sm bg-foreground/15" : "h-2 w-4 rounded-sm bg-primary/15"} />
              Kisaran perkiraan
            </span>
          )}
        </p>
      ) : null}
    </div>
  );
}
