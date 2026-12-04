import type { AgentReportSlide } from "@trainers/types";
import {
  ACCENT,
  BG,
  BORDER,
  CONTENT,
  CONTENT_BOTTOM,
  GRAY,
  LEFT,
  MUTED,
  PINK,
  TEXT,
  WHITE,
  label,
  type SlideCanvas,
} from "./agentSlideCanvas";

const CALENDAR_COLORS = [GRAY, PINK, "FB9FAE", ACCENT];
const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const center = { align: "center" as const };

export function calendar(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "calendar" }>,
  y: number,
) {
  const monthWidth = 428;
  const gap = (CONTENT - monthWidth) / 2;
  slide.months.forEach((month, index) => {
    const x = LEFT + index * gap;
    label(canvas, month.label, x, y, 260, {
      size: 28,
      bold: true,
      face: "title",
    });
    label(canvas, `${month.total} parameter`, x + 266, y + 3, 162, {
      align: "right",
      color: MUTED,
    });
    WEEKDAYS.forEach((day, i) =>
      label(canvas, day, x + i * 62, y + 42, 56, { ...center, color: MUTED }),
    );
    for (const day of month.days) {
      const position = day.day + month.startOffset - 1;
      const left = x + (position % 7) * 62;
      const top = y + 78 + Math.floor(position / 7) * 50;
      const tone = day.count >= 4 ? 3 : day.count >= 2 ? 2 : day.count;
      canvas.rect(
        left,
        top,
        56,
        44,
        day.future ? WHITE : CALENDAR_COLORS[tone],
        day.future ? BORDER : undefined,
        8,
      );
      label(canvas, String(day.day), left, top + 6, 56, {
        ...center,
        face: "numbers",
        color: tone === 3 && !day.future ? WHITE : TEXT,
      });
    }
  });

  const heading = slide.months.length ? Math.min(y + 392, 695) : y + 18;
  label(canvas, "Temuan per hari", LEFT, heading, 460, {
    size: 36,
    bold: true,
    face: "title",
  });
  if (slide.months.length) {
    const legend = ["0", "1", "2–3", "4–5 parameter per tanggal"];
    [0, 58, 114, 195].forEach((offset, i) => {
      const x = LEFT + CONTENT - 512 + offset;
      canvas.rect(x, heading + 12, 18, 18, CALENDAR_COLORS[i]);
      label(canvas, legend[i], x + 25, heading + 8, i === 3 ? 300 : 56, {
        color: MUTED,
      });
    });
  }
  const width = (CONTENT - 6 * 16) / 7;
  const top = heading + 47;
  slide.weekdays.forEach((day, index) => {
    const x = LEFT + index * (width + 16);
    canvas.rect(
      x,
      top,
      width,
      Math.min(175, CONTENT_BOTTOM - top),
      day.highest ? PINK : WHITE,
      day.highest ? ACCENT : BORDER,
      12,
    );
    label(canvas, day.label, x + 16, top + 16, width - 32, { color: TEXT });
    label(canvas, `${day.parameters} parameter`, x + 16, top + 52, width - 32, {
      size: 28,
      bold: true,
    });
    label(canvas, `${day.tickets} tiket`, x + 16, top + 89, width - 32, {
      size: 28,
      bold: true,
    });
    if (day.highest)
      label(canvas, "Tertinggi", x + 16, top + 128, width - 32, {
        color: ACCENT,
        bold: true,
      });
  });
}

export function matrix(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "matrix" }>,
  y: number,
) {
  const labelW = 440;
  const plot = LEFT + labelW;
  const step = 42;
  const height = Math.min(
    44,
    Math.floor((CONTENT_BOTTOM - y - 72) / slide.rows.length),
  );
  let column = 0;
  const dividers: number[] = [];
  for (const month of slide.months) {
    label(
      canvas,
      month.label,
      plot + column * step,
      y,
      month.columns * step + 6,
      { bold: true, face: "title" },
    );
    column += month.columns;
    if (column < slide.days.length) dividers.push(column);
  }
  slide.days.forEach((day, index) =>
    label(canvas, day, plot + index * step, y + 33, step, {
      ...center,
      color: TEXT,
      face: "numbers",
    }),
  );
  const start = y + 68;
  const width = slide.days.length * step;
  slide.rows.forEach((row, index) => {
    const top = start + index * height;
    if (index % 2 === 0) canvas.rect(plot, top, width, height, GRAY);
    if (index && slide.rows[index - 1].critical && !row.critical)
      canvas.line(plot, top, plot + width, top, MUTED);
    label(canvas, row.label, LEFT, top + (height - 28) / 2, labelW - 12);
    for (const columnIndex of row.columns) {
      const x = plot + columnIndex * step + 10;
      const centerY = top + (height - 22) / 2;
      if (row.critical) canvas.rect(x, centerY, 22, 22, ACCENT, undefined, 4);
      else canvas.circle(x + 1, centerY + 1, 20, TEXT);
    }
  });
  for (const divider of dividers) {
    const x = plot + divider * step;
    canvas.line(x, y, x, start + height * slide.rows.length, MUTED);
  }
  canvas.rect(LEFT, 988, 20, 20, ACCENT, undefined, 4);
  label(canvas, "Parameter Critical", LEFT + 29, 982, 220, { color: MUTED });
  canvas.circle(LEFT + 255, 988, 20, TEXT);
  label(canvas, "Non-Critical", LEFT + 286, 982, 150, { color: MUTED });
}

export function bodyBackground(canvas: SlideCanvas) {
  canvas.rect(0, 0, 1920, 1080, BG);
}
