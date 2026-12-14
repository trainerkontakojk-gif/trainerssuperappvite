import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import type { TopAgentData } from "@trainers/types";
import { SIDAK_QA_TARGET } from "@trainers/types";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "../../hooks/useApi";
import { formatSidakScore } from "../../utils/sidakScoreStatus";
import SidakDashboardPanel, { panelLinkClass } from "./SidakDashboardPanel";
import {
  DEFAULT_MATRIX_SETTINGS,
  QUADRANT_COLORS,
  QUADRANT_ORDER,
  QUADRANT_TITLES,
  buildMatrix,
  makeScale,
  type QuadrantKey,
} from "./agent-quadrant";

interface Props {
  /** Query `/sidak/ranking` dengan cakupan dashboard; `null` = belum siap. */
  rankingQuery: string | null;
  rankingUrl: string;
}

const LIST_LIMIT = 8;
const DECIMAL = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const DESCRIBE: Record<QuadrantKey, string> = {
  prioritas: "Skor di bawah target dan temuannya banyak. Dampingi lebih dulu.",
  ringan: "Skor memenuhi target, tapi temuannya banyak.",
  berat: "Temuan sedikit tapi skor rendah, biasanya karena temuan kritikal.",
  pertahankan: "Skor memenuhi target dan temuannya sedikit.",
};

// Ukuran plot ringkas (unit viewBox); titik tetap bulat karena rasio dijaga.
const PLOT = { width: 320, height: 200, pad: 10 };

/**
 * Ringkasan matriks agen untuk dashboard: jumlah per kuadran, plot titik, dan
 * daftar agen kuadran terpilih. Garis dan kuadran sama dengan tab Matriks di
 * Ranking (target QA dan rata-rata temuan). Data dari seluruh ranking cakupan
 * aktif, bukan `topAgents` dashboard yang dibatasi.
 */
export default function SidakDashboardQuadrant({
  rankingQuery,
  rankingUrl,
}: Props) {
  const { data, loading, error, refetch } = useApi<{
    rankings: TopAgentData[];
  }>(rankingQuery ? `/sidak/ranking?${rankingQuery}` : null);
  const [selected, setSelected] = useState<QuadrantKey>("prioritas");

  const model = useMemo(
    () =>
      data
        ? buildMatrix(data.rankings, {
            parameter: null,
            mode: DEFAULT_MATRIX_SETTINGS.mode,
            split: DEFAULT_MATRIX_SETTINGS.split,
          })
        : null,
    [data],
  );
  const counts = useMemo(() => {
    const result: Record<QuadrantKey, number> = {
      prioritas: 0,
      ringan: 0,
      berat: 0,
      pertahankan: 0,
    };
    for (const point of model?.points ?? []) result[point.quadrant] += 1;
    return result;
  }, [model]);
  const listed = useMemo(
    () =>
      (model?.points ?? [])
        .filter((point) => point.quadrant === selected)
        .map((point) => point.agent)
        .sort(
          (a, b) =>
            (a.rank ?? Number.MAX_SAFE_INTEGER) -
            (b.rank ?? Number.MAX_SAFE_INTEGER),
        ),
    [model, selected],
  );
  const dots = useMemo(() => {
    if (!model) return [];
    const sx = makeScale(model.xDomain, model.xSplit, true);
    const sy = makeScale(model.yDomain, model.ySplit, true);
    const w = PLOT.width - PLOT.pad * 2;
    const h = PLOT.height - PLOT.pad * 2;
    return model.points.map((point) => ({
      id: point.agent.agentId,
      quadrant: point.quadrant,
      cx: PLOT.pad + sx(point.x) * w,
      cy: PLOT.pad + (1 - sy(point.y)) * h,
    }));
  }, [model]);

  const title = QUADRANT_TITLES[selected];
  const hasAgents = (model?.points.length ?? 0) > 0;

  return (
    <div className="grid items-stretch gap-5 @[880px]/dashboard:grid-cols-2">
      <SidakDashboardPanel
        id="sidak-quadrant-title"
        title="Posisi agen"
        description={
          model && hasAgents
            ? `Skor QA × jumlah temuan · garis: target ${SIDAK_QA_TARGET} dan rata-rata ${DECIMAL.format(model.ySplit)} temuan`
            : "Skor QA × jumlah temuan pada filter aktif"
        }
        busy={loading}
        action={
          <Link to={rankingUrl} className={panelLinkClass}>
            Lihat matriks lengkap di Ranking
          </Link>
        }
      >
        {loading && !data ? (
          <div aria-label="Memuat posisi agen" className="space-y-3">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-[200px] w-full rounded-lg" />
          </div>
        ) : error && !data ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-label text-foreground">
              Posisi agen belum bisa dimuat.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border px-4 py-2 text-label font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Coba lagi
            </button>
          </div>
        ) : !hasAgents ? (
          <p className="py-6 text-label text-muted-foreground">
            Belum ada agen dengan temuan pada filter ini.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 @[560px]/dashboard:grid-cols-4">
              {QUADRANT_ORDER.map((key) => {
                const active = key === selected;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelected(key)}
                    className={`quadrant-pick flex min-h-[44px] flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      active
                        ? "border-foreground bg-surface"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <span className="flex items-center gap-2 text-caption font-medium text-fg2">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full forced-color-adjust-none"
                        style={{ background: QUADRANT_COLORS[key] }}
                      />
                      {QUADRANT_TITLES[key]}
                    </span>
                    <span className="text-label text-muted-foreground">
                      <span className="font-outfit text-h3 leading-none font-bold text-foreground tabular-nums">
                        {counts[key]}
                      </span>{" "}
                      agen
                    </span>
                  </button>
                );
              })}
            </div>
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
              className="mt-4 h-auto w-full"
            >
              {(
                [
                  ["prioritas", 0, 0],
                  ["ringan", 1, 0],
                  ["berat", 0, 1],
                  ["pertahankan", 1, 1],
                ] as const
              ).map(([key, col, row]) => (
                <rect
                  key={key}
                  x={col * (PLOT.width / 2)}
                  y={row * (PLOT.height / 2)}
                  width={PLOT.width / 2}
                  height={PLOT.height / 2}
                  fill={QUADRANT_COLORS[key]}
                  fillOpacity={key === selected ? 0.1 : 0.04}
                />
              ))}
              <line
                x1={PLOT.width / 2}
                x2={PLOT.width / 2}
                y1={0}
                y2={PLOT.height}
                stroke="var(--border)"
                strokeDasharray="4 4"
              />
              <line
                x1={0}
                x2={PLOT.width}
                y1={PLOT.height / 2}
                y2={PLOT.height / 2}
                stroke="var(--border)"
                strokeDasharray="4 4"
              />
              {dots.map((dot, index) => (
                <circle
                  key={dot.id}
                  className="matrix-dot"
                  style={{ "--i": index } as CSSProperties}
                  cx={dot.cx}
                  cy={dot.cy}
                  r={5}
                  fill={QUADRANT_COLORS[dot.quadrant]}
                  fillOpacity={dot.quadrant === selected ? 1 : 0.35}
                  stroke="var(--card)"
                  strokeWidth={1.5}
                />
              ))}
            </svg>
          </>
        )}
      </SidakDashboardPanel>

      <SidakDashboardPanel
        id="sidak-quadrant-agents-title"
        title={`Agen di kuadran ${title}`}
        description={DESCRIBE[selected]}
      >
        {!hasAgents ? (
          <p className="py-6 text-label text-muted-foreground">
            Daftar agen tampil setelah posisi agen dimuat.
          </p>
        ) : listed.length === 0 ? (
          <p className="py-6 text-label text-muted-foreground">
            Tidak ada agen di kuadran ini.
          </p>
        ) : (
          // `key` memasang ulang daftar saat kuadran diganti, jadi baris
          // muncul berurutan lagi.
          <ol key={selected} className="-mx-2 divide-y divide-border">
            {listed.slice(0, LIST_LIMIT).map((agent, index) => (
              <li
                key={agent.agentId}
                className="dashboard-agent-row"
                style={{ "--i": index } as CSSProperties}
              >
                <Link
                  to="/sidak/agents/$id"
                  params={{ id: agent.agentId }}
                  className="group grid min-h-[44px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-label font-semibold text-foreground group-hover:underline group-hover:underline-offset-4">
                      {agent.nama}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-muted-foreground">
                      <span className="truncate">
                        {agent.tim || agent.batch}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Skor {formatSidakScore(agent.score)}
                      </span>
                      {agent.hasCritical && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-destructive-text">
                            Ada temuan kritikal
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-outfit text-h3 leading-none font-bold text-foreground tabular-nums">
                      {agent.defects}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      temuan
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
        {listed.length > LIST_LIMIT && (
          <p className="mt-auto border-t border-border pt-3 text-label text-muted-foreground">
            {listed.length - LIST_LIMIT} agen lain ada di Ranking.
          </p>
        )}
      </SidakDashboardPanel>
    </div>
  );
}
