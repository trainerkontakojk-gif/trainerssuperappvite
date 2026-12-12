import { usePlotArea } from "recharts";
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
  const height = 44;
  const x = x1 + width + 10 <= plot.x + plot.width ? x1 + 10 : x1 - width - 10;
  const y = Math.max(plot.y, Math.min((y1 + y2 - height) / 2, plot.y + plot.height - height));

  return (
    <g aria-hidden="true" pointerEvents="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--muted-foreground)" strokeDasharray="3 3" />
      <g className={DESKTOP_ANNOTATION}>
        <rect x={x} y={y} width={width} height={height} rx={8} fill="var(--card)" stroke="var(--border)" />
        <text x={x + 10} y={y + 17} fontSize={12} fontWeight={600} fill="var(--foreground)">{details.gap}</text>
        <text x={x + 10} y={y + 33} fontSize={12} fill="var(--muted-foreground)">{details.direction}</text>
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

export function RunningProjectionLabel({ x, y }: { x: number; y: number }) {
  return (
    <text aria-hidden="true" className={DESKTOP_ANNOTATION} x={x} y={y - 26}
      fontSize={12} fontWeight={500} textAnchor="middle" fill="var(--muted-foreground)">
      {METHOD_LABEL}
    </text>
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
