import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useChartHeight, useChartWidth, usePlotArea, useXAxisScale, useYAxisScale } from "recharts";
import type { getRunningForecastDetails } from "../../../utils/forecastFormat";

const PERIOD_LABEL = "Periode berjalan (Belum final)";
const METHOD_LABEL = "Proyeksi SES";
const DESKTOP_ANNOTATION = "hidden @min-[720px]/forecast-chart:block";

type RunningDetails = ReturnType<typeof getRunningForecastDetails>;

export function RunningBand({ x, y, width, height }: {
  x?: number; y?: number; width?: number; height?: number;
}) {
  const plot = usePlotArea();
  if (!plot || x === undefined || y === undefined || width === undefined || height === undefined) return null;
  const badgeWidth = 184;
  const center = Math.max(plot.x + badgeWidth / 2, Math.min(x + width / 2, plot.x + plot.width - badgeWidth / 2));

  return (
    <g aria-hidden="true" pointerEvents="none">
      <rect x={x} y={y} width={width} height={height} fill="var(--warning)" fillOpacity={0.07} />
      <g className={DESKTOP_ANNOTATION}>
        <rect x={center - badgeWidth / 2} y={y - 32} width={badgeWidth} height={24} rx={6} fill="var(--card)" stroke="var(--border)" />
        <text x={center} y={y - 16} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--foreground)">
          {PERIOD_LABEL}
        </text>
      </g>
    </g>
  );
}

export function RunningGap({ x1, y1, x2, y2, details }: {
  x1?: number; y1?: number; x2?: number; y2?: number; details: RunningDetails;
}) {
  const plot = usePlotArea();
  if (!plot || x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return null;
  const width = 138;
  const height = details.projected === null ? 44 : 60;
  const x = x1 + width + 10 <= plot.x + plot.width ? x1 + 10 : x1 - width - 10;
  const y = Math.max(plot.y, Math.min((y1 + y2 - height) / 2, plot.y + plot.height - height));

  return (
    <g aria-hidden="true" pointerEvents="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--muted-foreground)" strokeDasharray="3 3" />
      <g className={DESKTOP_ANNOTATION}>
        <rect x={x} y={y} width={width} height={height} rx={8} fill="var(--card)" stroke="var(--border)" />
        <text x={x + 10} y={y + 17} fontSize={12} fontWeight={600} fill="var(--foreground)">{details.gap}</text>
        <text x={x + 10} y={y + 33} fontSize={12} fill="var(--muted-foreground)">{details.direction}</text>
        {details.projected !== null && (
          <text x={x + 10} y={y + 49} fontSize={12} fill="var(--muted-foreground)">{METHOD_LABEL}: {details.projected}</text>
        )}
      </g>
    </g>
  );
}

export function RunningCount({ x, y, details }: { x?: number; y?: number; details: RunningDetails }) {
  const plot = usePlotArea();
  if (!plot || x === undefined || y === undefined) return null;
  const labelX = Math.max(plot.x + 64, Math.min(x, plot.x + plot.width - 64));
  // Use the space below the dot, or above it if it is near the baseline.
  const labelY = y + 23 < plot.y + plot.height ? y + 23 : y - 12;
  return (
    <text aria-hidden="true" className={DESKTOP_ANNOTATION} x={labelX} y={labelY}
      fontSize={12} fontWeight={600} textAnchor="middle" fill="var(--warning)" pointerEvents="none">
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
      <p className="font-semibold text-warning">{details.count}</p>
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
      <span className="font-semibold text-warning">{details.count}</span>
      {details.projected !== null && (
        <>
          <span className="text-muted-foreground">{METHOD_LABEL}: {details.projected}</span>
          <span className="text-muted-foreground"><strong className="text-foreground">{details.gap}</strong> ({details.direction})</span>
        </>
      )}
    </p>
  );
}
