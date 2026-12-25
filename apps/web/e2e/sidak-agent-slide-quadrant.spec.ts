/**
 * Unduhan Slide (PPTX/PDF) detail agen SIDAK — slide "Posisi di matriks
 * kuadran" (plans/markdown/sidak-agent-slide-quadrant.md).
 *
 * Hermetic: semua `/api` di-mock lewat harness detail agen (fail-closed).
 * Slide report API di-mock di sini; Ranking tim memakai mock harness, yang
 * mencatat query-nya.
 */

import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  AGENT_ID,
  openAgentDetail,
  type AgentAudit,
  type OpenAgentOptions,
} from "./helpers/sidakAgentDetailDatesHarness";
import {
  LAYOUT_FOLDER_AGENTS,
  LAYOUT_FOLDERS,
  richAgentDetailPayload,
  richQuickviewPayload,
} from "./helpers/sidakAgentDetailLayoutFixture";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  expectVerticalAxisLabelOnPage,
  readPdfPages,
} from "./helpers/pdfReadback";

const APP_ORIGIN = process.env.E2E_APP_ORIGIN ?? "http://localhost:3005";
const AGENT_NAME = "Rahmawati Kusumaningrum";
const TEAM = { id: "folder-tim-call", label: "Tim Call" };

const agent = (
  agentId: string,
  nama: string,
  score: number,
  defects: number,
) => ({
  agentId,
  nama,
  batch: "Batch Januari 2025",
  tim: "Tim Call",
  defects,
  score,
  hasCritical: false,
  sessions: 10,
});

// Rata-rata temuan tim = (20 + 12 + 3 + 5 + 6) / 5 = 9,2; garis skor = 95.
const RANKING = [
  agent(AGENT_ID, AGENT_NAME, 82, 20),
  agent("peer-1", "Dimas Prakoso", 97, 12),
  agent("peer-2", "Sari Wulandari", 88, 3),
  agent("peer-3", "Budi Santoso", 99, 5),
  agent("peer-4", "Citra Lestari", 96.5, 6),
];

test.beforeAll(() => assertLocalDevOnlyTarget());

async function open(page: Page, opts: Partial<OpenAgentOptions> = {}) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const audit: AgentAudit = {
    mockedApi: [],
    blockedApi: [],
    blockedExternal: [],
  };
  const payload = richQuickviewPayload();
  await openAgentDetail(page, audit, {
    detailPayload: richAgentDetailPayload,
    quickviewPayload: {
      ...payload,
      combinedTeam: {
        ...payload.combinedTeam!,
        scopeId: TEAM.id,
        scopeLabel: TEAM.label,
      },
    },
    folders: LAYOUT_FOLDERS,
    folderAgents: LAYOUT_FOLDER_AGENTS,
    rankingAgents: RANKING,
    ...opts,
  });
  await expect(
    page.getByRole("heading", { level: 1, name: AGENT_NAME }),
  ).toBeVisible({ timeout: 20000 });
  const reportYears: string[] = [];
  await page.route(
    `${APP_ORIGIN}/api/v1/sidak/agents/${AGENT_ID}/slide-report?*`,
    async (route) => {
      const year = new URL(route.request().url()).searchParams.get("year")!;
      reportYears.push(year);
      await route.fulfill({
        json: {
          success: true,
          data: {
            photoUrl: null,
            period: { year: Number(year), startMonth: 2, endMonth: 5 },
            slides: [
              {
                kind: "cover",
                title: AGENT_NAME,
                subtitle: "Customer Care Agent · Layanan Call",
                facts: [["Periode audit", "Februari – Mei"]],
                notes: "",
              },
              {
                kind: "comparison",
                title: "Perbandingan ketidaksesuaian dengan tim",
                table: {
                  headers: ["Parameter", "Agen", "Rata-rata tim", "vs tim"],
                  rows: [["Total temuan", "20", "9", "+117%"]],
                },
                notes: "",
              },
              {
                kind: "tickets",
                title: "Daftar tiket",
                table: { headers: ["Tiket"], rows: [["T-1"]] },
                notes: "",
              },
            ],
          },
        },
      });
    },
  );
  return { audit, reportYears };
}

async function download(page: Page, label: string, file: string) {
  await page.getByRole("button", { name: "Unduh Laporan" }).click();
  await page.getByRole("menuitem", { name: label, exact: false }).click();
  const dialog = page.getByRole("dialog", { name: label });
  const [file$] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Unduh slide" }).click(),
  ]);
  await file$.saveAs(file);
}

test("staf mendapat slide kuadran setelah perbandingan tim di PPTX dan PDF", async ({
  page,
}, testInfo) => {
  const { audit, reportYears } = await open(page);

  const pdf = testInfo.outputPath("kuadran.pdf");
  await download(page, "Slide (PDF 16:9)", pdf);
  const read = readPdfPages(readFileSync(pdf));
  const pages = read.texts;
  expect(pages).toHaveLength(4);
  expect(pages[1]).toContain("+117%");
  const quadrant = pages[2]!;
  expect(quadrant).toContain("Posisi di matriks kuadran");
  expect(quadrant).toContain(`${AGENT_NAME}`);
  expect(quadrant).toContain("Skor rendah, banyak temuan");
  expect(quadrant).toContain("4 agen lain di Tim Call");
  expect(quadrant).toContain("Sebaran tim (5 agen)");
  expect(quadrant).toContain("kurang 13 poin");
  expect(quadrant).toContain("rata-rata tim 9,2");
  expect(quadrant).toContain("Jumlah temuan -> lebih banyak");
  expectVerticalAxisLabelOnPage(
    read.contents[2]!,
    "Jumlah temuan -> lebih banyak",
  );
  expect(quadrant).toContain("Skor QA, makin ke kanan makin tinggi");
  expect(quadrant).not.toContain("makin ke atas makin banyak");
  // Agen lain tidak bernama di slide.
  for (const { nama } of RANKING.slice(1)) expect(quadrant).not.toContain(nama);
  expect(pages[3]).toContain("T-1");

  const pptx = testInfo.outputPath("kuadran.pptx");
  await download(page, "Slide (PPTX)", pptx);
  const slide3 = execFileSync("unzip", ["-p", pptx, "ppt/slides/slide3.xml"], {
    encoding: "utf8",
  });
  expect(slide3).toContain("Posisi di matriks kuadran");
  expect(slide3).toContain("Skor rendah, banyak temuan");
  expect(slide3).toMatch(/Jumlah temuan -(?:>|&gt;) lebih banyak/);
  expect(slide3).toContain("Skor QA, makin ke kanan makin tinggi");

  // Ranking diminta untuk tim agen sekarang dan jendela laporan slide.
  const slideQueries = (audit.rankingQueries ?? []).map((search) =>
    Object.fromEntries(new URLSearchParams(search)),
  );
  expect(slideQueries.length).toBeGreaterThanOrEqual(2);
  for (const query of slideQueries.slice(-2)) {
    expect(query).toEqual({
      period: "range",
      startMonth: "2",
      endMonth: "5",
      service_type: "call",
      year: reportYears[0],
      folder: TEAM.id,
    });
  }
  expect(audit.blockedApi).toEqual([]);
});

test("agen tanpa titik di matriks tim: slide kuadran dilewati", async ({
  page,
}, testInfo) => {
  await open(page, { rankingAgents: RANKING.slice(1) });
  const pdf = testInfo.outputPath("tanpa-kuadran.pdf");
  await download(page, "Slide (PDF 16:9)", pdf);
  const pages = readPdfPages(readFileSync(pdf)).texts;
  expect(pages).toHaveLength(3);
  expect(pages.join(" ")).not.toContain("Posisi di matriks kuadran");
});

test("ranking gagal: unduhan gagal dengan pesan, bukan file tanpa slide", async ({
  page,
}) => {
  await open(page, { rankingFailStatus: 500 });
  let downloaded = false;
  page.on("download", () => {
    downloaded = true;
  });
  await page.getByRole("button", { name: "Unduh Laporan" }).click();
  await page
    .getByRole("menuitem", { name: "Slide (PDF 16:9)", exact: false })
    .click();
  await page
    .getByRole("dialog", { name: "Slide (PDF 16:9)" })
    .getByRole("button", { name: "Unduh slide" })
    .click();
  await expect(page.getByText("Gagal membuat laporan")).toBeVisible();
  expect(downloaded).toBe(false);
});

test("agen yang mengunduh laporannya sendiri tidak mendapat slide kuadran", async ({
  page,
}, testInfo) => {
  const { audit } = await open(page, {
    role: "agent",
    ownPesertaId: AGENT_ID,
  });
  const pdf = testInfo.outputPath("agen.pdf");
  await download(page, "Slide (PDF 16:9)", pdf);
  const pages = readPdfPages(readFileSync(pdf)).texts;
  expect(pages).toHaveLength(3);
  expect(pages.join(" ")).not.toContain("Posisi di matriks kuadran");
  expect(audit.mockedApi).not.toContain("ranking");
});
