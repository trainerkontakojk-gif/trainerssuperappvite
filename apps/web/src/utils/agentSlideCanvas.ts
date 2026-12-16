import type { AgentSlideTable, AgentSlideTone } from "@trainers/types";

export const SLIDE_WIDTH = 1920;
export const SLIDE_HEIGHT = 1080;
export const LEFT = 128;
export const CONTENT = 1664;
export const CONTENT_BOTTOM = 920;
export const BG = "FAFAFA";
export const INK = "0A0A0A";
export const TEXT = "404040";
export const MUTED = "707070";
export const BORDER = "E5E5E5";
export const WHITE = "FFFFFF";
export const GRAY = "F0F0EF";
export const NEUTRAL = "A3A3A3";
export const ACCENT = "E11D48";
export const PINK = "FDE2E6";

export const barColor: Record<AgentSlideTone, string> = {
  good: "10B981",
  warning: "F59E0B",
  bad: "EF4444",
  open: "9DE4D0",
  muted: NEUTRAL,
};
const textColor: Record<AgentSlideTone, string> = {
  good: "047857",
  warning: "92400E",
  bad: "B91C1C",
  open: "047857",
  muted: MUTED,
};

export interface SlideTextStyle {
  size: number;
  color: string;
  bold?: boolean;
  align?: "left" | "center" | "right";
  face?: "title" | "numbers";
  vertical?: boolean;
}

export interface SlideTableRow {
  height: number;
  cells: { lines: string[]; style: SlideTextStyle; fill: string }[];
}

export interface SlideCanvas {
  measure(value: string, style: SlideTextStyle): number;
  text(
    lines: string[],
    x: number,
    y: number,
    width: number,
    style: SlideTextStyle,
  ): void;
  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    stroke?: string,
    radius?: number,
  ): void;
  circle(x: number, y: number, diam: number, fill: string): void;
  line(
    x: number,
    y: number,
    x2: number,
    y2: number,
    stroke: string,
    dash?: boolean,
  ): void;
  image(data: string, x: number, y: number, w: number, h: number): void;
  table(rows: SlideTableRow[], x: number, y: number, widths: number[]): void;
}

export const leading = (size: number) => size * 1.18;

function fitLines(
  canvas: SlideCanvas,
  text: string,
  width: number,
  style: SlideTextStyle,
  limit: number,
): string[] {
  const fits = (line: string) => canvas.measure(line, style) <= width;
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && !fits(`${line} ${word}`)) {
        lines.push(line);
        line = "";
      }
      if (fits(word)) {
        line = line ? `${line} ${word}` : word;
      } else {
        for (const char of word) {
          if (line && !fits(line + char)) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
      }
    }
    lines.push(line);
  }
  if (lines.length > limit) {
    let last = lines[limit - 1].trimEnd();
    while (last && !fits(last + "…")) last = last.slice(0, -1);
    return [...lines.slice(0, limit - 1), last + "…"];
  }
  return lines;
}

export function label(
  canvas: SlideCanvas,
  value: string,
  x: number,
  y: number,
  width: number,
  style: Partial<SlideTextStyle> = {},
  maxLines = 1,
): number {
  const resolved = { size: 24, color: INK, ...style };
  const lines = fitLines(canvas, value, width, resolved, maxLines);
  canvas.text(lines, x, y, width, resolved);
  return y + lines.length * leading(resolved.size);
}

/** Label vertikal satu baris (diputar 90° berlawanan arah jarum jam, berpusat di `(cx, cy)`). */
export function verticalLabel(
  canvas: SlideCanvas,
  value: string,
  cx: number,
  cy: number,
  length: number,
  style: Partial<SlideTextStyle> = {},
): void {
  const resolved: SlideTextStyle = {
    size: 24,
    color: INK,
    align: "center",
    ...style,
    vertical: true,
  };
  const h = leading(resolved.size);
  const lines = fitLines(canvas, value, length, resolved, 1);
  canvas.text(lines, cx - length / 2, cy - h / 2, length, resolved);
}

const CELL_PADDING = 9;
export const CELL_INSET = CELL_PADDING;

export function dataTable(
  canvas: SlideCanvas,
  table: AgentSlideTable,
  x: number,
  y: number,
  fractions: number[],
  width: number,
  options: {
    minRow: number;
    bottom?: number;
    rightColumns?: number[];
    highlight?: string;
  },
): void {
  if (!table.rows.length) {
    label(canvas, "Belum ada data pada periode ini.", x, y, width, {
      color: MUTED,
    });
    return;
  }
  const widths = fractions.map((fraction) => fraction * width);
  const bottom = options.bottom ?? CONTENT_BOTTOM;
  const rows = [table.headers, ...table.rows];
  const minRow = Math.min(options.minRow, (bottom - y) / rows.length);
  const makeRows = (maxLines: number) =>
    rows.map((row, rowIndex): SlideTableRow => {
      const header = rowIndex === 0;
      const fill =
        header || rowIndex - 1 === table.highlightRow
          ? header
            ? GRAY
            : (options.highlight ?? GRAY)
          : BG;
      const cells = row.map((cell, index) => {
        const style: SlideTextStyle = {
          size: 24,
          color: typeof cell === "string" ? INK : textColor[cell.tone],
          bold: header,
          align: options.rightColumns?.includes(index) ? "right" : "left",
        };
        const lines = fitLines(
          canvas,
          typeof cell === "string" ? cell : cell.text,
          widths[index] - CELL_PADDING * 2,
          style,
          header ? 3 : maxLines,
        );
        return { lines, style, fill };
      });
      const height = Math.max(
        minRow,
        ...cells.map(
          (cell) => leading(cell.style.size) * cell.lines.length + 6,
        ),
      );
      return { cells, height };
    });
  let maxLines = 4;
  let shaped = makeRows(maxLines);
  while (
    maxLines > 1 &&
    shaped.reduce((sum, row) => sum + row.height, y) > bottom
  ) {
    shaped = makeRows(--maxLines);
  }
  canvas.table(shaped, x, y, widths);
}
