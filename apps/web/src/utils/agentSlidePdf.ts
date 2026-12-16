import type { jsPDF } from "jspdf";
import type { SidakAgentSlideReport } from "@trainers/types";
import {
  CELL_INSET,
  BORDER,
  leading,
  SLIDE_WIDTH,
  SLIDE_HEIGHT,
  type SlideCanvas,
  type SlideTextStyle,
} from "./agentSlideCanvas";
import { layOutAgentSlide } from "./agentSlideLayout";
import { pdfSafeText } from "./agentReportPdfText";

const pt = (px: number) => px / 2;
const hex = (color: string) => `#${color}`;

export function makePdfCanvas(doc: jsPDF): SlideCanvas {
  function font(style: SlideTextStyle) {
    doc.setFont(
      style.face === "numbers" ? "courier" : "helvetica",
      style.bold ? "bold" : "normal",
    );
    doc.setFontSize(pt(style.size));
  }

  const canvas: SlideCanvas = {
    measure(value, style) {
      font(style);
      return doc.getTextWidth(pdfSafeText(value)) * 2;
    },
    text(lines, x, y, width, style) {
      font(style);
      doc.setTextColor(hex(style.color));
      if (style.vertical) {
        // jsPDF applies `align` and `baseline` along the unrotated axes, so a
        // rotated label is centred here: the reading direction runs up the
        // page (-y) and the glyphs' "down" points to +x.
        const cx = x + width / 2;
        const cy = y + leading(style.size) / 2;
        const height = doc.getFontSize() / doc.internal.scaleFactor;
        const middle = height / 2 - height * (doc.getLineHeightFactor() - 1);
        lines.forEach((line, index) => {
          const value = pdfSafeText(line);
          doc.text(
            value,
            pt(cx + index * leading(style.size)) + middle,
            pt(cy) + doc.getTextWidth(value) / 2,
            { angle: 90 },
          );
        });
        return;
      }
      const align = style.align ?? "left";
      const anchor =
        x + (align === "center" ? width / 2 : align === "right" ? width : 0);
      lines.forEach((line, index) => {
        doc.text(
          pdfSafeText(line),
          pt(anchor),
          pt(y + style.size * 0.84 + index * leading(style.size)),
          { align },
        );
      });
    },
    rect(x, y, w, h, fill, stroke, radius = 0) {
      doc.setFillColor(hex(fill));
      if (stroke) doc.setDrawColor(hex(stroke));
      const style = stroke ? "FD" : "F";
      if (radius)
        doc.roundedRect(
          pt(x),
          pt(y),
          pt(w),
          pt(h),
          pt(radius),
          pt(radius),
          style,
        );
      else doc.rect(pt(x), pt(y), pt(w), pt(h), style);
    },
    circle(x, y, diam, fill) {
      doc.setFillColor(hex(fill));
      doc.circle(pt(x + diam / 2), pt(y + diam / 2), pt(diam / 2), "F");
    },
    line(x, y, x2, y2, stroke, dash) {
      doc.setDrawColor(hex(stroke));
      doc.setLineDashPattern(dash ? [3, 3] : [], 0);
      doc.line(pt(x), pt(y), pt(x2), pt(y2));
      doc.setLineDashPattern([], 0);
    },
    image(data, x, y, w, h) {
      doc.addImage(data, "JPEG", pt(x), pt(y), pt(w), pt(h), "photo");
    },
    table(rows, x, y, widths) {
      for (const row of rows) {
        let left = x;
        row.cells.forEach(({ lines, style, fill }, index) => {
          const width = widths[index];
          canvas.rect(left, y, width, row.height, fill, BORDER);
          const top = y + (row.height - lines.length * leading(style.size)) / 2;
          canvas.text(
            lines,
            left + CELL_INSET,
            top,
            width - 2 * CELL_INSET,
            style,
          );
          left += width;
        });
        y += row.height;
      }
    },
  };
  return canvas;
}

export async function generateAgentSlidePdf(
  report: SidakAgentSlideReport,
  photo: string | null,
): Promise<ArrayBuffer> {
  const { jsPDF } = await import("jspdf");
  const format = [pt(SLIDE_WIDTH), pt(SLIDE_HEIGHT)];
  const doc = new jsPDF({
    unit: "pt",
    format,
    orientation: "landscape",
    compress: true,
    putOnlyUsedFonts: true,
  });
  doc.setLineWidth(0.55);
  doc.setProperties({ title: "SIDAK · Laporan kualitas layanan" });
  const canvas = makePdfCanvas(doc);
  report.slides.forEach((slide, index) => {
    if (index) doc.addPage(format, "landscape");
    layOutAgentSlide(canvas, slide, index + 1, report.slides[0].title, photo);
  });
  return doc.output("arraybuffer");
}
