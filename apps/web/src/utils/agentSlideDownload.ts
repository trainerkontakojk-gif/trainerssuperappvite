import {
  serviceTypeSchema,
  type SidakAgentSlideReport,
  type TopAgentData,
} from "@trainers/types";
import { fetchApi } from "../hooks/useApi";
import { unwrapResponse } from "../lib/api";
import { sidakAgentSlideReportClient } from "../lib/api/rpc-client";
import type { AgentSlideReportFormat } from "./exportAgentReport";
import { loadAgentSlidePhoto } from "./agentSlidePhoto";
import { buildQuadrantSlide } from "./agentSlideQuadrant";

/** Tim agen sekarang (folder Profiler) untuk slide kuadran; hanya staf. */
export type AgentSlideMatrixTeam = { id: string; label: string };

/**
 * Sisipkan slide kuadran setelah slide perbandingan tim. Ranking memakai
 * jendela laporan dan tim yang sama dengan tab Matriks. Agen tanpa titik di
 * matriks tim: tanpa slide. Ranking gagal: unduhan gagal (tidak ada file yang
 * diam-diam kehilangan slide).
 */
async function withQuadrantSlide(
  report: SidakAgentSlideReport,
  agentId: string,
  service: string,
  team: AgentSlideMatrixTeam,
): Promise<SidakAgentSlideReport> {
  const { year, startMonth, endMonth } = report.period;
  const query = new URLSearchParams({
    period: "range",
    startMonth: String(startMonth),
    endMonth: String(endMonth),
    service_type: service,
    year: String(year),
    folder: team.id,
  });
  const { rankings } = await fetchApi<{ rankings: TopAgentData[] }>(
    `/sidak/ranking?${query}`,
  );
  const slide = buildQuadrantSlide(
    rankings,
    agentId,
    report.slides[0]?.title ?? "",
    team.label,
  );
  if (!slide) return report;
  const slides = [...report.slides];
  const after = slides.findIndex((s) => s.kind === "comparison");
  slides.splice(after === -1 ? slides.length : after + 1, 0, slide);
  return { ...report, slides };
}

export async function generateAgentSlideDownload(
  format: AgentSlideReportFormat,
  agentId: string,
  year: number,
  service: string,
  teamLabel?: string,
  matrixTeam?: AgentSlideMatrixTeam | null,
) {
  const selectedService = serviceTypeSchema.safeParse(service);
  const response = await sidakAgentSlideReportClient.agents[":id"][
    "slide-report"
  ].$get({
    param: { id: agentId },
    query: {
      year: String(year),
      service: selectedService.data,
      ...(teamLabel ? { teamLabel } : {}),
    },
  });
  const fetched = await unwrapResponse(response);
  const report = matrixTeam
    ? await withQuadrantSlide(fetched, agentId, service, matrixTeam)
    : fetched;
  const photo = await loadAgentSlidePhoto(report.photoUrl);
  if (format === "slide-pptx") {
    const { generateAgentSlidePptx } = await import("./agentSlidePptx");
    return {
      binaryContent: await generateAgentSlidePptx(report, photo),
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
    };
  }
  const { generateAgentSlidePdf } = await import("./agentSlidePdf");
  return {
    binaryContent: await generateAgentSlidePdf(report, photo),
    mimeType: "application/pdf",
    extension: "slide.pdf",
  };
}
