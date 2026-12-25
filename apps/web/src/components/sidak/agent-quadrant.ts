/**
 * Hitungan matriks agen SIDAK (Ranking → tab Matriks): nilai sumbu, garis
 * tengah, kuadran, skala, dan penempatan nama. Tanpa React supaya komponen
 * hanya menggambar.
 */

import type { TopAgentData } from "@trainers/types";
import { SIDAK_QA_TARGET } from "@trainers/types";

export type QuadrantKey = "prioritas" | "ringan" | "berat" | "pertahankan";
/** `count` = jumlah temuan; `perSession` = temuan ÷ sesi audit. */
export type MatrixYMode = "count" | "perSession";
/** `target` = target QA + rata-rata temuan; `median` = median keduanya. */
export type MatrixSplit = "target" | "median";

/** Pilihan tampilan matriks; dipakai layar dan file unduhan. */
export type MatrixSettings = {
  /** Nama parameter, atau `null` untuk semua parameter. */
  parameter: string | null;
  mode: MatrixYMode;
  split: MatrixSplit;
  /** Kotak sama besar (`true`) atau skala asli. */
  equal: boolean;
  /** Paksa semua nama tampil walau bertumpuk. */
  showAllNames: boolean;
};

export const DEFAULT_MATRIX_SETTINGS: MatrixSettings = {
  parameter: null,
  mode: "count",
  split: "target",
  equal: true,
  showAllNames: false,
};

/** Parameter terpilih yang masih ada di data; selain itu semua parameter. */
export function activeMatrixParameter(
  settings: MatrixSettings,
  parameters: ReadonlyArray<{ name: string }>,
): string | null {
  const { parameter } = settings;
  return parameter !== null && parameters.some((p) => p.name === parameter)
    ? parameter
    : null;
}

export const QUADRANT_TITLES: Record<QuadrantKey, string> = {
  prioritas: "Skor rendah, banyak temuan",
  ringan: "Kurangi Temuan",
  berat: "Tingkatkan Skor",
  pertahankan: "Pertahankan",
};

/** Warna titik dan penanda tiap kuadran (token tema). */
export const QUADRANT_COLORS: Record<QuadrantKey, string> = {
  prioritas: "var(--destructive-text)",
  ringan: "var(--info)",
  berat: "var(--warning)",
  pertahankan: "var(--success)",
};

/** Nama pendek di samping titik: "Ayu L." (atau nama depan saja). */
export function shortAgentName(nama: string, firstOnly = false): string {
  const [first, second] = nama.trim().split(/\s+/);
  return firstOnly || !second ? (first ?? nama) : `${first} ${second[0]}.`;
}

export const QUADRANT_ORDER: QuadrantKey[] = [
  "prioritas",
  "ringan",
  "berat",
  "pertahankan",
];

export type MatrixPoint = {
  agent: TopAgentData;
  /** Skor QA. */
  x: number;
  /** Temuan (jumlah atau per sesi) untuk parameter terpilih. */
  y: number;
  quadrant: QuadrantKey;
};

export type MatrixModel = {
  points: MatrixPoint[];
  xSplit: number;
  ySplit: number;
  xDomain: [number, number];
  yDomain: [number, number];
};

const MATRIX_NUMBER = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

/** Angka sumbu dan rincian matriks (maks. 2 desimal, format Indonesia). */
export function formatMatrixNumber(value: number): string {
  return MATRIX_NUMBER.format(value);
}

/** Parameter dengan temuan terbanyak milik agen, atau `null` bila tidak ada. */
export function topAgentParameter(agent: TopAgentData): string | null {
  const entries = Object.entries(agent.parameterFindings ?? {}).sort(
    (x, y) => y[1] - x[1],
  );
  return entries[0]?.[1] ? entries[0][0] : null;
}

/** Temuan agen untuk satu parameter, atau semua parameter bila `null`. */
export function agentFindings(
  agent: TopAgentData,
  parameter: string | null,
): number {
  if (parameter === null) return agent.defects;
  return agent.parameterFindings?.[parameter] ?? 0;
}

function yValue(
  agent: TopAgentData,
  parameter: string | null,
  mode: MatrixYMode,
): number {
  const findings = agentFindings(agent, parameter);
  if (mode === "count") return findings;
  const sessions = agent.sessions ?? 0;
  return sessions > 0 ? findings / sessions : 0;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Kuadran: kiri bila skor di bawah garis, atas bila temuan di atas garis. */
export function quadrantOf(
  x: number,
  y: number,
  xSplit: number,
  ySplit: number,
): QuadrantKey {
  const left = x < xSplit;
  const top = y > ySplit;
  if (top) return left ? "prioritas" : "ringan";
  return left ? "berat" : "pertahankan";
}

/** Batas atas yang rapi (1, 2, 5 × 10ⁿ) sedikit di atas nilai. */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const exponent = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * exponent >= value) return step * exponent;
  }
  return 10 * exponent;
}

export function buildMatrix(
  agents: TopAgentData[],
  options: { parameter: string | null; mode: MatrixYMode; split: MatrixSplit },
): MatrixModel {
  const raw = agents.map((agent) => ({
    agent,
    x: agent.score,
    y: yValue(agent, options.parameter, options.mode),
  }));
  const xs = raw.map((p) => p.x);
  const ys = raw.map((p) => p.y);
  const xSplit =
    options.split === "median" && xs.length > 0 ? median(xs) : SIDAK_QA_TARGET;
  const ySplit =
    ys.length === 0
      ? 0
      : options.split === "median"
        ? median(ys)
        : ys.reduce((a, b) => a + b, 0) / ys.length;
  const xMin = Math.min(
    Math.floor(Math.min(...xs, xSplit) / 5) * 5,
    xSplit - 5,
  );
  const xMax = Math.max(100, ...xs);
  const yMax = niceCeil(Math.max(...ys, ySplit * 1.6) * 1.05);
  return {
    points: raw.map((p) => ({
      ...p,
      quadrant: quadrantOf(p.x, p.y, xSplit, ySplit),
    })),
    xSplit,
    ySplit,
    xDomain: [xMin, xMax],
    yDomain: [0, yMax],
  };
}

/**
 * Skala 0..1. `equal`: tiap sisi garis tengah memakai setengah ruang dengan
 * skalanya sendiri, jadi keempat kuadran sama besar. Selain itu linear biasa.
 */
export function makeScale(
  domain: [number, number],
  split: number,
  equal: boolean,
): (value: number) => number {
  const [lo, hi] = domain;
  if (!equal) {
    const span = hi - lo || 1;
    return (value) => (value - lo) / span;
  }
  const below = split - lo;
  const above = hi - split;
  return (value) => {
    if (value <= split) return below > 0 ? ((value - lo) / below) * 0.5 : 0;
    return above > 0 ? 0.5 + ((value - split) / above) * 0.5 : 1;
  };
}

/** Angka sumbu rapi di [a, b], kira-kira `count` buah. */
export function niceTicks(a: number, b: number, count: number): number[] {
  if (!(b > a)) return [a];
  const raw = (b - a) / count;
  const exponent = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / exponent;
  const step =
    (fraction < 1.5 ? 1 : fraction < 3.5 ? 2 : fraction < 7.5 ? 5 : 10) *
    exponent;
  const ticks: number[] = [];
  for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9; v += step) {
    ticks.push(Math.round(v * 100) / 100 || 0);
  }
  return ticks;
}

/**
 * Angka sumbu: pada mode `equal`, tiap sisi punya angkanya sendiri dan garis
 * tengah selalu diberi angka; angka yang terlalu dekat garis dibuang.
 */
export function axisTicks(
  domain: [number, number],
  split: number,
  equal: boolean,
  count: number,
): number[] {
  if (!equal) return niceTicks(domain[0], domain[1], count * 2);
  const [lo, hi] = domain;
  const minGapBelow = (split - lo) / 4;
  const minGapAbove = (hi - split) / 3;
  const below = niceTicks(lo, split, count).filter(
    (v) => split - v >= minGapBelow,
  );
  const above = niceTicks(split, hi, count).filter(
    (v) => v - split >= minGapAbove,
  );
  return [...below, Math.round(split * 100) / 100 || 0, ...above];
}

export type LabelBox = { x: number; y: number; w: number; h: number };
export type PlacedLabel = {
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
};

/**
 * Tempatkan nama di sekitar titik (kanan, kiri, atas, bawah, lalu lebih jauh)
 * bila tidak menabrak titik, nama lain, atau `reserved`. Urutan `points` =
 * prioritas penempatan. `force` memaksa nama tertentu tetap tampil: dicari
 * tempat kosong yang lebih jauh dulu, baru boleh menabrak bila tidak ada.
 */
export function placeLabels(
  points: Array<{ id: string; cx: number; cy: number; text: string }>,
  bounds: LabelBox,
  reserved: LabelBox[],
  force: (id: string) => boolean,
  size: { charWidth: number; height: number; gap: number } = {
    charWidth: 6.6,
    height: 14,
    gap: 8,
  },
): Map<string, PlacedLabel> {
  const { charWidth, height: h, gap } = size;
  const dot = gap - 2;
  const boxes: LabelBox[] = [
    ...points.map((p) => ({
      x: p.cx - dot,
      y: p.cy - dot,
      w: dot * 2,
      h: dot * 2,
    })),
    ...reserved,
  ];
  const hit = (b: LabelBox) =>
    boxes.some(
      (o) =>
        b.x < o.x + o.w &&
        b.x + b.w > o.x &&
        b.y < o.y + o.h &&
        b.y + b.h > o.y,
    );
  const inside = (b: LabelBox) =>
    b.x >= bounds.x &&
    b.x + b.w <= bounds.x + bounds.w &&
    b.y >= bounds.y &&
    b.y + b.h <= bounds.y + bounds.h;
  const placed = new Map<string, PlacedLabel>();
  for (const p of points) {
    const w = p.text.length * charWidth + 4;
    const near: Array<[LabelBox, PlacedLabel["anchor"]]> = [
      [{ x: p.cx + gap, y: p.cy - h / 2, w, h }, "start"],
      [{ x: p.cx - gap - w, y: p.cy - h / 2, w, h }, "end"],
      [{ x: p.cx - w / 2, y: p.cy - gap - h, w, h }, "middle"],
      [{ x: p.cx - w / 2, y: p.cy + gap, w, h }, "middle"],
    ];
    let chosen = near.find(([b]) => inside(b) && !hit(b));
    if (!chosen && force(p.id)) {
      // Lebih jauh: geser naik/turun satu sampai empat baris di kanan dan kiri.
      const far: Array<[LabelBox, PlacedLabel["anchor"]]> = [];
      for (let step = 1; step <= 4; step++) {
        for (const dy of [-step * h, step * h]) {
          far.push([{ x: p.cx + gap, y: p.cy - h / 2 + dy, w, h }, "start"]);
          far.push([{ x: p.cx - gap - w, y: p.cy - h / 2 + dy, w, h }, "end"]);
        }
      }
      chosen =
        far.find(([b]) => inside(b) && !hit(b)) ??
        near.find(([b]) => inside(b)) ??
        near[0];
    }
    if (!chosen) continue;
    const [box, anchor] = chosen;
    boxes.push(box);
    placed.set(p.id, {
      x:
        anchor === "start"
          ? box.x
          : anchor === "end"
            ? box.x + w
            : box.x + w / 2,
      y: box.y + h * 0.78,
      anchor,
    });
  }
  return placed;
}
