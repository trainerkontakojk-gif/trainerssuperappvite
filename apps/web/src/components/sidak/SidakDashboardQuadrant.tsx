import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import type { TopAgentData } from "@trainers/types";
import { SIDAK_QA_TARGET } from "@trainers/types";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "../../hooks/useApi";
import { formatSidakScore } from "../../utils/sidakScoreStatus";
import SidakDashboardPanel, { panelLinkClass } from "./SidakDashboardPanel";
import { AgentQuadrantCardBody } from "./AgentQuadrantCard";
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

const DECIMAL = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

// Ukuran plot ringkas (unit viewBox); titik tetap bulat karena rasio dijaga.
const PLOT = { width: 320, height: 200, pad: 10 };

/**
 * Ringkasan matriks agen untuk dashboard: jumlah per kuadran, plot titik yang
 * menampilkan rincian agen saat di-hover atau difokus (klik menahan kartu),
 * dan peringkat semua agen. Garis dan kuadran sama dengan tab Matriks di
 * Ranking (target QA dan rata-rata temuan). Data dari seluruh ranking cakupan
 * aktif, bukan `topAgents` dashboard yang dibatasi.
 */
/** Kolom daftar "Peringkat agen", sama untuk kepala dan isi. */
const RANK_ROW_GRID =
  "grid grid-cols-[1.5rem_minmax(0,1fr)_3rem_3.5rem] gap-x-3";

export default function SidakDashboardQuadrant({
  rankingQuery,
  rankingUrl,
}: Props) {
  const { data, loading, error, refetch } = useApi<{
    rankings: TopAgentData[];
  }>(rankingQuery ? `/sidak/ranking?${rankingQuery}` : null, {
    reuseRecent: true,
  });
  const [selected, setSelected] = useState<QuadrantKey>("prioritas");
  // Titik yang sedang di-hover/difokus, dan titik yang kartunya ditahan klik.
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);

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
  const ranked = useMemo(
    () =>
      [...(model?.points ?? [])].sort(
        (a, b) =>
          (a.agent.rank ?? Number.MAX_SAFE_INTEGER) -
          (b.agent.rank ?? Number.MAX_SAFE_INTEGER),
      ),
    [model],
  );
  const dots = useMemo(() => {
    if (!model) return [];
    const sx = makeScale(model.xDomain, model.xSplit, true);
    const sy = makeScale(model.yDomain, model.ySplit, true);
    const w = PLOT.width - PLOT.pad * 2;
    const h = PLOT.height - PLOT.pad * 2;
    return model.points.map((point) => ({
      agent: point.agent,
      quadrant: point.quadrant,
      y: point.y,
      cx: PLOT.pad + sx(point.x) * w,
      cy: PLOT.pad + (1 - sy(point.y)) * h,
    }));
  }, [model]);

  const hasAgents = (model?.points.length ?? 0) > 0;
  const activeId = hovered ?? pinned;
  const activeDot = dots.find((dot) => dot.agent.agentId === activeId);

  return (
    <div className="grid items-stretch gap-5 @[880px]/dashboard:grid-cols-2">
      <SidakDashboardPanel
        id="sidak-quadrant-title"
        title="Posisi agen"
        description={
          model && hasAgents
            ? `Garis tengah: target skor ${SIDAK_QA_TARGET} dan rata-rata ${DECIMAL.format(model.ySplit)} temuan`
            : "Skor QA × jumlah temuan pada filter aktif"
        }
        busy={loading}
        action={
          <Link to={rankingUrl} className={panelLinkClass}>
            Matriks lengkap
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
            <div className="@container/plot relative mt-4">
              <svg
                role="group"
                aria-label="Plot posisi agen: skor QA dan jumlah temuan"
                viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
                className="h-auto w-full"
                onClick={(event) => {
                  if (!(event.target as Element).closest("[role=button]")) {
                    setPinned(null);
                  }
                }}
              >
                <g aria-hidden="true">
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
                </g>
                {dots.map((dot, index) => {
                  const id = dot.agent.agentId;
                  const on = id === pinned;
                  const active = id === activeId;
                  return (
                    <g
                      key={id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${dot.agent.nama}: skor ${formatSidakScore(dot.agent.score)}, ${DECIMAL.format(dot.y)} temuan`}
                      aria-pressed={on}
                      style={{ "--i": index } as CSSProperties}
                      className="cursor-pointer outline-none [&:focus-visible_circle.matrix-dot]:stroke-foreground"
                      onClick={() => setPinned(on ? null : id)}
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") setHovered(id);
                      }}
                      onPointerLeave={() =>
                        setHovered((current) =>
                          current === id ? null : current,
                        )
                      }
                      onFocus={() => setHovered(id)}
                      onBlur={() =>
                        setHovered((current) =>
                          current === id ? null : current,
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setPinned(on ? null : id);
                        } else if (event.key === "Escape") {
                          setPinned(null);
                          setHovered(null);
                        }
                      }}
                    >
                      <circle
                        className="matrix-dot"
                        cx={dot.cx}
                        cy={dot.cy}
                        r={active ? 6.5 : 5}
                        fill={QUADRANT_COLORS[dot.quadrant]}
                        fillOpacity={
                          active || dot.quadrant === selected ? 1 : 0.35
                        }
                        stroke={active ? "var(--fg)" : "var(--card)"}
                        strokeWidth={active ? 2 : 1.5}
                      />
                      <circle
                        cx={dot.cx}
                        cy={dot.cy}
                        r={9}
                        fill="transparent"
                      />
                    </g>
                  );
                })}
              </svg>
              {activeDot ? (
                <div
                  role="group"
                  aria-label={`Rincian ${activeDot.agent.nama}`}
                  data-side-x={activeDot.cx > PLOT.width / 2 ? "left" : "right"}
                  data-side-y={activeDot.cy > PLOT.height / 2 ? "up" : "down"}
                  className="quadrant-card rounded-xl border border-border bg-card p-3.5 text-label"
                  style={
                    {
                      "--card-x": `${(activeDot.cx / PLOT.width) * 100}%`,
                      "--card-y": `${(activeDot.cy / PLOT.height) * 100}%`,
                    } as CSSProperties
                  }
                >
                  <AgentQuadrantCardBody
                    agent={activeDot.agent}
                    parameterName={null}
                    showLink={activeDot.agent.agentId === pinned}
                  />
                </div>
              ) : null}
            </div>
          </>
        )}
      </SidakDashboardPanel>

      <SidakDashboardPanel
        id="sidak-agent-ranking-title"
        title="Peringkat agen"
      >
        {!hasAgents ? (
          <p className="py-6 text-label text-muted-foreground">
            Peringkat tampil setelah posisi agen dimuat.
          </p>
        ) : (
          // Di layar lebar daftar diposisikan absolut di sisa tinggi panel,
          // jadi tingginya mengikuti panel Posisi agen (tidak ikut
          // menentukan tinggi baris) dan bergulir sendiri; saat bertumpuk
          // tingginya dibatasi.
          <div className="-mx-2 @[880px]/dashboard:relative @[880px]/dashboard:min-h-[320px] @[880px]/dashboard:flex-1">
            <div className="max-h-[420px] overflow-y-auto overscroll-contain @[880px]/dashboard:absolute @[880px]/dashboard:inset-0 @[880px]/dashboard:max-h-none">
              <div
                aria-hidden="true"
                className={`sticky top-0 z-[1] border-b border-border bg-surface-elevated px-2 pb-2 text-caption text-muted-foreground ${RANK_ROW_GRID}`}
              >
                <span />
                <span>Agen</span>
                <span className="text-right">Skor</span>
                <span className="text-right">Temuan</span>
              </div>
              <ol className="divide-y divide-border">
                {ranked.map(({ agent, quadrant }, index) => (
                  <li
                    key={agent.agentId}
                    className="dashboard-agent-row"
                    style={{ "--i": index } as CSSProperties}
                  >
                    <Link
                      to="/sidak/agents/$id"
                      params={{ id: agent.agentId }}
                      className={`group min-h-[44px] items-center rounded-md px-2 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${RANK_ROW_GRID}`}
                    >
                      <span className="text-label font-semibold text-muted-foreground tabular-nums">
                        <span className="sr-only">Peringkat </span>
                        {agent.rank ?? index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-label font-semibold text-foreground group-hover:underline group-hover:underline-offset-4">
                          {agent.nama}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-caption text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="size-2 shrink-0 rounded-full forced-color-adjust-none"
                              style={{ background: QUADRANT_COLORS[quadrant] }}
                            />
                            {QUADRANT_TITLES[quadrant]}
                          </span>
                          {agent.hasCritical ? (
                            <span className="font-medium text-destructive-text">
                              Ada temuan kritikal
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className="text-right text-label text-foreground tabular-nums">
                        <span className="sr-only">Skor </span>
                        {formatSidakScore(agent.score)}
                      </span>
                      <span className="text-right text-label font-semibold text-foreground tabular-nums">
                        {agent.defects}
                        <span className="sr-only"> temuan</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </SidakDashboardPanel>
    </div>
  );
}
