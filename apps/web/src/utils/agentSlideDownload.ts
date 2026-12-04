import { serviceTypeSchema } from "@trainers/types";
import { unwrapResponse } from "../lib/api";
import { sidakAgentSlideReportClient } from "../lib/api/rpc-client";
import type { AgentSlideReportFormat } from "./exportAgentReport";
import { loadAgentSlidePhoto } from "./agentSlidePhoto";

export async function generateAgentSlideDownload(
  format: AgentSlideReportFormat,
  agentId: string,
  year: number,
  service: string,
  teamLabel?: string,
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
  const report = await unwrapResponse(response);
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
