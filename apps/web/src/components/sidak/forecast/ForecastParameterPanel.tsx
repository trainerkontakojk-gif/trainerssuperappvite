import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SidakForecastSeriesSet } from "@trainers/types";
import { cn } from "@/lib/utils";
import {
  formatCount,
  formatSignedCount,
  groupMovingParameters,
  type MovingParameter,
} from "../../../utils/forecastFormat";
import { FORECAST_STATUS, type ForecastStatusKey } from "../forecast-status";

const COLLAPSED_LIMIT = 3;
// Satu kelompok saja: barisnya dua kolom (md+), jadi ringkasannya dua kali lipat.
const WIDE_COLLAPSED_LIMIT = COLLAPSED_LIMIT * 2;
// Kolom kelompok mengikuti jumlah kelompok yang tampil agar panel tidak
// menyisakan kolom kosong di desktop.
const GROUP_GRID_CLASS = {
  1: "",
  2: "md:grid-cols-2",
  3: "md:grid-cols-2 xl:grid-cols-3",
} as const;

function ParameterRow({
  item,
  status,
  selected,
  onSelect,
}: {
  item: MovingParameter;
  status: ForecastStatusKey;
  selected: boolean;
  onSelect: (label: string) => void;
}) {
  const meta = FORECAST_STATUS[status];
  return (
    <button
      type="button"
      data-testid="forecast-param-row"
      aria-pressed={selected}
      onClick={() => onSelect(item.label)}
      className={cn(
        "flex min-h-[44px] w-full flex-col justify-center gap-0.5 border-b border-border px-1 py-2 text-left transition-colors duration-150 ease-out hover:bg-muted active:bg-muted motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        selected && "bg-muted",
      )}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span data-part="name" className="min-w-0 break-words text-label font-medium text-foreground">
          {item.label}
        </span>
        <span
          data-part="change"
          className={cn("shrink-0 text-label font-semibold tabular-nums", meta.textClass)}
        >
          {formatSignedCount(item.change)}
        </span>
      </span>
      <span className="flex items-baseline justify-between gap-3 text-caption text-muted-foreground">
        <span data-part="note" className="tabular-nums">
          rata-rata {formatCount(item.baseline)} → {formatCount(item.projection)}
        </span>
        {selected ? <span className="shrink-0 font-medium text-foreground">Di grafik</span> : null}
      </span>
    </button>
  );
}

function Group({
  title,
  status,
  items,
  expanded,
  wide,
  selectedLabel,
  onSelect,
}: {
  title: string;
  status: ForecastStatusKey;
  items: MovingParameter[];
  expanded: boolean;
  wide: boolean;
  selectedLabel: string;
  onSelect: (label: string) => void;
}) {
  if (items.length === 0) return null;
  const limit = wide ? WIDE_COLLAPSED_LIMIT : COLLAPSED_LIMIT;
  const shown = expanded ? items : items.slice(0, limit);
  const hidden = expanded ? [] : items.slice(limit);
  return (
    <div className="min-w-0">
      <h3 className="flex items-center gap-2 pb-1 text-label font-semibold text-foreground">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", FORECAST_STATUS[status].dotClass)}
        />
        {title}
        <span className="font-normal tabular-nums text-muted-foreground">{items.length}</span>
      </h3>
      <div className={cn("border-t border-border", wide && "md:grid md:grid-cols-2 md:gap-x-8")}>
        {shown.map((item) => (
          <ParameterRow
            key={item.label}
            item={item}
            status={status}
            selected={item.label === selectedLabel}
            onSelect={onSelect}
          />
        ))}
      </div>
      {hidden.length > 0 ? (
        <p className="pt-2 text-caption text-muted-foreground">
          +{hidden.length} lainnya: {hidden.map((item) => item.label).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Panel "Parameter yang bergerak": parameter proyeksi dikelompokkan menurut
 * arah proyeksi. Klik baris memilih parameter itu di grafik Tren layanan.
 * `selectable` = label yang punya data grafik.
 */
export default function ForecastParameterPanel({
  series,
  selectable,
  selectedLabel,
  onSelect,
}: {
  series: SidakForecastSeriesSet | null;
  selectable: readonly string[];
  selectedLabel: string;
  onSelect: (label: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const groups = useMemo(
    () => groupMovingParameters(series?.parameters ?? {}, selectable),
    [series, selectable],
  );
  if (groups.total === 0) return null;

  const visibleGroups = [groups.up, groups.down, expanded ? groups.stable : []].filter(
    (items) => items.length > 0,
  ).length as 1 | 2 | 3;
  const wide = visibleGroups === 1;
  const limit = wide ? WIDE_COLLAPSED_LIMIT : COLLAPSED_LIMIT;
  const hasHidden =
    groups.up.length > limit || groups.down.length > limit || groups.stable.length > 0;
  const stableNames = groups.stable.map((item) => item.label).join(", ");
  const groupProps = { expanded, wide, selectedLabel, onSelect };

  return (
    <section
      aria-labelledby="forecast-parameter-title"
      className="border-y border-border py-4 sm:py-5"
    >
      <header>
        <h2
          id="forecast-parameter-title"
          className="font-heading text-body font-semibold tracking-tight text-foreground"
        >
          Parameter yang bergerak
        </h2>
        <p className="mt-1 text-label text-muted-foreground">
          {groups.total} parameter ·{" "}
          <span className={FORECAST_STATUS.declining.textClass}>{groups.up.length} naik</span> ·{" "}
          <span className={FORECAST_STATUS.improving.textClass}>{groups.down.length} turun</span> ·{" "}
          {groups.stable.length} hampir tetap
        </p>
        <p className="mt-0.5 text-caption text-muted-foreground">
          Dibanding rata-rata bulan sebelumnya · klik parameter untuk melihat trennya
        </p>
      </header>

      <div className={cn("grid gap-x-8 gap-y-6 pt-4", GROUP_GRID_CLASS[visibleGroups])}>
        <Group
          title="Naik, perlu perhatian"
          status="declining"
          items={groups.up}
          {...groupProps}
        />
        <Group title="Turun" status="improving" items={groups.down} {...groupProps} />
        {expanded ? (
          <Group title="Hampir tetap" status="stable" items={groups.stable} {...groupProps} />
        ) : null}
      </div>

      {!expanded && groups.stable.length > 0 ? (
        <p className="pt-4 text-label text-muted-foreground">
          {groups.stable.length} parameter hampir tidak berubah: {stableNames}.
        </p>
      ) : null}

      {hasHidden ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-label font-medium text-primary transition-colors duration-150 ease-out hover:bg-muted active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {expanded ? "Ringkas daftar" : `Lihat semua ${groups.total} parameter`}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform duration-150 motion-reduce:transition-none", expanded && "rotate-180")}
          />
        </button>
      ) : null}
    </section>
  );
}
