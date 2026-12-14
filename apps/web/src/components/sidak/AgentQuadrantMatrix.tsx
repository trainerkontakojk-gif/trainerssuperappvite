import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link } from "@tanstack/react-router";
import type { SidakRankingParameter, TopAgentData } from "@trainers/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { FilterSelect } from "./FilterSelect";
import {
  QUADRANT_ORDER,
  agentFindings,
  axisTicks,
  buildMatrix,
  makeScale,
  placeLabels,
  QUADRANT_COLORS,
  QUADRANT_TITLES,
  activeMatrixParameter,
  shortAgentName,
  type MatrixSettings,
  type QuadrantKey,
} from "./agent-quadrant";
import { formatSidakScore } from "../../utils/sidakScoreStatus";

const ALL_PARAMETERS = "__all__";

const QUADRANTS: Record<
  QuadrantKey,
  { title: string; color: string; describe: (oneParameter: boolean) => string }
> = {
  prioritas: {
    title: QUADRANT_TITLES.prioritas,
    color: QUADRANT_COLORS.prioritas,
    describe: () =>
      "Skor di bawah garis dan temuannya banyak. Dampingi lebih dulu.",
  },
  ringan: {
    title: QUADRANT_TITLES.ringan,
    color: QUADRANT_COLORS.ringan,
    describe: () =>
      "Skor memenuhi garis, tapi temuannya banyak. Ingatkan sebelum menumpuk.",
  },
  berat: {
    title: QUADRANT_TITLES.berat,
    color: QUADRANT_COLORS.berat,
    describe: (one) =>
      one
        ? "Skor di bawah garis, tapi bukan karena parameter ini."
        : "Temuan sedikit tapi skor rendah, biasanya karena temuan kritikal.",
  },
  pertahankan: {
    title: QUADRANT_TITLES.pertahankan,
    color: QUADRANT_COLORS.pertahankan,
    describe: () => "Skor memenuhi garis dan temuannya sedikit.",
  },
};

const NUMBER = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const formatY = (value: number) => NUMBER.format(value);

function useElementWidth<T extends Element>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry!.contentRect.width)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** `true` setelah elemen terlihat setengahnya, sekali saja. */
function useSeenOnce<T extends Element>(enabled: boolean) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || seen || !el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setSeen(true);
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // Tanpa daftar dependensi: elemen baru ada setelah lebar wadah terukur.
  });
  return [ref, seen] as const;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={id} className="text-caption font-medium text-fg2">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={id}
        className="inline-flex w-fit gap-0.5 rounded-[10px] border border-border bg-background p-[3px]"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-9 whitespace-nowrap rounded-[7px] px-3 text-body font-medium text-fg2 transition-colors any-pointer-coarse:h-[38px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
              value === option.value
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

type Props = {
  agents: TopAgentData[];
  parameters: SidakRankingParameter[];
  /** Pilihan tampilan; disimpan halaman supaya unduhan memakai pilihan yang sama. */
  settings: MatrixSettings;
  onSettingsChange: (settings: MatrixSettings) => void;
  /**
   * Detail agen: agen yang sedang dibuka. Hanya namanya yang selalu tampil
   * dan titiknya diberi cincin serta denyut; nama lain muncul saat titiknya
   * disorot, difokus, atau dipilih. Kontrol, kalimat ringkasan, dan daftar
   * per kuadran disembunyikan.
   */
  focusAgentId?: string;
};

/**
 * Matriks agen: skor QA (mendatar) × temuan (tegak), satu titik per agen,
 * dibagi empat kuadran. Dipakai di Ranking → tab Matriks dan di detail agen
 * (`focusAgentId`).
 */
export default function AgentQuadrantMatrix({
  agents,
  parameters,
  settings,
  onSettingsChange,
  focusAgentId,
}: Props) {
  const focusMode = focusAgentId !== undefined;
  const { mode, split, equal, showAllNames } = settings;
  const update = (patch: Partial<MatrixSettings>) =>
    onSettingsChange({ ...settings, ...patch });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  // Titik yang sedang disorot atau difokus (hanya mode detail agen).
  const [hovered, setHovered] = useState<string | null>(null);
  const [plotRef, width] = useElementWidth<HTMLDivElement>();
  const [svgRef, inView] = useSeenOnce<SVGSVGElement>(focusMode);

  // Parameter terpilih hilang saat filter berubah: kembali ke semua parameter.
  const parameterName = activeMatrixParameter(settings, parameters);
  const model = useMemo(
    () => buildMatrix(agents, { parameter: parameterName, mode, split }),
    [agents, parameterName, mode, split],
  );
  const selectedAgent = model.points.find((p) => p.agent.agentId === selected);

  const compact = width > 0 && width < 520;
  const W = Math.max(width, 280);
  const H = compact
    ? Math.round(W * 1.05)
    : Math.round(Math.min(560, Math.max(380, W * 0.58)));
  const margin = { l: compact ? 36 : 48, r: compact ? 10 : 16, t: 28, b: 44 };
  const plot = {
    x: margin.l,
    y: margin.t,
    w: W - margin.l - margin.r,
    h: H - margin.t - margin.b,
  };
  const fx = makeScale(model.xDomain, model.xSplit, equal);
  const fy = makeScale(model.yDomain, model.ySplit, equal);
  const X = (v: number) => plot.x + fx(v) * plot.w;
  const Y = (v: number) => plot.y + plot.h - fy(v) * plot.h;
  const px = X(model.xSplit);
  const py = Y(model.ySplit);
  const xTicks = axisTicks(model.xDomain, model.xSplit, equal, compact ? 2 : 3);
  const yTicks = axisTicks(model.yDomain, model.ySplit, equal, compact ? 2 : 3);

  const q = query.trim().toLocaleLowerCase("id");
  const matches = (a: TopAgentData) =>
    q === "" || a.nama.toLocaleLowerCase("id").includes(q);

  // Titik dengan nilai sama persis digeser sedikit supaya tetap bisa diklik.
  const seen = new Map<string, number>();
  const placed = model.points.map((p) => {
    let cx = X(p.x);
    const cy = Y(p.y);
    const key = `${Math.round(cx)},${Math.round(cy)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) cx += (n % 2 ? 1 : -1) * 5 * Math.ceil((n - 1) / 2);
    return { ...p, cx, cy };
  });
  // Titik agen yang dibuka digambar terakhir supaya selalu di atas.
  const dots = focusMode
    ? [
        ...placed.filter((d) => d.agent.agentId !== focusAgentId),
        ...placed.filter((d) => d.agent.agentId === focusAgentId),
      ]
    : placed;

  const matchingIds = new Set(
    model.points.filter((p) => matches(p.agent)).map((p) => p.agent.agentId),
  );
  const shortName = (nama: string) => shortAgentName(nama, compact);
  const ordered = [...dots].sort(
    (a, b) =>
      Number(b.quadrant === "prioritas") - Number(a.quadrant === "prioritas") ||
      b.y - a.y,
  );
  const corner = { w: 150, h: 22 };
  const corners = [
    { x: plot.x, y: plot.y, ...corner },
    { x: plot.x + plot.w - corner.w, y: plot.y, ...corner },
    { x: plot.x, y: plot.y + plot.h - corner.h, ...corner },
    {
      x: plot.x + plot.w - corner.w,
      y: plot.y + plot.h - corner.h,
      ...corner,
    },
  ];
  const toLabelPoint = (d: (typeof dots)[number]) => ({
    id: d.agent.agentId,
    cx: d.cx,
    cy: d.cy,
    text: shortName(d.agent.nama),
  });
  // Mode detail agen: nama hanya untuk agen yang dibuka, yang disorot, dan
  // yang dipilih; titik lain jadi kotak yang dihindari nama.
  const named = (id: string) =>
    id === focusAgentId || id === hovered || id === selected;
  const labels = focusMode
    ? placeLabels(
        [...dots]
          .filter((d) => named(d.agent.agentId))
          .sort(
            (a, b) =>
              Number(b.agent.agentId === focusAgentId) -
              Number(a.agent.agentId === focusAgentId),
          )
          .map(toLabelPoint),
        plot,
        [
          ...corners,
          ...dots
            .filter((d) => !named(d.agent.agentId))
            .map((d) => ({ x: d.cx - 6, y: d.cy - 6, w: 12, h: 12 })),
        ],
        () => true,
      )
    : placeLabels(
        ordered.map(toLabelPoint),
        plot,
        corners,
        (id) =>
          showAllNames || id === selected || (q !== "" && matchingIds.has(id)),
      );

  const yName = mode === "count" ? "temuan" : "temuan per sesi";
  const dotLabel = (a: TopAgentData, y: number) =>
    `${a.nama}: skor ${formatSidakScore(a.score)}, ${formatY(y)} ${yName}`;
  const parameterLabel = parameterName ?? "semua parameter";
  const counts = Object.fromEntries(
    QUADRANT_ORDER.map((k) => [
      k,
      model.points.filter((p) => p.quadrant === k).length,
    ]),
  ) as Record<QuadrantKey, number>;
  const hiddenNames = model.points.length - labels.size;
  const splitText =
    split === "median"
      ? `Median skor ${formatSidakScore(model.xSplit)}`
      : `Target ${formatY(model.xSplit)}`;

  // Kartu rincian: dekat titik, tetap di dalam plot.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState({ left: 0, top: 0 });
  const selectedDot = dots.find((d) => d.agent.agentId === selected);
  // Hanya posisi titik yang dipakai; objek titik dibuat ulang tiap render.
  const dotX = selectedDot?.cx;
  const dotY = selectedDot?.cy;
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || dotX === undefined || dotY === undefined || compact) return;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    let left = dotX + 14;
    let top = dotY - ch / 2;
    if (left + cw > W) left = dotX - 14 - cw;
    if (left < 0) {
      left = Math.max(0, (W - cw) / 2);
      top = dotY + 16;
    }
    top = Math.max(0, Math.min(top, H - ch));
    setCardPos({ left, top });
  }, [dotX, dotY, W, H, compact]);

  const topParameter = (a: TopAgentData) => {
    const entries = Object.entries(a.parameterFindings ?? {}).sort(
      (x, y) => y[1] - x[1],
    );
    return entries[0]?.[1] ? entries[0][0] : null;
  };

  return (
    <section aria-label="Matriks agen" className="flex flex-col gap-5">
      {focusMode ? null : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <FilterSelect
              className="flex w-full min-w-0 flex-col gap-1.5 sm:w-72"
              id="sidak-matrix-parameter"
              label="Parameter"
              value={parameterName ?? ALL_PARAMETERS}
              onValueChange={(next) => {
                update({ parameter: next === ALL_PARAMETERS ? null : next });
                setSelected(null);
              }}
              items={[
                { value: ALL_PARAMETERS, label: "Semua parameter" },
                ...parameters.map((p) => ({
                  value: p.name,
                  label:
                    p.category === "critical" ? `${p.name} (kritikal)` : p.name,
                })),
              ]}
            />
            <Segmented
              label="Hitung temuan"
              value={mode}
              onChange={(next) => update({ mode: next })}
              options={[
                { value: "count", label: "Jumlah" },
                { value: "perSession", label: "Per sesi audit" },
              ]}
            />
            <Segmented
              label="Ukuran kotak"
              value={equal ? "equal" : "linear"}
              onChange={(next) => update({ equal: next === "equal" })}
              options={[
                { value: "equal", label: "Sama besar" },
                { value: "linear", label: "Skala asli" },
              ]}
            />
            <Segmented
              label="Garis tengah"
              value={split}
              onChange={(next) => update({ split: next })}
              options={[
                { value: "target", label: "Target · rata-rata" },
                { value: "median", label: "Median" },
              ]}
            />
            <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-56">
              <Label
                htmlFor="sidak-matrix-search"
                className="text-caption font-medium text-fg2"
              >
                Cari agen
              </Label>
              <Input
                id="sidak-matrix-search"
                type="search"
                autoComplete="off"
                placeholder="Nama agen"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-[44px] bg-background px-3 text-body any-pointer-coarse:text-[16px]"
              />
            </div>
            <label className="inline-flex h-[44px] cursor-pointer items-center gap-2 text-body text-fg2">
              <input
                type="checkbox"
                checked={showAllNames}
                onChange={(e) => update({ showAllNames: e.target.checked })}
                className="size-[18px] accent-foreground"
              />
              Tampilkan semua nama
            </label>
          </div>

          <p className="max-w-[80ch] text-body text-fg2">
            <span className="font-semibold text-foreground">
              {counts.prioritas} dari {model.points.length} agen
            </span>{" "}
            masuk Prioritas coaching untuk{" "}
            {parameterLabel.toLocaleLowerCase("id")}.{" "}
            {hiddenNames > 0
              ? `${hiddenNames} nama tidak muat di grafik; lihat daftar di bawah atau pilih titiknya.`
              : "Semua nama tampil di grafik."}
          </p>
        </>
      )}

      <div ref={plotRef} className="relative min-w-0">
        {width > 0 ? (
          <svg
            ref={svgRef}
            data-in-view={focusMode ? inView : undefined}
            role="group"
            aria-label={`Grafik skor QA dan ${yName} per agen`}
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            className="block max-w-full overflow-visible font-sans"
            onClick={(e) => {
              // Klik di luar titik menutup rincian.
              if (!(e.target as Element).closest("[role=button]"))
                setSelected(null);
            }}
          >
            <rect
              data-plot-area
              x={plot.x}
              y={plot.y}
              width={plot.w}
              height={plot.h}
              fill="none"
            />
            {(
              [
                ["prioritas", plot.x, plot.y, px - plot.x, py - plot.y],
                ["ringan", px, plot.y, plot.x + plot.w - px, py - plot.y],
                ["berat", plot.x, py, px - plot.x, plot.y + plot.h - py],
                [
                  "pertahankan",
                  px,
                  py,
                  plot.x + plot.w - px,
                  plot.y + plot.h - py,
                ],
              ] as const
            ).map(([key, x, y, w, h]) => (
              <rect
                key={key}
                x={x}
                y={y}
                width={Math.max(0, w)}
                height={Math.max(0, h)}
                fill={QUADRANTS[key].color}
                fillOpacity={0.06}
              />
            ))}
            {xTicks.map((v) => (
              <g key={`x${v}`} aria-hidden="true">
                <line
                  x1={X(v)}
                  x2={X(v)}
                  y1={plot.y}
                  y2={plot.y + plot.h}
                  stroke="var(--border)"
                />
                <text
                  x={X(v)}
                  y={plot.y + plot.h + 16}
                  fontSize={12}
                  textAnchor="middle"
                  fill="var(--fg3)"
                >
                  {formatY(v)}
                </text>
              </g>
            ))}
            {yTicks.map((v) => (
              <g key={`y${v}`} aria-hidden="true">
                <line
                  x1={plot.x}
                  x2={plot.x + plot.w}
                  y1={Y(v)}
                  y2={Y(v)}
                  stroke="var(--border)"
                />
                <text
                  x={plot.x - 6}
                  y={Y(v) + 4}
                  fontSize={12}
                  textAnchor="end"
                  fill="var(--fg3)"
                >
                  {formatY(v)}
                </text>
              </g>
            ))}
            <g aria-hidden="true">
              <line
                data-split="x"
                data-pos={px}
                x1={px}
                x2={px}
                y1={plot.y}
                y2={plot.y + plot.h}
                stroke="var(--fg2)"
                strokeDasharray="5 4"
              />
              <line
                data-split="y"
                data-pos={py}
                x1={plot.x}
                x2={plot.x + plot.w}
                y1={py}
                y2={py}
                stroke="var(--fg2)"
                strokeDasharray="5 4"
              />
              <text x={px + 4} y={plot.y - 8} fontSize={12} fill="var(--fg2)">
                {splitText}
              </text>
              <text
                x={plot.x + plot.w}
                y={py - 6}
                fontSize={12}
                textAnchor="end"
                fill="var(--fg2)"
              >
                {split === "median" ? "Median" : "Rata-rata"}{" "}
                {formatY(Math.round(model.ySplit * 10) / 10)}
              </text>
              <text
                x={plot.x + plot.w / 2}
                y={H - 6}
                fontSize={12}
                textAnchor="middle"
                fill="var(--fg2)"
              >
                Skor QA → lebih tinggi
              </text>
              <text
                transform={`translate(12 ${plot.y + plot.h / 2}) rotate(-90)`}
                fontSize={12}
                textAnchor="middle"
                fill="var(--fg2)"
              >
                {mode === "count" ? "Jumlah temuan" : "Temuan per sesi"} → lebih
                banyak
              </text>
              {(
                [
                  ["prioritas", plot.x + 8, plot.y + 16, "start"],
                  ["ringan", plot.x + plot.w - 8, plot.y + 16, "end"],
                  ["berat", plot.x + 8, plot.y + plot.h - 8, "start"],
                  [
                    "pertahankan",
                    plot.x + plot.w - 8,
                    plot.y + plot.h - 8,
                    "end",
                  ],
                ] as const
              ).map(([key, x, y, anchor]) => (
                <text
                  key={key}
                  x={x}
                  y={y}
                  fontSize={12}
                  fontWeight={600}
                  textAnchor={anchor}
                  fill={QUADRANTS[key].color}
                >
                  {QUADRANTS[key].title}
                </text>
              ))}
            </g>
            {dots.map((d, index) => {
              const id = d.agent.agentId;
              const on = id === selected;
              const focus = id === focusAgentId;
              const dim = !matches(d.agent);
              const label = labels.get(id);
              const color = QUADRANTS[d.quadrant].color;
              return (
                <g
                  key={id}
                  role="button"
                  tabIndex={0}
                  aria-label={dotLabel(d.agent, d.y)}
                  aria-pressed={on}
                  data-dim={dim}
                  data-focus={focusMode ? focus : undefined}
                  style={{ "--i": index } as CSSProperties}
                  className={cn(
                    "cursor-pointer outline-none [&:focus-visible_circle.dot]:stroke-foreground [&:focus-visible_circle.dot]:stroke-[2.5]",
                    dim && "opacity-20",
                  )}
                  onClick={() => setSelected(on ? null : id)}
                  onPointerEnter={
                    focusMode
                      ? (e) => {
                          if (e.pointerType === "mouse") setHovered(id);
                        }
                      : undefined
                  }
                  onPointerLeave={
                    focusMode
                      ? () => setHovered((h) => (h === id ? null : h))
                      : undefined
                  }
                  onFocus={focusMode ? () => setHovered(id) : undefined}
                  onBlur={
                    focusMode
                      ? () => setHovered((h) => (h === id ? null : h))
                      : undefined
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(on ? null : id);
                    } else if (e.key === "Escape") {
                      setSelected(null);
                    }
                  }}
                >
                  {focus ? (
                    <>
                      {/* Denyut tiga kali (± 4 dtk) saat grafik terlihat. */}
                      <circle
                        className="matrix-focus-pulse"
                        aria-hidden="true"
                        cx={d.cx}
                        cy={d.cy}
                        r={8}
                        fill="none"
                        stroke={color}
                        strokeWidth={2}
                      />
                      <circle
                        className="matrix-focus-ring"
                        aria-hidden="true"
                        cx={d.cx}
                        cy={d.cy}
                        r={12}
                        fill={color}
                        fillOpacity={0.14}
                        stroke={color}
                        strokeOpacity={0.6}
                        strokeWidth={1.5}
                      />
                    </>
                  ) : null}
                  <circle
                    className="dot matrix-dot"
                    cx={d.cx}
                    cy={d.cy}
                    r={on || focus ? 7 : 5.5}
                    fill={color}
                    stroke={on || focus ? "var(--fg)" : "var(--card)"}
                    strokeWidth={on || focus ? 2.5 : 1.5}
                  />
                  <circle cx={d.cx} cy={d.cy} r={10} fill="transparent" />
                  {label ? (
                    <text
                      data-name
                      x={label.x}
                      y={label.y}
                      fontSize={12}
                      textAnchor={label.anchor}
                      fill="var(--fg)"
                      fontWeight={on || focus ? 700 : 400}
                      // Garis tepi sewarna kartu supaya nama tetap terbaca
                      // di atas garis bantu dan titik lain.
                      stroke={focusMode ? "var(--card)" : undefined}
                      strokeWidth={focusMode ? 3 : undefined}
                      paintOrder={focusMode ? "stroke" : undefined}
                      aria-hidden="true"
                    >
                      {shortName(d.agent.nama)}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : (
          <div style={{ height: 380 }} />
        )}

        {selectedAgent && selectedDot ? (
          <div
            ref={cardRef}
            role="group"
            aria-label={`Rincian ${selectedAgent.agent.nama}`}
            // Di layar sempit kartu tampil di bawah grafik supaya tidak menutup titik.
            className={cn(
              "rounded-xl border border-border bg-card p-3.5 text-label",
              compact ? "mt-3" : "absolute z-10 w-60 shadow-lg",
            )}
            style={
              compact ? undefined : { left: cardPos.left, top: cardPos.top }
            }
          >
            <h3 className="font-display text-h3 font-bold leading-tight text-foreground">
              {selectedAgent.agent.nama}
            </h3>
            <p className="mb-2 text-caption text-muted-foreground">
              {[selectedAgent.agent.tim, selectedAgent.agent.batch]
                .filter(Boolean)
                .join(" · ")}
              {selectedAgent.agent.sessions !== undefined
                ? ` · ${selectedAgent.agent.sessions} sesi audit`
                : ""}
            </p>
            <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
              <dt className="text-fg2">Skor QA</dt>
              <dd className="text-right font-semibold tabular-nums">
                {formatSidakScore(selectedAgent.agent.score)}
              </dd>
              <dt className="text-fg2">Total temuan</dt>
              <dd className="text-right font-semibold tabular-nums">
                {selectedAgent.agent.defects}
              </dd>
              {parameterName ? (
                <>
                  <dt className="text-fg2">{parameterName}</dt>
                  <dd className="text-right font-semibold tabular-nums">
                    {agentFindings(selectedAgent.agent, parameterName)}
                  </dd>
                </>
              ) : null}
              {selectedAgent.agent.sessions ? (
                <>
                  <dt className="text-fg2">Temuan per sesi</dt>
                  <dd className="text-right font-semibold tabular-nums">
                    {formatY(
                      selectedAgent.agent.defects /
                        selectedAgent.agent.sessions,
                    )}
                  </dd>
                </>
              ) : null}
              <dt className="text-fg2">Paling sering</dt>
              <dd className="text-right font-semibold">
                {topParameter(selectedAgent.agent) ?? "–"}
              </dd>
            </dl>
            {selectedAgent.agent.agentId === focusAgentId ? null : (
              <Link
                to="/sidak/agents/$id"
                params={{ id: selectedAgent.agent.agentId }}
                className="mt-2.5 inline-flex min-h-[32px] items-center font-semibold text-foreground underline underline-offset-4 any-pointer-coarse:min-h-[44px]"
              >
                Buka detail agen
              </Link>
            )}
          </div>
        ) : null}
      </div>

      {focusMode ? null : (
        <>
          <p className="text-caption text-muted-foreground">
            Angka di samping nama: skor QA · {yName}.
          </p>
          <div className="@container">
            <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2">
              {QUADRANT_ORDER.map((key) => {
                const titleId = `matrix-q-${key}`;
                const list = model.points
                  .filter((p) => p.quadrant === key)
                  .sort((a, b) =>
                    key === "prioritas" || key === "ringan"
                      ? b.y - a.y
                      : a.x - b.x,
                  );
                return (
                  <div
                    key={key}
                    role="group"
                    aria-labelledby={titleId}
                    className="min-w-0 rounded-xl border border-border bg-card px-4 py-3.5"
                  >
                    <h3
                      id={titleId}
                      className="flex items-center gap-2 font-display text-h3 font-bold"
                    >
                      <span
                        aria-hidden="true"
                        className="size-2.5 flex-none rounded-full"
                        style={{ background: QUADRANTS[key].color }}
                      />
                      {QUADRANTS[key].title}
                      <span className="ml-auto font-sans text-label font-medium tabular-nums text-muted-foreground">
                        {list.length} agen
                      </span>
                    </h3>
                    <p className="mt-1 mb-2 text-label text-fg2">
                      {QUADRANTS[key].describe(parameterName !== null)}
                    </p>
                    {list.length > 0 ? (
                      <ul className="flex flex-wrap gap-1.5">
                        {list.map((p) => (
                          <li key={p.agent.agentId} className="max-w-full">
                            <button
                              type="button"
                              aria-pressed={p.agent.agentId === selected}
                              aria-label={dotLabel(p.agent, p.y)}
                              onClick={() => {
                                setSelected(p.agent.agentId);
                                plotRef.current?.scrollIntoView({
                                  block: "nearest",
                                  behavior: "smooth",
                                });
                              }}
                              className={cn(
                                "inline-flex h-8 max-w-full items-center gap-1 truncate rounded-full border border-border bg-background px-2.5 text-label hover:bg-muted any-pointer-coarse:h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
                                p.agent.agentId === selected &&
                                  "border-foreground",
                              )}
                            >
                              <span className="truncate">{p.agent.nama}</span>
                              <span className="tabular-nums text-muted-foreground">
                                {formatSidakScore(p.x)} · {formatY(p.y)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-label text-muted-foreground">
                        Tidak ada agen di sini.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
