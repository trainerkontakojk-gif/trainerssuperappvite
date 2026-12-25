/**
 * Slide unduhan Ranking SIDAK (PowerPoint dan PDF 16:9): satu slide matriks
 * agen, lalu bila diminta tabel ranking 14 agen per slide. Digambar lewat
 * `SlideCanvas` yang sama dengan slide laporan agen, jadi PowerPoint tetap
 * bisa diedit dan PDF bisa dicari.
 */

import type { SidakRankingParameter, TopAgentData } from "@trainers/types";
import {
  QUADRANT_ORDER,
  QUADRANT_TITLES,
  activeMatrixParameter,
  axisTicks,
  buildMatrix,
  makeScale,
  placeLabels,
  shortAgentName,
  type MatrixPoint,
  type MatrixSettings,
  type QuadrantKey,
} from "../components/sidak/agent-quadrant";
import {
  BG,
  BORDER,
  CONTENT,
  INK,
  LEFT,
  MUTED,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  TEXT,
  dataTable,
  label,
  verticalLabel,
  type SlideCanvas,
} from "./agentSlideCanvas";
import { QUADRANT_SLIDE_COLOR } from "./agentSlideQuadrant";
import {
  isNameSort,
  rankChangeLabel,
  rankingSortSentence,
  type RankingSort,
} from "./sidakRanking";
import { formatSidakScore, sidakScoreTone } from "./sidakScoreStatus";

export type RankingSlidesInput = {
  agents: TopAgentData[];
  /** Urutan tabel di layar; `rank` tiap agen sudah mengikutinya. */
  sort: RankingSort;
  parameters: SidakRankingParameter[];
  settings: MatrixSettings;
  /** Mis. "Call · Semua tim · Jan–Nov 2026". */
  scopeLabel: string;
  includeTable: boolean;
};

export const TABLE_ROWS_PER_SLIDE = 14;

const QUADRANT_COLOR = QUADRANT_SLIDE_COLOR;

const NUMBER = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

function header(canvas: SlideCanvas, title: string, lede: string) {
  canvas.rect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT, BG);
  label(canvas, title, LEFT, 96, CONTENT, {
    size: 56,
    bold: true,
    face: "title",
  });
  label(canvas, lede, LEFT, 172, CONTENT, { size: 28, color: TEXT });
  canvas.line(LEFT, 230, LEFT + CONTENT, 230, INK);
}

function footer(
  canvas: SlideCanvas,
  scope: string,
  page: number,
  pages: number,
) {
  canvas.line(LEFT, 965, LEFT + CONTENT, 965, BORDER);
  label(canvas, `Ranking SIDAK · ${scope}`, LEFT, 982, CONTENT - 200, {
    size: 22,
    color: MUTED,
  });
  label(canvas, `${page} dari ${pages}`, LEFT + CONTENT - 200, 982, 200, {
    size: 22,
    color: MUTED,
    align: "right",
  });
}

function matrixSlide(
  canvas: SlideCanvas,
  input: RankingSlidesInput,
  { parameter, model }: ReturnType<typeof matrixData>,
  pages: number,
) {
  const { mode, split, equal } = input.settings;
  const yName = mode === "count" ? "Jumlah temuan" : "Temuan per sesi audit";
  const prioritas = model.points.filter(
    (p) => p.quadrant === "prioritas",
  ).length;
  header(
    canvas,
    "Matriks agen: skor QA dan temuan",
    `${prioritas} dari ${model.points.length} agen masuk Prioritas coaching · ${
      parameter ?? "Semua parameter"
    } · ${yName.toLocaleLowerCase("id")}`,
  );

  const plot = { x: LEFT + 70, y: 300, w: 1000, h: 570 };
  const fx = makeScale(model.xDomain, model.xSplit, equal);
  const fy = makeScale(model.yDomain, model.ySplit, equal);
  const X = (v: number) => plot.x + fx(v) * plot.w;
  const Y = (v: number) => plot.y + plot.h - fy(v) * plot.h;
  const px = X(model.xSplit);
  const py = Y(model.ySplit);

  label(
    canvas,
    `Garis ${yName.toLocaleLowerCase("id")}: ${
      split === "median" ? "median" : "rata-rata"
    } ${NUMBER.format(Math.round(model.ySplit * 10) / 10)}`,
    LEFT,
    252,
    plot.x + plot.w - LEFT,
    { size: 22, color: TEXT },
  );
  verticalLabel(
    canvas,
    `${yName} -> lebih banyak`,
    86,
    plot.y + plot.h / 2,
    plot.h,
    { size: 22, color: TEXT },
  );
  const fills: Array<[QuadrantKey, number, number, number, number]> = [
    ["prioritas", plot.x, plot.y, px - plot.x, py - plot.y],
    ["ringan", px, plot.y, plot.x + plot.w - px, py - plot.y],
    ["berat", plot.x, py, px - plot.x, plot.y + plot.h - py],
    ["pertahankan", px, py, plot.x + plot.w - px, plot.y + plot.h - py],
  ];
  for (const [key, x, y, w, h] of fills) {
    if (w > 0 && h > 0) canvas.rect(x, y, w, h, QUADRANT_COLOR[key].fill);
  }
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;
  canvas.line(plot.x, plot.y, right, plot.y, BORDER);
  canvas.line(plot.x, bottom, right, bottom, BORDER);
  canvas.line(plot.x, plot.y, plot.x, bottom, BORDER);
  canvas.line(right, plot.y, right, bottom, BORDER);
  for (const v of axisTicks(model.xDomain, model.xSplit, equal, 3)) {
    label(canvas, NUMBER.format(v), X(v) - 50, plot.y + plot.h + 10, 100, {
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
  canvas.line(px, plot.y, px, plot.y + plot.h, TEXT, true);
  canvas.line(plot.x, py, plot.x + plot.w, py, TEXT, true);
  label(
    canvas,
    `Skor QA, makin ke kanan makin tinggi · garis: ${
      split === "median" ? "median" : "target"
    } ${formatSidakScore(model.xSplit)}`,
    plot.x,
    plot.y + plot.h + 42,
    plot.w,
    { size: 22, color: TEXT, align: "center" },
  );
  const corner: Array<[QuadrantKey, number, number, "left" | "right"]> = [
    ["prioritas", plot.x + 14, plot.y + 10, "left"],
    ["ringan", plot.x + plot.w - 314, plot.y + 10, "right"],
    ["berat", plot.x + 14, plot.y + plot.h - 38, "left"],
    ["pertahankan", plot.x + plot.w - 314, plot.y + plot.h - 38, "right"],
  ];
  for (const [key, x, y, align] of corner) {
    label(canvas, QUADRANT_TITLES[key], x, y, 300, {
      size: 22,
      bold: true,
      color: QUADRANT_COLOR[key].dot,
      align,
    });
  }

  // Titik dengan nilai sama persis digeser sedikit supaya tetap terlihat.
  const seen = new Map<string, number>();
  const dots = model.points.map((p) => {
    let cx = X(p.x);
    const cy = Y(p.y);
    const key = `${Math.round(cx)},${Math.round(cy)}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) cx += (n % 2 ? 1 : -1) * 9 * Math.ceil((n - 1) / 2);
    return { ...p, cx, cy };
  });
  for (const d of dots) {
    canvas.circle(d.cx - 9, d.cy - 9, 18, QUADRANT_COLOR[d.quadrant].dot);
  }
  // Semua nama wajib tampil di file: setiap nama dipaksa.
  const labelSize = 20;
  const placed = placeLabels(
    [...dots]
      .sort(
        (a, b) =>
          Number(b.quadrant === "prioritas") -
            Number(a.quadrant === "prioritas") || b.y - a.y,
      )
      .map((d) => ({
        id: d.agent.agentId,
        cx: d.cx,
        cy: d.cy,
        text: shortAgentName(d.agent.nama),
      })),
    plot,
    corner.map(([, x, y]) => ({ x, y, w: 300, h: 30 })),
    () => true,
    { charWidth: 11, height: 26, gap: 14 },
  );
  for (const d of dots) {
    const at = placed.get(d.agent.agentId);
    if (!at) continue;
    const text = shortAgentName(d.agent.nama);
    const width = canvas.measure(text, { size: labelSize, color: INK });
    const left =
      at.anchor === "start"
        ? at.x
        : at.anchor === "end"
          ? at.x - width
          : at.x - width / 2;
    label(canvas, text, left, at.y - labelSize * 0.82, width + 4, {
      size: labelSize,
      color: INK,
    });
  }

  // Daftar nama per kuadran di kanan grafik. Bila tidak muat, kolom kanan
  // hanya berisi jumlah dan nama lengkap pindah ke slide berikutnya.
  const listX = plot.x + plot.w + 70;
  const listW = LEFT + CONTENT - listX;
  const lists = quadrantLists(model.points);
  const fit = sideListFit(lists);
  let top = plot.y - 20;
  for (const key of QUADRANT_ORDER) {
    const list = lists[key];
    canvas.circle(listX, top + 8, 16, QUADRANT_COLOR[key].dot);
    label(canvas, QUADRANT_TITLES[key], listX + 26, top, listW - 150, {
      size: 26,
      bold: true,
    });
    label(canvas, `${list.length} agen`, listX + listW - 150, top + 2, 150, {
      size: 22,
      color: MUTED,
      align: "right",
    });
    if (!fit) {
      top += SIDE_SUMMARY_BLOCK;
      continue;
    }
    const colW = (listW - 26) / 2;
    list.forEach((p, i) => {
      label(
        canvas,
        p.agent.nama,
        listX + 26 + (i % 2) * colW,
        top + SIDE_HEAD + Math.floor(i / 2) * fit.rowH,
        colW - 12,
        { size: fit.size, color: TEXT },
      );
    });
    if (list.length === 0) {
      label(canvas, "Tidak ada agen.", listX + 26, top + SIDE_HEAD, listW - 26, {
        size: fit.size,
        color: MUTED,
      });
    }
    top += sideBlockHeight(list.length, fit.rowH);
  }
  if (!fit) {
    label(
      canvas,
      "Nama lengkap setiap kuadran ada di slide berikutnya.",
      listX,
      top + 10,
      listW,
      { size: 22, color: TEXT },
      3,
    );
  }
  footer(canvas, input.scopeLabel, 1, pages);
}

type QuadrantLists = Record<QuadrantKey, MatrixPoint[]>;

function quadrantLists(points: MatrixPoint[]): QuadrantLists {
  const lists = {} as QuadrantLists;
  for (const key of QUADRANT_ORDER) {
    lists[key] = points
      .filter((p) => p.quadrant === key)
      .sort((a, b) =>
        key === "prioritas" || key === "ringan" ? b.y - a.y : a.x - b.x,
      );
  }
  return lists;
}

const SIDE_HEAD = 40;
const SIDE_GAP = 18;
const SIDE_SUMMARY_BLOCK = 60;
const SIDE_HEIGHT = 630;
const SIDE_FITS = [
  { size: 20, rowH: 28 },
  { size: 17, rowH: 23 },
] as const;

function sideBlockHeight(count: number, rowH: number) {
  return SIDE_HEAD + Math.max(1, Math.ceil(count / 2)) * rowH + SIDE_GAP;
}

/** Ukuran huruf terbesar yang memuat semua nama di kolom kanan, atau null. */
function sideListFit(lists: QuadrantLists) {
  return (
    SIDE_FITS.find(
      (fit) =>
        QUADRANT_ORDER.reduce(
          (sum, key) => sum + sideBlockHeight(lists[key].length, fit.rowH),
          0,
        ) <= SIDE_HEIGHT,
    ) ?? null
  );
}

// Slide "Nama agen per kuadran": 4 kolom, daftar mengalir antarkolom.
const NAME_COLUMNS = 4;
const NAME_COL_GAP = 40;
const NAME_ROW = 30;
const NAME_TOP = 270;
const NAME_ROWS = Math.floor((945 - NAME_TOP) / NAME_ROW);

type NameRow = { key: QuadrantKey; text: string; heading: boolean };

function nameRows(lists: QuadrantLists): NameRow[][] {
  const columns: NameRow[][] = [];
  let column: NameRow[] = [];
  const push = (row: NameRow) => {
    if (column.length === NAME_ROWS) {
      columns.push(column);
      column = [];
    }
    column.push(row);
  };
  for (const key of QUADRANT_ORDER) {
    const list = lists[key];
    if (list.length === 0) continue;
    // Judul tidak dibiarkan sendirian di dasar kolom.
    if (column.length >= NAME_ROWS - 1) {
      columns.push(column);
      column = [];
    }
    push({
      key,
      text: `${QUADRANT_TITLES[key]} · ${list.length}`,
      heading: true,
    });
    list.forEach((p, i) => {
      if (column.length === NAME_ROWS) {
        columns.push(column);
        column = [
          {
            key,
            text: `${QUADRANT_TITLES[key]} (lanjutan)`,
            heading: true,
          },
        ];
      }
      column.push({ key, text: `${i + 1}. ${p.agent.nama}`, heading: false });
    });
  }
  if (column.length) columns.push(column);
  return columns;
}

function nameSlide(
  canvas: SlideCanvas,
  columns: NameRow[][],
  scope: string,
  page: number,
  pages: number,
) {
  header(
    canvas,
    "Nama agen per kuadran",
    "Urutan di Prioritas coaching dan Kurangi Temuan: temuan terbanyak dulu · lainnya: skor terendah dulu",
  );
  const colW = (CONTENT - NAME_COL_GAP * (NAME_COLUMNS - 1)) / NAME_COLUMNS;
  columns.forEach((rows, c) => {
    const x = LEFT + c * (colW + NAME_COL_GAP);
    rows.forEach((row, r) => {
      const y = NAME_TOP + r * NAME_ROW;
      if (row.heading) {
        canvas.circle(x, y + 7, 14, QUADRANT_COLOR[row.key].dot);
        label(canvas, row.text, x + 24, y, colW - 24, {
          size: 20,
          bold: true,
        });
      } else {
        label(canvas, row.text, x + 24, y, colW - 24, {
          size: 20,
          color: TEXT,
        });
      }
    });
  });
  footer(canvas, scope, page, pages);
}

function matrixData(input: RankingSlidesInput) {
  const parameter = activeMatrixParameter(input.settings, input.parameters);
  const { mode, split } = input.settings;
  const model = buildMatrix(input.agents, { parameter, mode, split });
  const lists = quadrantLists(model.points);
  const nameColumns = sideListFit(lists) ? [] : nameRows(lists);
  return {
    parameter,
    model,
    namePages: Math.ceil(nameColumns.length / NAME_COLUMNS),
    nameColumns,
  };
}

/** Jumlah slide file; dipakai juga oleh pop up unduhan. */
export function rankingSlideCount(input: RankingSlidesInput) {
  const matrix = 1 + matrixData(input).namePages;
  const table = Math.ceil(input.agents.length / TABLE_ROWS_PER_SLIDE);
  return { matrix, table };
}

function tableSlide(
  canvas: SlideCanvas,
  agents: TopAgentData[],
  sort: RankingSort,
  scope: string,
  page: number,
  pages: number,
) {
  header(
    canvas,
    "Ranking agen",
    rankingSortSentence(sort),
  );
  const tone = { ok: "good", warn: "warning", bad: "bad" } as const;
  dataTable(
    canvas,
    {
      headers: [
        "Peringkat",
        "Agen",
        "Tim",
        "Temuan",
        "Kritikal",
        "Skor QA",
        "Perubahan posisi",
      ],
      rows: agents.map((a) => [
        a.rank !== undefined ? String(a.rank) : "–",
        a.nama,
        [a.tim?.trim(), a.batch?.trim()].filter(Boolean).join(" · ") || "–",
        String(a.defects),
        String(a.criticalFindings ?? 0),
        {
          text: `${formatSidakScore(a.score)}%`,
          tone: tone[sidakScoreTone(a.score)],
        },
        isNameSort(sort) ? "–" : rankChangeLabel(a.rankChange),
      ]),
    },
    LEFT,
    262,
    [0.09, 0.27, 0.2, 0.09, 0.09, 0.1, 0.16],
    CONTENT,
    { minRow: 46, bottom: 945, rightColumns: [3, 4, 5] },
  );
  footer(canvas, scope, page, pages);
}

/** Gambar semua slide; `newSlide` dipanggil sekali per slide, berurutan. */
export function layOutRankingSlides(
  input: RankingSlidesInput,
  newSlide: () => SlideCanvas,
): number {
  const ranked = [...input.agents].sort(
    (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity),
  );
  const matrix = matrixData(input);
  const tablePages = input.includeTable
    ? Math.ceil(ranked.length / TABLE_ROWS_PER_SLIDE)
    : 0;
  const pages = 1 + matrix.namePages + tablePages;
  matrixSlide(newSlide(), input, matrix, pages);
  for (let i = 0; i < matrix.namePages; i++) {
    nameSlide(
      newSlide(),
      matrix.nameColumns.slice(i * NAME_COLUMNS, (i + 1) * NAME_COLUMNS),
      input.scopeLabel,
      i + 2,
      pages,
    );
  }
  for (let i = 0; i < tablePages; i++) {
    tableSlide(
      newSlide(),
      ranked.slice(i * TABLE_ROWS_PER_SLIDE, (i + 1) * TABLE_ROWS_PER_SLIDE),
      input.sort,
      input.scopeLabel,
      i + 2 + matrix.namePages,
      pages,
    );
  }
  return pages;
}

export async function generateRankingPptx(
  input: RankingSlidesInput,
): Promise<ArrayBuffer> {
  const [{ default: PptxGen }, { makePptxCanvas, slideInches }] =
    await Promise.all([import("pptxgenjs"), import("./agentSlidePptx")]);
  const pptx = new PptxGen();
  pptx.defineLayout({
    name: "SIDAK 16:9",
    width: slideInches(SLIDE_WIDTH),
    height: slideInches(SLIDE_HEIGHT),
  });
  pptx.layout = "SIDAK 16:9";
  pptx.title = "SIDAK · Ranking agen";
  layOutRankingSlides(input, () =>
    makePptxCanvas(pptx.addSlide(), pptx.ShapeType),
  );
  const file = await pptx.write({
    outputType: "arraybuffer",
    compression: true,
  });
  if (!(file instanceof ArrayBuffer))
    throw new Error("File PowerPoint tidak dapat dibuat.");
  return file;
}

export async function generateRankingPdf(
  input: RankingSlidesInput,
): Promise<ArrayBuffer> {
  const [{ jsPDF }, { makePdfCanvas }] = await Promise.all([
    import("jspdf"),
    import("./agentSlidePdf"),
  ]);
  const format = [SLIDE_WIDTH / 2, SLIDE_HEIGHT / 2];
  const doc = new jsPDF({
    unit: "pt",
    format,
    orientation: "landscape",
    compress: true,
    putOnlyUsedFonts: true,
  });
  doc.setLineWidth(0.55);
  doc.setProperties({ title: "SIDAK · Ranking agen" });
  const canvas = makePdfCanvas(doc);
  let first = true;
  layOutRankingSlides(input, () => {
    if (!first) doc.addPage(format, "landscape");
    first = false;
    return canvas;
  });
  return doc.output("arraybuffer");
}
