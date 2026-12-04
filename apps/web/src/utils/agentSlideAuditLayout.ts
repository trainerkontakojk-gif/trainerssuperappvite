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

/** Warna tingkat 0–4, sama dengan skala heatmap SIDAK (tema terang). */
const HEAT_COLORS = [GRAY, "FECDD3", "FB7185", ACCENT, "9F1239"];
const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const center = { align: "center" as const };
const CARD_HEIGHT = 175;

export function calendar(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "calendar" }>,
  y: number,
) {
  // Kisi kontribusi: kolom = minggu, baris = Senin–Minggu, tanpa jeda bulan.
  const gridX = LEFT + 72;
  const gridTop = y + 40;
  const headingGap = 36;
  // Kotak terbesar yang masih menyisakan ruang judul dan kartu per hari.
  const maxPitch =
    (CONTENT_BOTTOM - CARD_HEIGHT - 47 - headingGap - gridTop) / 7;
  const pitch = Math.min(
    maxPitch,
    (LEFT + CONTENT - gridX) / Math.max(slide.weeks, 1),
  );
  const cell = pitch - Math.max(3, pitch * 0.12);
  for (const month of slide.months) {
    label(canvas, month.label, gridX + month.column * pitch, y, 4 * pitch, {
      color: MUTED,
    });
  }
  WEEKDAYS.forEach((day, index) => {
    if (index % 2 === 0)
      label(canvas, day, LEFT, gridTop + index * pitch + (cell - 28) / 2, 64, {
        color: MUTED,
      });
  });
  for (const day of slide.days) {
    canvas.rect(
      gridX + day.column * pitch,
      gridTop + day.weekday * pitch,
      cell,
      cell,
      day.future ? WHITE : HEAT_COLORS[day.level],
      day.future ? BORDER : undefined,
      Math.min(6, cell / 5),
    );
  }

  const headingY = gridTop + 7 * pitch + headingGap;
  label(canvas, "Temuan per hari", LEFT, headingY, 460, {
    size: 36,
    bold: true,
    face: "title",
  });
  const legendStyle = { size: 24, color: MUTED };
  const suffix = "parameter per tanggal";
  const items = slide.legend.map((item) => ({
    ...item,
    width: canvas.measure(item.label, legendStyle),
  }));
  let legendX =
    LEFT +
    CONTENT -
    canvas.measure(suffix, legendStyle) -
    items.reduce((sum, item) => sum + item.width + 49, 0);
  for (const item of items) {
    canvas.rect(legendX, headingY + 12, 18, 18, HEAT_COLORS[item.level]);
    label(
      canvas,
      item.label,
      legendX + 25,
      headingY + 8,
      item.width + 4,
      legendStyle,
    );
    legendX += item.width + 49;
  }
  label(
    canvas,
    suffix,
    legendX - 16,
    headingY + 8,
    LEFT + CONTENT - legendX + 16,
    legendStyle,
  );

  const width = (CONTENT - 6 * 16) / 7;
  const top = headingY + 47;
  slide.weekdays.forEach((day, index) => {
    const x = LEFT + index * (width + 16);
    canvas.rect(
      x,
      top,
      width,
      Math.min(CARD_HEIGHT, CONTENT_BOTTOM - top),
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
