import type { AgentReportSlide, AgentSlideTable } from "@trainers/types";
import {
  ACCENT,
  barColor,
  BG,
  BORDER,
  CONTENT,
  CONTENT_BOTTOM,
  INK,
  LEFT,
  MUTED,
  NEUTRAL,
  TEXT,
  WHITE,
  dataTable,
  label,
  type SlideCanvas,
} from "./agentSlideCanvas";

export function cover(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "cover" }>,
  photo: string | null,
) {
  canvas.rect(0, 0, 1920, 1080, INK);
  if (photo) canvas.image(photo, LEFT, 180, 540, 720);
  const x = 764;
  const width = 1028;
  const titleStyle = {
    size: 86,
    color: BG,
    bold: true,
    face: "title" as const,
  };
  const start = canvas.measure(slide.title, titleStyle) > width ? 185 : 246;
  canvas.circle(x, start + 7, 16, "F43F5E");
  label(canvas, "SIDAK · Laporan kualitas layanan", x + 28, start, width - 28, {
    size: 28,
    color: "F43F5E",
    bold: true,
  });
  const next = label(canvas, slide.title, x, start + 46, width, titleStyle, 2);
  const roleEnd = label(
    canvas,
    slide.subtitle,
    x,
    next + 8,
    width,
    { size: 36, color: NEUTRAL },
    2,
  );
  const lineY = roleEnd + 35;
  canvas.line(x, lineY, x + width, lineY, "262626");
  let y = lineY + 28;
  for (const [key, value] of slide.facts) {
    label(canvas, key, x, y, 220, { color: "A3A3A3" });
    y =
      label(
        canvas,
        value,
        x + 240,
        y,
        width - 240,
        { size: 28, color: BG },
        2,
      ) + 13;
  }
}

export function score(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "score" }>,
  image: string | null,
  name: string,
  y: number,
) {
  const leftWidth = 460;
  const personX = LEFT + (image ? 134 : 0);
  const personW = LEFT + leftWidth - personX;
  if (image) canvas.image(image, LEFT, y, 112, 149);
  let leftY = label(
    canvas,
    name,
    personX,
    y,
    personW,
    { size: 34, bold: true, face: "title" },
    2,
  );
  leftY = label(
    canvas,
    `Tim ${slide.team}\nBatch ${slide.batch}`,
    personX,
    leftY + 4,
    personW,
    { color: TEXT },
    3,
  );
  leftY = Math.max(leftY, y + 150);
  canvas.line(LEFT, leftY + 14, LEFT + leftWidth, leftY + 14, BORDER);
  leftY = label(canvas, slide.headline.label, LEFT, leftY + 26, leftWidth, {
    color: TEXT,
  });
  leftY = label(canvas, slide.headline.value, LEFT, leftY, leftWidth, {
    size: 82,
    bold: true,
    face: "numbers",
  });
  canvas.circle(LEFT, leftY + 5, 19, barColor[slide.headline.tone]);
  leftY = label(
    canvas,
    slide.headline.status,
    LEFT + 30,
    leftY,
    leftWidth - 30,
    { size: 28, bold: true },
  );
  leftY = label(canvas, slide.headline.change, LEFT, leftY + 4, leftWidth, {
    color: TEXT,
  });
  canvas.line(LEFT, leftY + 20, LEFT + leftWidth, leftY + 20, BORDER);
  leftY += 33;
  for (const rank of slide.ranks) {
    label(canvas, rank.value, LEFT + 295, leftY, 165, {
      size: 34,
      align: "right",
      bold: true,
      face: "numbers",
    });
    leftY =
      Math.max(
        leftY + 46,
        label(canvas, rank.label, LEFT, leftY, 285, { color: TEXT }, 2),
      ) + 8;
  }
  label(canvas, slide.rankNote, LEFT, leftY, leftWidth, { color: MUTED });

  const x = LEFT + leftWidth + 48;
  const w = CONTENT - leftWidth - 48;
  canvas.rect(x, y, w, CONTENT_BOTTOM - y, WHITE, BORDER, 16);
  label(canvas, "Skor per bulan", x + 32, y + 28, w - 64, {
    size: 36,
    bold: true,
    face: "title",
  });
  label(
    canvas,
    `Skala ${slide.minimum}–100. Garis putus-putus adalah target QA ${slide.target}.`,
    x + 32,
    y + 76,
    w - 64,
    { color: MUTED },
  );
  const plotX = x + 160;
  const plotWidth = w - 192;
  const step = plotWidth / slide.bars.length;
  const bottom = CONTENT_BOTTOM - 180;
  const top = y + 138;
  const height = (value: number) =>
    Math.max(
      0,
      ((value - slide.minimum) / (100 - slide.minimum)) * (bottom - top),
    );
  const targetY = bottom - height(slide.target);
  label(canvas, "100", x + 32, top - 10, 120, {
    color: MUTED,
    face: "numbers",
  });
  label(canvas, `Target ${slide.target}`, x + 32, targetY - 14, 128, {
    bold: true,
  });
  label(canvas, String(slide.minimum), x + 32, bottom - 32, 120, {
    color: MUTED,
    face: "numbers",
  });
  const barWidth = Math.min(112, step * 0.6);
  // Lebih dari 6 bulan: huruf diperkecil dan status per bar diganti legenda.
  const dense = slide.bars.length > 6;
  if (dense) scoreLegend(canvas, slide.bars, x + w - 32, y + 34);
  slide.bars.forEach((bar, index) => {
    const col = plotX + index * step;
    if (bar.score !== null && height(bar.score) > 0) {
      canvas.rect(
        col + (step - barWidth) / 2,
        bottom - height(bar.score),
        barWidth,
        height(bar.score),
        barColor[bar.tone],
      );
    }
    const centered = { align: "center" as const };
    label(canvas, bar.label, col, bottom + 20, step, {
      ...centered,
      size: dense ? 24 : 28,
      bold: true,
    });
    label(canvas, bar.value, col, bottom + 56, step, {
      ...centered,
      size: dense ? 24 : 36,
      face: "numbers",
    });
    if (!dense)
      label(canvas, bar.status, col, bottom + 102, step, {
        ...centered,
        color: TEXT,
      });
    label(canvas, bar.detail, col, bottom + (dense ? 98 : 136), step, {
      ...centered,
      color: MUTED,
    });
  });
  canvas.line(x + 32, bottom, x + w - 32, bottom, BORDER);
  canvas.line(plotX, targetY, x + w - 32, targetY, TEXT, true);
}

/** Legenda warna status, rata kanan berakhir di `right`. */
function scoreLegend(
  canvas: SlideCanvas,
  bars: Extract<AgentReportSlide, { kind: "score" }>["bars"],
  right: number,
  y: number,
) {
  const style = { size: 22, color: TEXT };
  const items = [
    ...new Map(bars.map((bar) => [bar.tone, bar.status])).entries(),
  ].map(([tone, text]) => ({ tone, text, width: canvas.measure(text, style) }));
  let x = right - items.reduce((sum, item) => sum + item.width + 54, -28);
  for (const item of items) {
    canvas.rect(x, y + 4, 18, 18, barColor[item.tone], undefined, 4);
    label(canvas, item.text, x + 26, y, item.width + 4, style);
    x += item.width + 54;
  }
}

export function trend(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "trend" }>,
  y: number,
) {
  // Tanpa tabel (periode panjang), grafik memakai seluruh lebar slide.
  const chartW = slide.table ? 620 : CONTENT;
  canvas.rect(LEFT, y, chartW, CONTENT_BOTTOM - y, WHITE, BORDER, 16);
  label(canvas, "Jumlah temuan", LEFT + 32, y + 32, chartW - 64, {
    size: 36,
    bold: true,
    face: "title",
  });
  canvas.rect(LEFT + 32, y + 87, 20, 20, ACCENT);
  label(canvas, "Parameter kritikal", LEFT + 62, y + 83, 203, { color: MUTED });
  canvas.rect(LEFT + 255, y + 87, 20, 20, NEUTRAL);
  label(canvas, "Non-kritikal", LEFT + 285, y + 83, 160, { color: MUTED });
  const max = Math.max(
    1,
    ...slide.bars.map((bar) => bar.critical + bar.nonCritical),
  );
  const bottom = CONTENT_BOTTOM - 163;
  const chartHeight = bottom - y - 169;
  const step = (chartW - 64) / slide.bars.length;
  canvas.line(LEFT + 32, bottom, LEFT + chartW - 32, bottom, BORDER);
  slide.bars.forEach((bar, index) => {
    const x = LEFT + 32 + index * step;
    const barW = Math.min(88, step * 0.6);
    const barX = x + (step - barW) / 2;
    const critical = (bar.critical / max) * chartHeight;
    const non = (bar.nonCritical / max) * chartHeight;
    if (critical) canvas.rect(barX, bottom - critical, barW, critical, ACCENT);
    if (non) canvas.rect(barX, bottom - critical - non, barW, non, NEUTRAL);
    const center = { align: "center" as const };
    label(
      canvas,
      String(bar.critical + bar.nonCritical),
      x,
      bottom - critical - non - 42,
      step,
      { ...center, size: 28, bold: true, face: "numbers" },
    );
    label(canvas, bar.label, x, bottom + 20, step, { ...center, bold: true });
    label(canvas, bar.tickets, x, bottom + 59, step, {
      ...center,
      color: MUTED,
    });
    label(canvas, bar.perTicket, x, bottom + 100, step, {
      ...center,
      color: MUTED,
    });
  });
  if (slide.table)
    parameterTable(
      canvas,
      slide.table,
      LEFT + chartW + 48,
      y,
      CONTENT - chartW - 48,
      0.55,
    );
}

/** Tabel parameter × bulan; kolom bulan dan arah dibagi rata. */
export function parameterTable(
  canvas: SlideCanvas,
  table: AgentSlideTable,
  x: number,
  y: number,
  width: number,
  nameFraction: number,
) {
  const n = table.headers.length - 1;
  const fractions =
    n > 0
      ? [
          nameFraction,
          ...Array.from({ length: n }, () => (1 - nameFraction) / n),
        ]
      : [1];
  dataTable(canvas, table, x, y, fractions, width, {
    minRow: 47,
    rightColumns: Array.from({ length: n }, (_, index) => index + 1),
  });
}

/**
 * Durasi rata-rata per bulan, lebar penuh. Garis pembanding: tim utuh,
 * layanan putus-putus, keduanya dijelaskan di legenda.
 */
export function durationTrend(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "durationTrend" }>,
  y: number,
) {
  canvas.rect(LEFT, y, CONTENT, CONTENT_BOTTOM - y, WHITE, BORDER, 16);
  label(canvas, "Rata-rata durasi per tiket", LEFT + 32, y + 32, 760, {
    size: 36,
    bold: true,
    face: "title",
  });
  const legendStyle = { size: 24, color: MUTED };
  let legendX = LEFT + 32;
  slide.references.forEach((reference, index) => {
    const text = `${reference.label} ${reference.value}`;
    canvas.line(legendX, y + 97, legendX + 36, y + 97, ACCENT, index > 0);
    label(canvas, text, legendX + 46, y + 83, 600, legendStyle);
    legendX += 46 + canvas.measure(text, legendStyle) + 40;
  });
  const max =
    Math.max(
      1,
      ...slide.bars.map((bar) => bar.seconds ?? 0),
      ...slide.references.map((reference) => reference.seconds),
    ) * 1.08;
  // Angka di bawah sumbu, bukan di atas bar, supaya tidak tertimpa garis
  // pembanding.
  const bottom = CONTENT_BOTTOM - 150;
  const chartHeight = bottom - y - 140;
  const height = (seconds: number) => (seconds / max) * chartHeight;
  const step = (CONTENT - 64) / Math.max(slide.bars.length, 1);
  const barW = Math.min(88, step * 0.6);
  canvas.line(LEFT + 32, bottom, LEFT + CONTENT - 32, bottom, BORDER);
  slide.bars.forEach((bar, index) => {
    const x = LEFT + 32 + index * step;
    if (bar.seconds !== null) {
      const barH = height(bar.seconds);
      canvas.rect(x + (step - barW) / 2, bottom - barH, barW, barH, TEXT);
    }
    const center = { align: "center" as const };
    label(canvas, bar.label, x, bottom + 16, step, { ...center, bold: true });
    label(canvas, bar.value, x, bottom + 50, step, {
      ...center,
      size: 28,
      bold: true,
      face: "numbers",
      color: bar.seconds === null ? MUTED : INK,
    });
    label(canvas, bar.detail, x, bottom + 92, step, {
      ...center,
      color: MUTED,
    });
  });
  slide.references.forEach((reference, index) => {
    const lineY = bottom - height(reference.seconds);
    canvas.line(
      LEFT + 32,
      lineY,
      LEFT + CONTENT - 32,
      lineY,
      ACCENT,
      index > 0,
    );
  });
}

export function duration(
  canvas: SlideCanvas,
  slide: Extract<AgentReportSlide, { kind: "duration" }>,
  y: number,
) {
  if (!slide.bars.length) return;
  const width = 860;
  canvas.rect(LEFT, y, width, CONTENT_BOTTOM - y, WHITE, BORDER, 16);
  const x = LEFT + 32;
  label(canvas, "Rata-rata durasi per tiket", x, y + 32, width - 64, {
    size: 36,
    bold: true,
    face: "title",
  });
  label(
    canvas,
    "Hanya tiket dengan ketidaksesuaian · menit:detik",
    x,
    y + 76,
    width - 64,
    { color: MUTED },
  );
  const max = Math.max(...slide.bars.map((bar) => bar.seconds));
  const step = Math.min(88, (CONTENT_BOTTOM - y - 145) / slide.bars.length);
  slide.bars.forEach((bar, index) => {
    const row = y + 124 + index * step;
    label(canvas, bar.label, x, row, 292, { bold: true });
    label(canvas, bar.detail, x, row + 27, 292, { color: MUTED }, 2);
    canvas.rect(
      x + 310,
      row + 10,
      (350 * bar.seconds) / max,
      28,
      bar.benchmark ? NEUTRAL : TEXT,
      undefined,
      6,
    );
    label(canvas, bar.value, x + 672, row + 9, 123, {
      size: 28,
      align: "right",
      bold: true,
      face: "numbers",
    });
  });

  const right = LEFT + width + 48;
  const rightW = CONTENT - width - 48;
  canvas.rect(right, y, rightW, CONTENT_BOTTOM - y, WHITE, BORDER, 16);
  label(
    canvas,
    "Durasi dan jumlah parameter",
    right + 32,
    y + 32,
    rightW - 64,
    { size: 36, bold: true, face: "title" },
  );
  dataTable(
    canvas,
    slide.table,
    right + 32,
    y + 94,
    [0.34, 0.2, 0.22, 0.24],
    rightW - 64,
    {
      minRow: 48,
      rightColumns: [1, 2, 3],
      highlight: "FDE2E6",
      bottom: y + 374,
    },
  );
  let noteY = y + 381;
  for (const note of slide.annotations) {
    noteY =
      label(canvas, note, right + 32, noteY, rightW - 64, { color: TEXT }, 3) +
      18;
  }
}
