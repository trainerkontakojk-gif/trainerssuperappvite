import { AreaChart, Area, ResponsiveContainer } from "recharts";
import { ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { InfoTip } from "./InfoTip";
import { useCountUp } from "@/hooks/useCountUp";
import type { KpiDeltaViewModel } from "../../lib/sidak-kpi-delta";

interface Props {
  label: string;
  /** Angka akhir; tampil menghitung naik (lihat `useCountUp`). */
  value: number;
  /** Teks angka, mis. persen. Bawaannya bilangan bulat apa adanya. */
  format?: (value: number) => string;
  delta: KpiDeltaViewModel | null;
  /** Arti angka, dibuka lewat ⓘ di samping label. */
  info: string;
  sparklineData?: { value: number }[];
}

const plain = (value: number) => String(value);

/**
 * One indicator cell inside the dashboard KPI strip. The strip owns the
 * border and dividers, so the cell itself carries no card chrome. The value
 * counts up to its target, and from the old to the new value when filters
 * change; with reduced motion it shows the target at once.
 */
export default function KpiCard({
  label,
  value,
  format = plain,
  delta,
  info,
  sparklineData,
}: Props) {
  const shown = useCountUp(value);
  // Angka antara dibulatkan (bilangan bulat, atau satu desimal bila `value`
  // berdesimal); angka akhir tampil persis seperti `value`.
  const step = Number.isInteger(value) ? 1 : 10;
  const text = format(
    shown === value ? value : Math.round(shown * step) / step,
  );
  let DeltaIcon: LucideIcon | null = null;
  let deltaColorClass = "text-muted-foreground";
  if (delta !== null && delta.direction !== "flat") {
    DeltaIcon = delta.direction === "up" ? ArrowUpRight : ArrowDownRight;
    deltaColorClass =
      delta.tone === "good" ? "text-success" : "text-destructive-text";
  } else if (delta !== null) {
    DeltaIcon = Minus;
  }

  return (
    <article className="flex min-w-0 flex-col gap-1 p-4 @[640px]/dashboard:p-5">
      <div className="flex items-center gap-1">
        <p className="text-label font-medium text-fg2">{label}</p>
        <InfoTip label={`Tentang ${label}`}>{info}</InfoTip>
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="sidak-kpi-value font-outfit text-[1.625rem] leading-none @[640px]/dashboard:text-[2rem] font-bold tracking-[-0.03em] text-foreground tabular-nums">
          {text}
        </p>
        {sparklineData && sparklineData.length > 1 && (
          <div
            aria-hidden="true"
            className="hidden h-8 w-20 shrink-0 @[640px]/dashboard:block"
          >
            <ResponsiveContainer width="100%" height="100%" minHeight={0}>
              <AreaChart
                data={sparklineData}
                margin={{ top: 2, right: 2, left: 2, bottom: 2 }}
              >
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--fg2)"
                  strokeWidth={1.5}
                  fill="var(--fg2)"
                  fillOpacity={0.08}
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 text-caption">
        {delta ? (
          <span
            className="inline-flex flex-wrap items-center gap-x-1.5"
            title={`Sekarang ${delta.current}, sebelumnya ${delta.previous}`}
          >
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${deltaColorClass}`}
            >
              {DeltaIcon && (
                <DeltaIcon className="size-3.5" aria-hidden="true" />
              )}
              {delta.text}
            </span>
            <span className="text-muted-foreground">
              {delta.comparisonLabel}
            </span>
          </span>
        ) : null}
      </div>
    </article>
  );
}
