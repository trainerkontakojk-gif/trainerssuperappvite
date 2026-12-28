import { useNavigate } from "@tanstack/react-router";
import type { EfekChartPoint, EfekProgramSummary } from "@trainers/types";
import { InfoTip } from "@/components/sidak/InfoTip";
import type { EfekReportSearch } from "../../router";
import { Field } from "./shared";
import { selectClass, touchTipClass } from "./utils";
import {
  chartGeometry,
  deltaClass,
  fmt,
  fmtDelta,
  offsetText,
} from "./efek-report-format";

/** Shared EFEK report pieces for `/tna/efek` and `/tna/efek/program/$code`. */

/** Window, year, and team filters; they live in the URL so links keep them. */
export function ReportFilters({
  to,
  params,
  search,
  years,
  teams,
  children,
}: {
  to: "/tna/efek" | "/tna/efek/program/$code";
  params?: { code: string };
  search: EfekReportSearch;
  years: number[];
  teams: string[];
  children?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const set = (patch: Partial<EfekReportSearch>) =>
    navigate({
      to,
      params,
      search: { ...search, ...patch },
      replace: true,
    } as never);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4">
        <Field label="Jendela banding">
          <select
            className={selectClass}
            value={search.window ?? 3}
            onChange={(e) =>
              set({
                window:
                  Number(e.target.value) === 3
                    ? undefined
                    : Number(e.target.value),
              })
            }
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} bulan
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tahun sesi">
          <select
            className={selectClass}
            value={search.year ?? ""}
            onChange={(e) =>
              set({ year: e.target.value ? Number(e.target.value) : undefined })
            }
          >
            <option value="">Semua tahun</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tim">
          <select
            className={selectClass}
            value={search.tim ?? ""}
            onChange={(e) => set({ tim: e.target.value || undefined })}
          >
            <option value="">Semua tim</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        {children}
        <div className="flex min-w-0 items-center gap-2 self-end max-sm:col-span-2">
          <label className="flex min-h-[44px] min-w-0 cursor-pointer items-center gap-3 text-label font-medium text-foreground">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-module-tna focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              checked={search.proper_input === "include"}
              onChange={(e) =>
                set({
                  proper_input: e.currentTarget.checked ? "include" : undefined,
                })
              }
            />
            <span>Hitung proper input (APPK)</span>
          </label>
          <InfoTip label="Tentang proper input" className={touchTipClass}>
            Bila tidak dicentang, proper input dianggap sesuai, jadi skor fokus
            pada interaksi dengan konsumen. Centang untuk melihat skor SIDAK
            resmi.
          </InfoTip>
        </div>
      </div>
    </div>
  );
}

/**
 * Kesimpulan satu program dalam kalimat: median perubahan dibanding layanan
 * dan temuan per sesi, lalu satu baris angka pendukung.
 */
export function ProgramStats({ program: p }: { program: EfekProgramSummary }) {
  return (
    <div className="space-y-1">
      {p.evaluated > 0 ? (
        <p className="max-w-[68ch] text-body text-foreground">
          Median perubahan skor QA peserta{" "}
          <strong
            className={`font-semibold tabular-nums ${deltaClass(p.median_relative_delta)}`}
          >
            {fmtDelta(p.median_relative_delta)} poin
          </strong>{" "}
          dibanding rata-rata layanan. Temuan per sesi dari{" "}
          <strong className="font-semibold tabular-nums">
            {fmt(p.findings_per_session_before)} ke{" "}
            {fmt(p.findings_per_session_after)}
          </strong>
          .
        </p>
      ) : (
        <p className="text-body text-fg2">
          Belum ada peserta yang bisa dievaluasi.
        </p>
      )}
      <p className="text-label tabular-nums text-muted-foreground">
        {p.evaluated} dari {p.participants} dievaluasi · naik {p.naik} · stabil{" "}
        {p.stabil} · turun {p.turun} · rata-rata perubahan skor{" "}
        <span className={deltaClass(p.avg_delta)}>{fmtDelta(p.avg_delta)}</span>
      </p>
    </div>
  );
}

/**
 * Two series by month relative to training: participants (solid) against
 * service average including participants (dashed). Plain SVG keeps the
 * route light and prints the same way in the phase 3 export; the values are
 * also listed in a table for screen readers.
 */
export function RelativeChart({
  title,
  points,
  pick,
  scale,
  participantsLabel,
  comparisonLabel,
}: {
  title: string;
  points: EfekChartPoint[];
  pick: (p: EfekChartPoint) => [number | null, number | null];
  scale: "score" | "findings";
  participantsLabel: string;
  comparisonLabel: string;
}) {
  const g = chartGeometry(points, pick, scale);
  return (
    <figure className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-4">
      <figcaption className="text-label font-semibold">{title}</figcaption>
      <div className="flex flex-wrap gap-4 text-caption text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-4 border-t-2 border-module-tna" />
          {participantsLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-4 border-t-2 border-dashed border-muted-foreground" />
          {comparisonLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-3 bg-module-tna/15" />
          Bulan pelatihan
        </span>
      </div>
      <svg
        viewBox={`0 0 ${g.width} ${g.height}`}
        className="h-auto w-full"
        aria-hidden="true"
      >
        {g.band && <rect {...g.band} className="fill-module-tna/10" />}
        {g.grid.map((line) => (
          <g key={line.label}>
            <line
              x1={line.x1}
              x2={line.x2}
              y1={line.y}
              y2={line.y}
              className="stroke-border"
            />
            <text
              x={line.labelX}
              y={line.y + 3}
              textAnchor="end"
              className="fill-muted-foreground text-caption"
            >
              {line.label}
            </text>
          </g>
        ))}
        {g.ticks.map((t) => (
          <text
            key={t.key}
            x={t.x}
            y={t.y}
            textAnchor="middle"
            className="fill-muted-foreground text-caption"
          >
            {t.label}
          </text>
        ))}
        <path
          d={g.comparison}
          fill="none"
          strokeWidth={2}
          strokeDasharray="5 4"
          className="stroke-muted-foreground"
        />
        <path
          d={g.participants}
          fill="none"
          strokeWidth={2.5}
          className="stroke-module-tna"
        />
        {g.dots.map((d) => (
          <circle
            key={d.key}
            cx={d.x}
            cy={d.y}
            r={3.5}
            className="fill-module-tna"
          />
        ))}
      </svg>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th>Bulan</th>
              <th>{participantsLabel}</th>
              <th>{comparisonLabel}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.offset}>
                <td>{offsetText(p.offset)}</td>
                <td>{fmt(pick(p)[0])}</td>
                <td>{fmt(pick(p)[1])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
