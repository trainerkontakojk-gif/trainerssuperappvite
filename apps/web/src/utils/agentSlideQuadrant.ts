/**
 * Slide "Posisi di matriks kuadran" pada unduhan slide detail agen SIDAK
 * (plans/markdown/sidak-agent-slide-quadrant.md). Sama dengan tab Matriks
 * dengan pengaturan bawaan: semua parameter, jumlah temuan, garis target QA
 * dan rata-rata temuan tim, kuadran sama besar. Agen lain tanpa nama.
 */

import type { AgentReportSlide, TopAgentData } from "@trainers/types";
import {
  DEFAULT_MATRIX_SETTINGS,
  QUADRANT_ORDER,
  QUADRANT_TITLES,
  axisTicks,
  buildMatrix,
  makeScale,
  type QuadrantKey,
} from "../components/sidak/agent-quadrant";
import {
  BORDER,
  CONTENT,
  INK,
  LEFT,
  MUTED,
  TEXT,
  WHITE,
  label,
  verticalLabel,
  type SlideCanvas,
} from "./agentSlideCanvas";

export type QuadrantSlide = Extract<AgentReportSlide, { kind: "quadrant" }>;

/** Warna kuadran di file unduhan (Ranking dan detail agen). */
export const QUADRANT_SLIDE_COLOR: Record<
  QuadrantKey,
  { dot: string; fill: string; faint: string }
> = {
  prioritas: { dot: "BE123C", fill: "FFF1F2", faint: "EC97A9" },
  ringan: { dot: "B45309", fill: "FFFBEB", faint: "E2B07E" },
  berat: { dot: "1D4ED8", fill: "EFF6FF", faint: "9DB3EE" },
  pertahankan: { dot: "047857", fill: "ECFDF5", faint: "86C9AF" },
};

const MEANING: Record<QuadrantKey, string> = {
  prioritas: "Skor QA di bawah target dan temuan di atas rata-rata tim.",
  ringan: "Skor QA sudah memenuhi target, tetapi temuan di atas rata-rata tim.",
  berat: "Temuan tidak di atas rata-rata tim, tetapi skor QA di bawah target.",
  pertahankan:
    "Skor QA memenuhi target dan temuan tidak di atas rata-rata tim.",
};

const NUMBER = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const ONE_DECIMAL = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

function matrixOf(slide: QuadrantSlide) {
  const agents: TopAgentData[] = slide.agents.map((agent) => ({
    agentId: agent.agentId,
    nama: "",
    batch: "",
    defects: agent.defects,
    score: agent.score,
    hasCritical: false,
  }));
  const model = buildMatrix(agents, {
    parameter: null,
    mode: "count",
    split: DEFAULT_MATRIX_SETTINGS.split,
  });
  const own = model.points.find((p) => p.agent.agentId === slide.agentId);
  return { model, own };
}

/**
 * Slide kuadran dari Ranking tim, atau `null` bila agen tidak punya titik
 * (tidak ada audit di tim itu pada jendela laporan).
 */
export function buildQuadrantSlide(
  rankings: TopAgentData[],
  agentId: string,
  agentName: string,
  team: string,
): QuadrantSlide | null {
  const slide: QuadrantSlide = {
    kind: "quadrant",
    title: "Posisi di matriks kuadran",
    agentId,
    team,
    agents: rankings.map(({ agentId: id, score, defects }) => ({
      agentId: id,
      score,
      defects,
    })),
    notes: "",
  };
  const { model, own } = matrixOf(slide);
  if (!own) return null;
  const firstName = agentName.trim().split(/\s+/)[0] || agentName;
  const others = model.points.length - 1;
  return {
    ...slide,
    lede: `${firstName} ada di ${QUADRANT_TITLES[own.quadrant]}, dibanding ${others} agen lain di ${team} · semua parameter`,
    footer: `Agen lain tanpa nama · garis tengah: target QA ${NUMBER.format(model.xSplit)} dan rata-rata temuan tim ${ONE_DECIMAL.format(model.ySplit)}`,
    notes: `Matriks ini sama dengan tab Matriks di detail agen: sumbu mendatar skor QA, sumbu tegak jumlah temuan semua parameter, dibanding ${others} agen lain di ${team} pada periode laporan ini. ${MEANING[own.quadrant]}`,
  };
}

export function quadrant(
  canvas: SlideCanvas,
  slide: QuadrantSlide,
  y: number,
  name: string,
) {
  const { model, own } = matrixOf(slide);
  if (!own) return;
  const equal = DEFAULT_MATRIX_SETTINGS.equal;
  const plot = { x: LEFT + 70, y: y + 20, w: 960, h: 860 - y };
  const fx = makeScale(model.xDomain, model.xSplit, equal);
  const fy = makeScale(model.yDomain, model.ySplit, equal);
  const X = (v: number) => plot.x + fx(v) * plot.w;
  const Y = (v: number) => plot.y + plot.h - fy(v) * plot.h;
  const px = X(model.xSplit);
  const py = Y(model.ySplit);
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;

  const fills: Array<[QuadrantKey, number, number, number, number]> = [
    ["prioritas", plot.x, plot.y, px - plot.x, py - plot.y],
    ["ringan", px, plot.y, right - px, py - plot.y],
    ["berat", plot.x, py, px - plot.x, bottom - py],
    ["pertahankan", px, py, right - px, bottom - py],
  ];
  for (const [key, x, top, w, h] of fills) {
    if (w > 0 && h > 0)
      canvas.rect(x, top, w, h, QUADRANT_SLIDE_COLOR[key].fill);
  }
  canvas.line(plot.x, plot.y, right, plot.y, BORDER);
  canvas.line(plot.x, bottom, right, bottom, BORDER);
  canvas.line(plot.x, plot.y, plot.x, bottom, BORDER);
  canvas.line(right, plot.y, right, bottom, BORDER);
  for (const v of axisTicks(model.xDomain, model.xSplit, equal, 3)) {
    label(canvas, NUMBER.format(v), X(v) - 50, bottom + 10, 100, {
      size: 20,
      color: MUTED,
      align: "center",
    });
  }
  for (const v of axisTicks(model.yDomain, model.ySplit, equal, 3)) {
    label(canvas, NUMBER.format(v), plot.x - 70, Y(v) - 12, 60, {
      size: 20,
      color: MUTED,
      align: "right",
    });
  }
  canvas.line(px, plot.y, px, bottom, TEXT, true);
  canvas.line(plot.x, py, right, py, TEXT, true);
  verticalLabel(
    canvas,
    "Jumlah temuan -> lebih banyak",
    86,
    plot.y + plot.h / 2,
    plot.h,
    { size: 22, color: TEXT },
  );
  label(
    canvas,
    "Skor QA, makin ke kanan makin tinggi",
    plot.x,
    bottom + 42,
    plot.w,
    { size: 22, color: TEXT, align: "center" },
  );
  const corner: Array<[QuadrantKey, number, number, "left" | "right"]> = [
    ["prioritas", plot.x + 14, plot.y + 10, "left"],
    ["ringan", right - 314, plot.y + 10, "right"],
    ["berat", plot.x + 14, bottom - 38, "left"],
    ["pertahankan", right - 314, bottom - 38, "right"],
  ];
  for (const [key, x, top, align] of corner) {
    label(canvas, QUADRANT_TITLES[key], x, top, 300, {
      size: 22,
      bold: true,
      color: QUADRANT_SLIDE_COLOR[key].dot,
      align,
    });
  }

  // Titik dengan nilai sama persis digeser sedikit supaya tetap terlihat.
  const seen = new Map<string, number>();
  for (const p of model.points) {
    if (p === own) continue;
    let cx = X(p.x);
    const cy = Y(p.y);
    const key = `${Math.round(cx)},${Math.round(cy)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) cx += (n % 2 ? 1 : -1) * 8 * Math.ceil((n - 1) / 2);
    canvas.circle(cx - 8, cy - 8, 16, QUADRANT_SLIDE_COLOR[p.quadrant].faint);
  }
  const ox = X(own.x);
  const oy = Y(own.y);
  canvas.circle(ox - 22, oy - 22, 44, INK);
  canvas.circle(ox - 17, oy - 17, 34, QUADRANT_SLIDE_COLOR[own.quadrant].dot);
  const tagStyle = { size: 24, bold: true, color: WHITE };
  const tagW = Math.min(canvas.measure(name, tagStyle) + 32, 420);
  const tagX = ox + 34 + tagW <= right ? ox + 34 : ox - 34 - tagW;
  const tagY = Math.min(Math.max(oy - 23, plot.y + 4), bottom - 50);
  canvas.rect(tagX, tagY, tagW, 46, INK, undefined, 8);
  label(canvas, name, tagX + 16, tagY + 8, tagW - 32, tagStyle);

  // Panel kanan: kuadran, angka agen, dan sebaran tim.
  const panelX = right + 90;
  const panelW = LEFT + CONTENT - panelX;
  const color = QUADRANT_SLIDE_COLOR[own.quadrant].dot;
  let top = plot.y;
  label(canvas, "Kuadran", panelX, top, panelW, { size: 22, color: MUTED });
  top += 40;
  canvas.circle(panelX, top + 12, 26, color);
  top = label(
    canvas,
    QUADRANT_TITLES[own.quadrant],
    panelX + 40,
    top,
    panelW - 40,
    {
      size: 38,
      bold: true,
      color,
    },
  );
  top =
    label(
      canvas,
      MEANING[own.quadrant],
      panelX,
      top + 10,
      panelW,
      {
        size: 24,
        color: TEXT,
      },
      3,
    ) + 28;
  canvas.line(panelX, top, panelX + panelW, top, BORDER);
  top += 26;

  const scoreGap = own.x - model.xSplit;
  const findingGap = own.y - model.ySplit;
  const stat = (title: string, value: string, detail: string, bad: boolean) => {
    label(canvas, title, panelX, top + 8, panelW - 200, {
      size: 24,
      color: TEXT,
    });
    label(canvas, value, panelX + panelW - 200, top, 200, {
      size: 36,
      bold: true,
      color: bad ? QUADRANT_SLIDE_COLOR.prioritas.dot : INK,
      align: "right",
      face: "numbers",
    });
    label(canvas, detail, panelX, top + 50, panelW, {
      size: 21,
      color: MUTED,
      align: "right",
    });
    top += 100;
  };
  stat(
    "Skor QA",
    NUMBER.format(own.x),
    `target ${NUMBER.format(model.xSplit)} · ${
      scoreGap < 0
        ? `kurang ${NUMBER.format(-scoreGap)} poin`
        : scoreGap > 0
          ? `lebih ${NUMBER.format(scoreGap)} poin`
          : "tepat di target"
    }`,
    scoreGap < 0,
  );
  stat(
    "Jumlah temuan",
    NUMBER.format(own.y),
    `rata-rata tim ${ONE_DECIMAL.format(model.ySplit)} · ${
      findingGap > 0
        ? `lebih ${ONE_DECIMAL.format(findingGap)}`
        : findingGap < 0
          ? `kurang ${ONE_DECIMAL.format(-findingGap)}`
          : "sama dengan rata-rata"
    }`,
    findingGap > 0,
  );
  canvas.line(panelX, top, panelX + panelW, top, BORDER);
  top += 26;
  label(
    canvas,
    `Sebaran tim (${model.points.length} agen)`,
    panelX,
    top,
    panelW,
    { size: 22, color: MUTED },
  );
  top += 44;
  for (const key of QUADRANT_ORDER) {
    const mine = key === own.quadrant;
    const count = model.points.filter((p) => p.quadrant === key).length;
    const style = { size: 24, bold: mine, color: mine ? INK : TEXT };
    canvas.circle(panelX, top + 6, 18, QUADRANT_SLIDE_COLOR[key].dot);
    label(canvas, QUADRANT_TITLES[key], panelX + 30, top, panelW - 160, style);
    label(canvas, `${count} agen`, panelX + panelW - 130, top, 130, {
      ...style,
      align: "right",
    });
    top += 40;
  }
}
