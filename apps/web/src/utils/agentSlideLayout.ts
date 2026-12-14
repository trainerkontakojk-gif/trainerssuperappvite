import type { AgentReportSlide } from "@trainers/types";
import { bodyBackground, calendar, matrix } from "./agentSlideAuditLayout";
import {
  CONTENT,
  LEFT,
  MUTED,
  TEXT,
  dataTable,
  label,
  type SlideCanvas,
} from "./agentSlideCanvas";
import {
  cover,
  duration,
  durationTrend,
  parameterTable,
  score,
  trend,
} from "./agentSlideOverview";
import { quadrant } from "./agentSlideQuadrant";

export function layOutAgentSlide(
  canvas: SlideCanvas,
  slide: AgentReportSlide,
  page: number,
  name: string,
  photo: string | null,
) {
  if (slide.kind === "cover") {
    cover(canvas, slide, photo);
    return;
  }
  bodyBackground(canvas);
  const titleEnd = label(
    canvas,
    slide.title,
    LEFT,
    125,
    CONTENT,
    { size: 56, bold: true, face: "title" },
    2,
  );
  let y = titleEnd + 38;
  if (slide.lede) {
    y =
      label(
        canvas,
        slide.lede,
        LEFT,
        titleEnd + 12,
        CONTENT,
        { size: 28, color: TEXT },
        2,
      ) + 33;
  }
  switch (slide.kind) {
    case "score":
      score(canvas, slide, photo, name, y);
      break;
    case "trend":
      trend(canvas, slide, y);
      break;
    case "parameterTrend":
      parameterTable(canvas, slide.table, LEFT, y, CONTENT, 0.3);
      break;
    case "serviceHours":
      parameterTable(canvas, slide.table, LEFT, y, CONTENT, 0.2);
      break;
    case "comparison":
      dataTable(
        canvas,
        slide.table,
        LEFT,
        y,
        [0.36, 0.1, 0.14, 0.12, 0.16, 0.12],
        CONTENT,
        {
          minRow: 43,
          rightColumns: [1, 2, 3, 4, 5],
        },
      );
      break;
    case "calendar":
      calendar(canvas, slide, y);
      break;
    case "duration":
      duration(canvas, slide, y);
      break;
    case "durationTrend":
      durationTrend(canvas, slide, y);
      break;
    case "matrix":
      matrix(canvas, slide, y);
      break;
    case "quadrant":
      quadrant(canvas, slide, y, name);
      break;
    case "tickets":
      dataTable(
        canvas,
        slide.table,
        LEFT,
        y,
        [0.11, 0.17, 0.1, 0.09, 0.08, 0.45],
        CONTENT,
        {
          minRow: 50,
          rightColumns: [2, 3, 4],
        },
      );
      break;
  }
  const indent = slide.kind === "matrix" ? 466 : 0;
  if (slide.footer)
    label(canvas, slide.footer, LEFT + indent, 982, CONTENT - indent - 60, {
      color: MUTED,
    });
  label(canvas, String(page), LEFT + CONTENT - 55, 982, 55, {
    color: MUTED,
    align: "right",
    face: "numbers",
  });
}
