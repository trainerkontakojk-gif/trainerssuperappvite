/**
 * Detail agen SIDAK (`/sidak/agents/:id`) — bagian "Posisi di matriks" di tab
 * Ringkasan (plans/markdown/sidak-matriks-detail-agen.md).
 *
 * Hermetic: semua `/api` di-mock lewat harness detail agen (fail-closed), data
 * sintetis. Matriks memakai `GET /sidak/ranking` satu layanan; hanya agen yang
 * dibuka yang namanya tampil dan titiknya berdenyut, nama agen lain muncul saat
 * titiknya disorot, difokus, atau diketuk.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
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

const AGENT_NAME = "Rahmawati Kusumaningrum";

const agent = (
  agentId: string,
  nama: string,
  score: number,
  defects: number,
  rank: number,
) => ({
  agentId,
  nama,
  batch: "Batch Januari 2025",
  tim: "Tim Call",
  defects,
  score,
  hasCritical: false,
  criticalFindings: 0,
  sessions: 10,
  parameterFindings: { Salam: defects },
  rank,
});

// Rata-rata temuan = (20 + 12 + 3 + 5 + 6) / 5 = 9,2; garis skor = target 95.
const RANKING = [
  agent(AGENT_ID, AGENT_NAME, 82, 20, 1),
  agent("peer-1", "Dimas Prakoso", 97, 12, 2),
  agent("peer-2", "Sari Wulandari", 88, 3, 5),
  agent("peer-3", "Budi Santoso", 99, 5, 4),
  agent("peer-4", "Citra Lestari", 96.5, 6, 3),
];

/** Tim agen sekarang di Profiler (folder induk, semua batch). */
const TEAM = { id: "folder-tim-call", label: "Tim Call" };

function quickview(team: typeof TEAM | null = TEAM) {
  const payload = richQuickviewPayload();
  return {
    ...payload,
    combinedTeam: team
      ? {
          ...payload.combinedTeam!,
          scopeId: team.id,
          scopeLabel: team.label,
        }
      : null,
  };
}

test.beforeAll(() => assertLocalDevOnlyTarget());

async function open(
  page: Page,
  viewport: { width: number; height: number },
  opts: Partial<OpenAgentOptions> = {},
  { matrixTab = true }: { matrixTab?: boolean } = {},
) {
  await page.setViewportSize(viewport);
  const audit: AgentAudit = {
    mockedApi: [],
    blockedApi: [],
    blockedExternal: [],
  };
  await openAgentDetail(page, audit, {
    detailPayload: richAgentDetailPayload,
    quickviewPayload: quickview(),
    folders: LAYOUT_FOLDERS,
    folderAgents: LAYOUT_FOLDER_AGENTS,
    rankingAgents: RANKING,
    ...opts,
  });
  // Timeout dinaikkan untuk cold-start Vite, bukan melonggarkan asersi.
  await expect(
    page.getByRole("heading", { level: 1, name: AGENT_NAME }),
  ).toBeVisible({ timeout: 20000 });
  if (matrixTab) {
    // Matriks punya tab sendiri (permintaan Fajar 13 Des), bukan di Ringkasan.
    await page
      .getByRole("tablist", { name: "Bagian profil agen" })
      .getByRole("tab", { name: "Matriks" })
      .click();
    await expect(page).toHaveURL(/tab=matrix/);
    await expect(page.getByRole("tabpanel", { name: "Matriks" })).toBeVisible();
  }
  return audit;
}

function matrixSection(page: Page) {
  return page.getByRole("region", { name: "Posisi di matriks" });
}

function names(section: Locator) {
  return section.locator("svg [data-name]");
}

function dot(section: Locator, nama: string) {
  return section.getByRole("button", { name: new RegExp(`^${nama}:`) });
}

/** Animasi CSS yang sedang berjalan pada denyut titik agen. */
function pulseAnimations(section: Locator) {
  return section.locator(".matrix-focus-pulse").evaluate((el) =>
    el.getAnimations().map((a) => ({
      name: (a as CSSAnimation).animationName,
      iterations: a.effect?.getTiming().iterations,
    })),
  );
}

test.describe("Detail agen — posisi di matriks", () => {
  test.slow();

  test("hanya nama agen yang dibuka tampil dan titiknya berdenyut tiga kali; nama lain muncul saat disorot atau difokus", async ({
    page,
  }) => {
    const audit = await open(page, { width: 1440, height: 1000 });
    const section = matrixSection(page);
    await section.locator("svg").scrollIntoViewIfNeeded();
    // Denyut berjalan ± 4,5 dtk setelah grafik terlihat: periksa lebih dulu.
    await expect(section.locator("svg")).toHaveAttribute(
      "data-in-view",
      "true",
    );
    await expect
      .poll(() => pulseAnimations(section))
      .toEqual([{ name: "matrix-focus-pulse", iterations: 3 }]);
    await expect(section.getByRole("heading", { level: 2 })).toHaveText(
      "Posisi di matriks",
    );
    await expect(section).toContainText(
      `${AGENT_NAME} ada di kuadran Skor rendah, banyak temuan`,
    );
    await expect(section).toContainText(
      "dibanding 4 agen lain di Tim Call, layanan Call",
    );
    await expect(section).toContainText(
      "Garis tengah: target skor 95 dan rata-rata temuan.",
    );

    // Satu nama saja: agen yang dibuka, di atas titik lain dan tanpa kontrol
    // atau daftar kuadran milik halaman Ranking.
    await expect(names(section)).toHaveCount(1);
    await expect(names(section)).toHaveText("Rahmawati K.");
    await expect(section.getByRole("searchbox")).toHaveCount(0);
    await expect(
      section.getByRole("button", { name: /^Dimas Prakoso:/ }),
    ).toHaveCount(1);
    await expect(dot(section, AGENT_NAME)).toHaveAttribute(
      "data-focus",
      "true",
    );
    await expect(section.locator("svg [role=button]").last()).toHaveAttribute(
      "data-focus",
      "true",
    );
    await expect(section.locator(".matrix-focus-ring")).toHaveCount(1);

    await dot(section, "Dimas Prakoso").hover();
    await expect(names(section)).toHaveCount(2);
    await expect(names(section)).toContainText(["Dimas P."]);
    await page.mouse.move(5, 5);
    await expect(names(section)).toHaveCount(1);

    await dot(section, "Sari Wulandari").focus();
    await expect(names(section)).toContainText(["Sari W."]);
    await dot(section, "Sari Wulandari").blur();
    await expect(names(section)).toHaveCount(1);

    // Satu layanan, rentang bulan sama dengan detail agen, dan hanya tim agen
    // sekarang: agen yang sudah pindah tim tidak ikut (masukan Fajar 13 Des).
    const query = new URLSearchParams(audit.rankingQueries?.at(-1) ?? "");
    const detail = new URLSearchParams(audit.detailQueries?.at(-1) ?? "");
    expect(Object.fromEntries(query)).toEqual({
      period: "range",
      startMonth: detail.get("startMonth"),
      endMonth: detail.get("endMonth"),
      service_type: "call",
      year: "2026",
      folder: TEAM.id,
    });
    expect(audit.blockedApi).toEqual([]);
    expect(audit.blockedExternal).toEqual([]);
  });

  test.describe("perangkat sentuh", () => {
    test.use({ hasTouch: true, isMobile: true });

    test("ketuk titik agen lain menampilkan namanya dan kartu rinciannya", async ({
      page,
    }) => {
      await open(page, { width: 375, height: 812 });
      const section = matrixSection(page);
      await section.locator("svg").scrollIntoViewIfNeeded();
      await expect(names(section)).toHaveCount(1);

      await dot(section, "Dimas Prakoso").tap();
      // Di bawah 520px matriks memakai nama depan saja, sama seperti Ranking.
      await expect(names(section)).toHaveCount(2);
      await expect(names(section).filter({ hasText: /^Dimas$/ })).toHaveCount(
        1,
      );
      const card = section.getByRole("group", {
        name: "Rincian Dimas Prakoso",
      });
      await expect(card).toBeVisible();
      await expect(
        card.getByRole("link", { name: "Buka detail agen" }),
      ).toHaveAttribute("href", "/sidak/agents/peer-1");

      // Kartu agen yang sedang dibuka tidak menautkan ke halaman ini lagi.
      await dot(section, AGENT_NAME).tap();
      const own = section.getByRole("group", { name: `Rincian ${AGENT_NAME}` });
      await expect(own).toBeVisible();
      await expect(own.getByRole("link")).toHaveCount(0);
    });
  });

  test.describe("gerak dikurangi", () => {
    test.use({ reducedMotion: "reduce" });

    test("tanpa denyut, cincin penanda tetap tampil", async ({ page }) => {
      await open(page, { width: 1440, height: 1000 });
      const section = matrixSection(page);
      await section.locator("svg").scrollIntoViewIfNeeded();
      await expect(section.locator("svg")).toHaveAttribute(
        "data-in-view",
        "true",
      );
      await expect(section.locator(".matrix-focus-ring")).toBeVisible();
      expect(await pulseAnimations(section)).toEqual([]);
    });
  });

  test("Ringkasan tanpa matriks; ranking baru diminta saat tab Matriks dibuka", async ({
    page,
  }) => {
    const audit = await open(
      page,
      { width: 1440, height: 1000 },
      {},
      { matrixTab: false },
    );
    const tabs = page
      .getByRole("tablist", { name: "Bagian profil agen" })
      .getByRole("tab");
    await expect(tabs).toHaveText([
      "Ringkasan",
      "Tren",
      "Matriks",
      /^Temuan/,
      "Heatmap",
      "Simulasi",
    ]);
    await expect(
      page.getByRole("heading", { name: "Skor per bulan" }),
    ).toBeVisible();
    await expect(matrixSection(page)).toHaveCount(0);
    expect(audit.mockedApi).not.toContain("ranking");

    await tabs.filter({ hasText: "Matriks" }).click();
    const panel = page.getByRole("tabpanel", { name: "Matriks" });
    // Rentang bulan bisa diubah di tab ini juga (sama dengan tab Tren).
    await expect(
      panel.getByRole("button", { name: /^Rentang bulan matriks:/ }),
    ).toBeVisible();
    await expect(matrixSection(page).locator("svg")).toBeVisible();
    expect(audit.mockedApi).toContain("ranking");
  });

  test("agen yang membuka profilnya sendiri tidak melihat matriks dan tidak meminta ranking", async ({
    page,
  }) => {
    const audit = await open(
      page,
      { width: 1440, height: 1000 },
      // Alamat ?tab=matrix dari agen jatuh ke Ringkasan.
      { role: "agent", ownPesertaId: AGENT_ID, query: "?tab=matrix" },
      { matrixTab: false },
    );
    await expect(
      page.getByRole("heading", { name: "Skor per bulan" }),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Ringkasan" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { name: "Matriks" })).toHaveCount(0);
    await expect(matrixSection(page)).toHaveCount(0);
    expect(audit.mockedApi).not.toContain("ranking");
    expect(audit.blockedApi).toEqual([]);
  });

  test("agen tanpa audit di rentang ini belum punya titik di matriks", async ({
    page,
  }) => {
    await open(
      page,
      { width: 1440, height: 1000 },
      { rankingAgents: RANKING.slice(1) },
    );
    await expect(matrixSection(page)).toContainText(
      "Agen ini belum punya audit Call di Tim Call pada rentang ini, jadi belum ada titiknya di matriks.",
    );
    await expect(matrixSection(page).locator("svg")).toHaveCount(0);
  });

  test("tim agen tidak diketahui: matriks memakai semua tim dan menyebutnya", async ({
    page,
  }) => {
    const audit = await open(
      page,
      { width: 1440, height: 1000 },
      { quickviewPayload: quickview(null) },
    );
    await expect(matrixSection(page)).toContainText(
      "dibanding 4 agen lain di semua tim, layanan Call",
    );
    // StrictMode di dev bisa mengirim permintaan yang sama dua kali; yang
    // diperiksa: tidak ada permintaan dengan folder lain (mis. tebakan tim).
    const folders = new Set(
      (audit.rankingQueries ?? []).map((q) =>
        new URLSearchParams(q).get("folder"),
      ),
    );
    expect([...folders]).toEqual(["ALL"]);
  });

  test("ranking yang gagal dimuat bisa dicoba lagi", async ({ page }) => {
    const audit = await open(
      page,
      { width: 1440, height: 1000 },
      { rankingFailStatus: 500 },
    );
    const section = matrixSection(page);
    await expect(section.getByRole("alert")).toContainText(
      "Matriks belum bisa dimuat",
    );
    const before = audit.rankingQueries?.length ?? 0;
    await section.getByRole("button", { name: "Coba lagi" }).click();
    await expect.poll(() => audit.rankingQueries?.length ?? 0).toBe(before + 1);
  });
});
