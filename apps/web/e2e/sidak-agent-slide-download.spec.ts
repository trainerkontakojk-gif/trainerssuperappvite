import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readPdfPages } from "./helpers/pdfReadback";
import {
  APP_ORIGIN,
  assertLocalDevOnlyTarget,
  openAgentDetail,
  startAudit,
} from "./helpers/sidakAgentReportFixture";

test.beforeAll(assertLocalDevOnlyTarget);

test("mengunduh PPTX yang bisa diedit dan PDF slide yang bisa dicari", async ({
  page,
}, testInfo) => {
  await openAgentDetail(page, startAudit());
  const receivedQueries: Record<string, string>[] = [];
  await page.route(
    `${APP_ORIGIN}/api/v1/sidak/agents/agent-1/slide-report?*`,
    async (route) => {
      const query = Object.fromEntries(
        new URL(route.request().url()).searchParams,
      );
      receivedQueries.push(query);
      await route.fulfill({
        json: {
          success: true,
          data: {
            photoUrl: null,
            slides: [
              {
                kind: "cover",
                title: "Agen Contoh",
                subtitle: "Customer Care Agent · Layanan Call",
                facts: [["Cakupan", "2 sesi audit · 1 tiket · 3 parameter"]],
                notes: "",
              },
              {
                kind: "comparison",
                title: `Perbandingan ketidaksesuaian dengan ${query.teamLabel}`,
                table: {
                  headers: [
                    "Parameter",
                    "Agen",
                    "Rata-rata tim",
                    "vs tim",
                    "Rata-rata Layanan Call",
                    "vs Seluruh Layanan Call",
                  ],
                  rows: [["Total temuan", "3", "2", "+50,0%", "1", "+200,0%"]],
                },
                footer: "Data sintetis",
                notes: "",
              },
            ],
          },
        },
      });
    },
  );

  for (const [label, extension] of [
    ["Slide (PPTX)", "pptx"],
    ["Slide (PDF 16:9)", "slide.pdf"],
  ]) {
    await page.getByRole("button", { name: "Unduh Laporan" }).click();
    await page.getByRole("menuitem", { name: label, exact: false }).click();
    const dialog = page.getByRole("dialog", { name: label });
    await dialog
      .getByRole("textbox", { name: "Sebutan tim (opsional)" })
      .fill("tim Contoh");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Unduh slide" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`_2026\\.${extension.replace(".", "\\.")}$`),
    );
    const file = testInfo.outputPath(`audit.${extension}`);
    await download.saveAs(file);
    if (extension === "pptx") {
      const cover = execFileSync(
        "unzip",
        ["-p", file, "ppt/slides/slide1.xml"],
        { encoding: "utf8" },
      );
      const comparison = execFileSync(
        "unzip",
        ["-p", file, "ppt/slides/slide2.xml"],
        { encoding: "utf8" },
      );
      expect(cover).toContain("<a:t>Agen Contoh</a:t>");
      expect(comparison).toContain("<a:tbl>");
      expect(cover).not.toContain("<p:pic>");
      expect(comparison).not.toContain("<p:pic>");
      expect(comparison).toContain("<a:t>+50,0%</a:t>");
    } else {
      const pages = readPdfPages(readFileSync(file)).texts;
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("Agen Contoh");
      expect(pages[1]).toContain("+50,0%");
    }
  }
  expect(receivedQueries).toEqual([
    { year: "2026", service: "call", teamLabel: "tim Contoh" },
    { year: "2026", service: "call", teamLabel: "tim Contoh" },
  ]);
});
