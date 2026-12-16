import type PptxGenJS from "pptxgenjs";
import type { SidakAgentSlideReport } from "@trainers/types";
import {
  BORDER,
  CELL_INSET,
  leading,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  type SlideCanvas,
  type SlideTextStyle,
} from "./agentSlideCanvas";
import { layOutAgentSlide } from "./agentSlideLayout";

const inch = (px: number) => px / 144;
/** Ukuran slide (px kanvas 1920×1080) dalam inci PowerPoint. */
export const slideInches = inch;
const pt = (px: number) => px / 2;
const fontFace = (style: SlideTextStyle) =>
  style.face === "numbers" ? "Courier New" : "Arial";

export function makePptxCanvas(
  slide: PptxGenJS.Slide,
  shapes: PptxGenJS["ShapeType"],
): SlideCanvas {
  const context =
    typeof document === "undefined"
      ? null
      : document.createElement("canvas").getContext("2d");
  return {
    measure(value, style) {
      if (!context) return value.length * style.size * 0.6;
      context.font = `${style.bold ? "bold " : ""}${style.size}px "${fontFace(style)}"`;
      return context.measureText(value).width;
    },
    text(lines, x, y, width, style) {
      const h = leading(style.size);
      lines.forEach((line, index) => {
        slide.addText(line, {
          x: inch(x),
          y: inch(y + index * h),
          w: inch(width),
          h: inch(h),
          margin: 0,
          align: style.align,
          valign: "middle",
          wrap: false,
          ...(style.vertical ? { rotate: 270 } : {}),
          fontFace: fontFace(style),
          fontSize: pt(style.size),
          color: style.color,
          bold: style.bold,
        });
      });
    },
    rect(x, y, w, h, fill, stroke, radius) {
      slide.addShape(radius ? shapes.roundRect : shapes.rect, {
        x: inch(x),
        y: inch(y),
        w: inch(w),
        h: inch(h),
        fill: { color: fill },
        line: stroke ? { color: stroke, width: 0.6 } : { transparency: 100 },
        ...(radius ? { rectRadius: inch(radius) } : {}),
      });
    },
    circle(x, y, diam, fill) {
      slide.addShape(shapes.ellipse, {
        x: inch(x),
        y: inch(y),
        w: inch(diam),
        h: inch(diam),
        fill: { color: fill },
        line: { transparency: 100 },
      });
    },
    line(x, y, x2, y2, stroke, dash) {
      slide.addShape(shapes.line, {
        x: inch(x),
        y: inch(y),
        w: inch(x2 - x),
        h: inch(y2 - y),
        line: {
          color: stroke,
          width: 0.7,
          ...(dash ? { dashType: "dash" } : {}),
        },
      });
    },
    image(data, x, y, w, h) {
      slide.addImage({
        data,
        x: inch(x),
        y: inch(y),
        w: inch(w),
        h: inch(h),
        altText: "Foto agen",
      });
    },
    table(rows, x, y, widths) {
      slide.addTable(
        rows.map((row) =>
          row.cells.map(({ lines, style, fill }) => ({
            text: lines.join("\n"),
            options: {
              fontFace: fontFace(style),
              fontSize: pt(style.size),
              color: style.color,
              align: style.align,
              bold: style.bold,
              fill: { color: fill },
            },
          })),
        ),
        {
          x: inch(x),
          y: inch(y),
          w: inch(widths.reduce((sum, width) => sum + width, 0)),
          h: inch(rows.reduce((sum, row) => sum + row.height, 0)),
          colW: widths.map(inch),
          rowH: rows.map((row) => inch(row.height)),
          valign: "middle",
          margin: [0, inch(CELL_INSET), 0, inch(CELL_INSET)],
          border: { type: "solid", pt: 0.5, color: BORDER },
          autoPage: false,
        },
      );
    },
  };
}

export async function generateAgentSlidePptx(
  report: SidakAgentSlideReport,
  photo: string | null,
): Promise<ArrayBuffer> {
  const { default: PptxGen } = await import("pptxgenjs");
  const pptx = new PptxGen();
  pptx.defineLayout({
    name: "SIDAK 16:9",
    width: inch(SLIDE_WIDTH),
    height: inch(SLIDE_HEIGHT),
  });
  pptx.layout = "SIDAK 16:9";
  pptx.title = "SIDAK · Laporan kualitas layanan";

  report.slides.forEach((content, index) => {
    const slide = pptx.addSlide();
    layOutAgentSlide(
      makePptxCanvas(slide, pptx.ShapeType),
      content,
      index + 1,
      report.slides[0].title,
      photo,
    );
    if (content.notes) slide.addNotes(content.notes);
  });
  const file = await pptx.write({
    outputType: "arraybuffer",
    compression: true,
  });
  if (!(file instanceof ArrayBuffer))
    throw new Error("Laporan PPTX tidak dapat dibuat.");
  return file;
}
