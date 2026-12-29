import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useChartHeight, useChartWidth, usePlotArea, useXAxisScale, useYAxisScale } from "recharts";
import type { getRunningForecastDetails } from "../../../utils/forecastFormat";

const PERIOD_LABEL = "Periode berjalan (Belum final)";
const METHOD_LABEL = "Proyeksi SES";
const DESKTOP_ANNOTATION = "hidden @min-[720px]/forecast-chart:block";

type RunningDetails = ReturnType<typeof getRunningForecastDetails>;
type PlotArea = { x: number; y: number; width: number; height: number };

const COUNT_HALF_WIDTH = 64;

/**
 * Posisi label "… temuan berjalan": di bawah titik berjalan, kecuali dekat
 * garis dasar atau bila titik proyeksi bulan yang sama ada tepat di bawahnya;
 * maka di atas titik. Dipakai juga oleh kotak Gap agar tidak menimpanya.
 */
function countLabelPosition(dot: { x: number; y: number }, plot: PlotArea, projectedY: number | null) {
  const x = Math.max(plot.x + COUNT_HALF_WIDTH, Math.min(dot.x, plot.x + plot.width - COUNT_HALF_WIDTH));
  const below = dot.y + 23;
  const above = dot.y - 12;
  // Teks 12px menempati kira-kira [y - 13, y + 4]; titik proyeksi berjari-jari 4.
  const hidesProjection = (labelY: number) =>
    projectedY !== null && projectedY + 4 > labelY - 13 && projectedY - 4 < labelY + 4;
  const belowFits = below < plot.y + plot.height;
  const y = belowFits && !hidesProjection(below) ? below
    : !hidesProjection(above) || !belowFits ? above : below;
  return { x, y, left: x - COUNT_HALF_WIDTH, right: x + COUNT_HALF_WIDTH, top: y - 13, bottom: y + 4 };
}

/**
 * Posisi vertikal kotak Gap: di tengah garis gap, kecuali bila menimpa label
 * temuan berjalan; maka kotak pindah ke atas atau bawah label, yang lebih dekat.
 */
function gapBoxTop(preferred: number, box: { left: number; width: number; height: number },
  label: ReturnType<typeof countLabelPosition>, plot: PlotArea) {
  const minTop = plot.y;
  const maxTop = plot.y + plot.height - box.height;
  const top = Math.max(minTop, Math.min(preferred, maxTop));
  const overlapsLabel = (candidate: number) =>
    box.left < label.right && label.left < box.left + box.width &&
    candidate < label.bottom && label.top < candidate + box.height;
  if (!overlapsLabel(top)) return top;
  const options = [label.top - 4 - box.height, label.bottom + 4]
    .filter((candidate) => candidate >= minTop && candidate <= maxTop);
  if (options.length === 0) return top;
  return options.reduce((best, candidate) => Math.abs(candidate - top) < Math.abs(best - top) ? candidate : best);
}

export function RunningBand({ x, y, width, height }: {
  x?: number; y?: number; width?: number; height?: number;
}) {
  const plot = usePlotArea();
  if (!plot || x === undefined || y === undefined || width === undefined || height === undefined) return null;
  const badgeWidth = 184;
  const center = Math.max(plot.x + badgeWidth / 2, Math.min(x + width / 2, plot.x + plot.width - badgeWidth / 2));

  return (
    <g aria-hidden="true" pointerEvents="none">
      <rect x={x} y={y} width={width} height={height} fill="var(--fg)" fillOpacity={0.02} />
      <g className={DESKTOP_ANNOTATION}>
        <rect x={center - badgeWidth / 2} y={y - 32} width={badgeWidth} height={24} rx={6} fill="var(--card)" stroke="var(--border)" />
        <text x={center} y={y - 16} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--foreground)">
          {PERIOD_LABEL}
        </text>
      </g>
    </g>
  );
}

/**
 * Garis gap (part "line", di lapisan seri) atau kotak Gap (part "box", di
 * lapisan atas seri agar garis proyeksi tidak mencoret teksnya).
 */
export function RunningGap({ x1, y1, x2, y2, details, part }: {
  x1?: number; y1?: number; x2?: number; y2?: number; details: RunningDetails; part: "line" | "box";
}) {
  const plot = usePlotArea();
  if (!plot || x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return null;
  const width = 138;
  const height = details.projected === null ? 44 : 60;
  const x = x1 + width + 10 <= plot.x + plot.width ? x1 + 10 : x1 - width - 10;
  // Ujung kedua segmen gap adalah titik berjalan (lihat ReferenceLine di ParamTrendChart).
  const label = countLabelPosition({ x: x2, y: y2 }, plot, y1);
  const y = gapBoxTop((y1 + y2 - height) / 2, { left: x, width, height }, label, plot);

  if (part === "line") {
    return (
      <line aria-hidden="true" pointerEvents="none" x1={x1} y1={y1} x2={x2} y2={y2}
        stroke="var(--muted-foreground)" strokeDasharray="3 3" />
    );
  }
  return (
    <g aria-hidden="true" pointerEvents="none">
      <g className={DESKTOP_ANNOTATION}>
        <rect className="forecast-gap-box" x={x} y={y} width={width} height={height} rx={8} fill="var(--card)" stroke="var(--border)" />
        <text x={x + 10} y={y + 17} fontSize={12} fontWeight={600} fill="var(--foreground)">{details.gap}</text>
        <text x={x + 10} y={y + 33} fontSize={12} fill="var(--muted-foreground)">{details.direction}</text>
        {details.projected !== null && (
          <text x={x + 10} y={y + 49} fontSize={12} fill="var(--muted-foreground)">{METHOD_LABEL}: {details.projected}</text>
        )}
      </g>
    </g>
  );
}

export function RunningCount({ x, y, projectedValue, details }: {
  x?: number; y?: number; projectedValue: number | null; details: RunningDetails;
}) {
  const plot = usePlotArea();
  const yScale = useYAxisScale();
  if (!plot || x === undefined || y === undefined) return null;
  const projectedY = projectedValue === null ? null : (yScale?.(projectedValue) ?? null);
  const label = countLabelPosition({ x, y }, plot, projectedY);
  return (
    <text aria-hidden="true" className={DESKTOP_ANNOTATION} x={label.x} y={label.y}
      fontSize={12} fontWeight={600} textAnchor="middle" fill="var(--foreground)" pointerEvents="none"
      stroke="var(--card)" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">
      {details.count}
    </text>
  );
}

/**
 * Area klik transparan di kolom bulan berjalan (setengah tengah pita, di atas
 * semua seri) yang membuka kartu detail. Bukan onClick grafik: Recharts
 * memproses klik sebelum posisi kursor tercatat, sehingga ketukan cepat tidak
 * membawa bulan aktif.
 */
export function RunningHitArea({ x, y, width, height, month, open, onToggle }: {
  x?: number; y?: number; width?: number; height?: number;
  month: string; open: boolean; onToggle: () => void;
}) {
  if (x === undefined || y === undefined || width === undefined || height === undefined) return null;
  return (
    <rect x={x + width / 4} y={y} width={width / 2} height={height}
      fill="transparent" cursor="pointer" role="button" tabIndex={0} strokeWidth={2}
      className="outline-none focus-visible:stroke-ring"
      aria-label={`Detail ${month}`} aria-expanded={open} onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onToggle();
      }} />
  );
}

const CARD_GAP = 12;
const CARD_EDGE = 8;

type Size = { width: number; height: number };

/**
 * Posisi kartu terhadap titik berjalan: di kiri titik (kanan dipakai kotak Gap),
 * lalu di kanan; bila keduanya tidak muat (layar sempit), di atas atau bawah
 * titik. Kartu tidak pernah menutupi titiknya.
 */
function placeCard(dot: { x: number; y: number }, card: Size, chart: Size) {
  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
  const besideTop = clamp(dot.y - card.height / 2, 0, chart.height - card.height);
  if (dot.x - CARD_GAP - card.width >= CARD_EDGE) return { left: dot.x - CARD_GAP - card.width, top: besideTop };
  if (dot.x + CARD_GAP + card.width <= chart.width - CARD_EDGE) return { left: dot.x + CARD_GAP, top: besideTop };
  const left = clamp(dot.x - card.width / 2, CARD_EDGE, chart.width - CARD_EDGE - card.width);
  const above = dot.y - CARD_GAP - card.height;
  return { left, top: above >= 0 ? above : dot.y + CARD_GAP };
}

/**
 * Kartu detail periode berjalan, ditempatkan di dekat titiknya. Dirender di
 * dalam grafik untuk membaca skala sumbu, lalu lewat portal ke lapisan HTML
 * `overlay` yang sejajar dengan SVG grafik.
 */
export function RunningDetailsCard({ month, value, overlay, details, range, onClose }: {
  month: string; value: number; overlay: HTMLElement | null;
  details: RunningDetails; range: string | null; onClose: () => void;
}) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const chartWidth = useChartWidth();
  const chartHeight = useChartHeight();
  const cardRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);

  useLayoutEffect(() => {
    const element = cardRef.current;
    if (element) setSize({ width: element.offsetWidth, height: element.offsetHeight });
  }, [details, range, chartWidth]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const dotX = xScale?.(month);
  const dotY = yScale?.(value);
  if (!overlay || dotX === undefined || dotY === undefined || !chartWidth || !chartHeight) return null;
  const position = size
    ? placeCard({ x: dotX, y: dotY }, size, { width: chartWidth, height: chartHeight })
    : null;

  return createPortal(
    <div ref={cardRef} role="group" aria-label={`Detail ${month}`}
      style={position ? { left: position.left, top: position.top } : { left: 0, top: 0, visibility: "hidden" }}
      className="absolute z-10 w-64 max-w-[calc(100%-1rem)] rounded-lg border border-border bg-card py-2 pl-3 pr-1 text-caption">
      <div className="flex items-start justify-between gap-2">
        <p className="pt-1 font-medium">{month} · Belum final</p>
        <button type="button" aria-label={`Tutup detail ${month}`} onClick={onClose}
          className="-my-1 inline-flex size-[44px] shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <p className="font-semibold text-foreground">{details.count}</p>
      {details.projected !== null && <p className="text-muted-foreground">{METHOD_LABEL}: {details.projected}</p>}
      {range && <p className="text-muted-foreground">Kisaran perkiraan: {range}</p>}
      {details.gap && (
        <p className="text-muted-foreground"><strong className="text-foreground">{details.gap}</strong> ({details.direction})</p>
      )}
    </div>,
    overlay,
  );
}

export function RunningDetailsSummary({ month, details }: { month: string; details: RunningDetails }) {
  return (
    <p data-testid="forecast-running-summary" className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-border pt-2 text-caption @min-[720px]/forecast-chart:sr-only">
      <span className="font-medium">{month} · {PERIOD_LABEL}</span>
      <span className="font-semibold text-foreground">{details.count}</span>
      {details.projected !== null && (
        <>
          <span className="text-muted-foreground">{METHOD_LABEL}: {details.projected}</span>
          <span className="text-muted-foreground"><strong className="text-foreground">{details.gap}</strong> ({details.direction})</span>
        </>
      )}
    </p>
  );
}
