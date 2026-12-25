/**
 * Ranking agen SIDAK — halaman `/sidak/ranking`.
 *
 * Semua `/api` di-mock lewat `helpers/hermeticShell` (fail-closed), jadi spec
 * ini tidak menyentuh database mana pun. Menggantikan kontrak jsdom di
 * `sidak-ranking-fatal-badge.test.tsx`: pergerakan posisi, label filter dan
 * navigasi agen, serta peringkat unik dari backend.
 */

import { expect, test, type Page } from "@playwright/test";
import { withPositions } from "./helpers/rankingPositions";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { selectTrigger, selectValue } from "./helpers/pickSelect";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

// Jam browser dipatok ke 12.00 WIB, 15 Desember 2026 (lihat beforeEach), jadi
// tahun dan bulan bawaan halaman tidak ikut jam nyata. Sejak 16 Desember
// tahun bawaan SIDAK pindah ke tahun periode QA berikutnya.
const NOW = new Date("2026-12-15T05:00:00.000Z");
const YEAR = 2026;

type RankingRow = {
  agentId: string;
  nama: string;
  batch: string;
  tim?: string;
  defects: number;
  score: number;
  hasCritical: boolean;
  criticalFindings?: number;
  rank: number;
  rankChange?: number | null;
  foto_url?: string | null;
  photo_frame?: { x: number; y: number } | null;
};

const MONTH = 12;
const pad2 = (n: number) => String(n).padStart(2, "0");

const MOVEMENT_ROWS: RankingRow[] = [
  {
    rank: 2,
    agentId: "agent-normal",
    nama: "Agent Normal",
    batch: "Batch A",
    defects: 3,
    score: 98.5,
    hasCritical: false,
    rankChange: 0,
  },
  {
    rank: 1,
    agentId: "agent-fatal",
    nama: "Agent Fatal",
    batch: "Batch A",
    defects: 10,
    score: 75,
    hasCritical: true,
    rankChange: 1,
  },
];

const TIE_ROWS: RankingRow[] = [
  {
    agentId: "tie-a",
    nama: "Agent Tie A",
    batch: "Batch A",
    defects: 10,
    score: 90,
    criticalFindings: 2,
    rank: 1,
    hasCritical: true,
  },
  {
    agentId: "tie-b",
    nama: "Agent Tie B",
    batch: "Batch A",
    defects: 10,
    score: 80,
    criticalFindings: 1,
    rank: 2,
    hasCritical: true,
  },
  {
    agentId: "tie-c",
    nama: "Agent Tie C",
    batch: "Batch A",
    defects: 10,
    score: 85,
    criticalFindings: 1,
    rank: 3,
    hasCritical: true,
  },
  {
    agentId: "tie-d",
    nama: "Agent Tie D",
    batch: "Batch A",
    defects: 3,
    score: 99,
    rank: 4,
    hasCritical: false,
  },
];

const rankingMocks = (
  rankings: RankingRow[],
  availableServices?: string[],
  comparison: { label: string } | null = null,
  changes?: Parameters<typeof withPositions>[1],
): ApiMock[] => [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: { success: true, data: {} },
  },
  {
    method: "GET",
    path: "/api/v1/sidak/ranking",
    body: {
      success: true,
      data: {
        rankings: withPositions(rankings, changes),
        periods: [
          { id: "period-1", month: 5, year: YEAR, label: `05/${YEAR}` },
        ],
        folders: [],
        availableYears: [YEAR - 1, YEAR],
        ...(availableServices ? { availableServices } : {}),
        comparison,
      },
    },
  },
];

async function openRanking(
  page: Page,
  rankings: RankingRow[],
  path = "/sidak/ranking",
  availableServices?: string[],
  comparison: { label: string } | null = null,
  changes?: Parameters<typeof withPositions>[1],
): Promise<ShellAudit> {
  const audit = await openHermeticShell(page, {
    path,
    apiMocks: rankingMocks(rankings, availableServices, comparison, changes),
    // The router may drop invalid search params, so match the pathname only.
    waitForUrl: /\/sidak\/ranking(\?|$)/,
  });
  await waitForMockedApi(audit, ["/sidak/ranking?"]);
  await expect(
    page.getByRole("heading", { level: 1, name: "Ranking" }),
  ).toBeVisible();
  return audit;
}

const rankingTable = (page: Page) =>
  page.getByRole("region", { name: "Daftar ranking agen" });

// Match on the agent link, not row text: a tie note names the peer agent too.
const rowFor = (page: Page, name: string) =>
  rankingTable(page)
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name, exact: true }) });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

test.describe("Ranking agen SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("memisahkan perubahan posisi dan tidak menampilkan label Fatal", async ({
    page,
  }) => {
    const audit = await openRanking(page, MOVEMENT_ROWS);

    const request = audit.mockedApi.find((entry) =>
      entry.includes("/sidak/ranking?"),
    );
    // Periode mengikuti rentang bulan cakupan bersama (bawaan Jan–bulan ini).
    expect(request).toContain("period=range");
    expect(request).toContain("startMonth=1");
    expect(request).toContain(`endMonth=${MONTH}`);
    expect(request).toContain("service_type=call");
    expect(request).toContain(`year=${YEAR}`);

    await expect(
      rankingTable(page).getByRole("columnheader", {
        name: "Perubahan posisi",
      }),
    ).toBeVisible();

    // Temuan terbanyak di posisi 1; naik satu posisi dari posisi 2.
    const fatal = rowFor(page, "Agent Fatal");
    await expect(fatal.getByRole("cell").first()).toHaveText("1");
    await expect(fatal).toContainText("75,0%");
    await expect(
      fatal.getByText("Naik 1", { exact: false }).last(),
    ).toBeVisible();

    const normal = rowFor(page, "Agent Normal");
    await expect(normal.getByRole("cell").first()).toHaveText("2");
    await expect(normal).toContainText("98,5%");
    await expect(
      normal.getByText("Tetap", { exact: true }).last(),
    ).toBeVisible();

    // `hasCritical` tidak lagi dirender sebagai label "Fatal".
    await expect(page.getByText("Fatal", { exact: true })).toHaveCount(0);
    expectHermetic(audit);
  });

  test("di layar mobile baris agen ringkas: perubahan posisi, temuan, skor", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const audit = await openRanking(page, MOVEMENT_ROWS);

    // Kolom tabel disembunyikan di mobile; tiap baris memuat angka utamanya
    // (redesign mobile tahap 3: satu baris 60px per agen).
    await expect(
      rankingTable(page).getByRole("columnheader", {
        name: "Perubahan posisi",
      }),
    ).toBeHidden();
    const fatal = rowFor(page, "Agent Fatal");
    const move = fatal.getByTestId("rank-change-short");
    await expect(move).toBeVisible();
    // Arah ditulis dengan kata di samping panah; warna menyatakan membaik
    // atau memburuk (naik di urutan temuan terbanyak = memburuk).
    await expect(move).toHaveText("▲ Naik 1");
    await expect(move).toHaveClass(/\btext-destructive-text\b/);
    // Kalimat lengkap tetap ada untuk pembaca layar.
    await expect(
      fatal.getByRole("cell", { name: /Naik 1/ }),
    ).toHaveCount(1);
    await expect(fatal.getByRole("cell", { name: "Temuan 10" })).toBeVisible();
    await expect(
      fatal.getByRole("cell", { name: "Skor QA 75,0%" }),
    ).toBeVisible();
    // Satu tim terpilih (bawaan) sudah tertulis di filter, tidak diulang.
    await expect(
      fatal.getByText("Batch A").filter({ visible: true }),
    ).toHaveCount(0);
    const box = await fatal.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(72);
    await page.screenshot({ path: testInfo.outputPath("ranking-375.png") });
    // Cek hermetic sebelum pindah halaman; detail agen sengaja tidak di-mock.
    expectHermetic(audit);

    // Seluruh baris bisa diketuk, bukan hanya nama (review desain 12 Des,
    // temuan 1): ketukan di sisi kanan baris, di atas angka skor, membuka
    // profil agen.
    await page.mouse.click(box!.x + box!.width - 12, box!.y + box!.height / 2);
    await expect(page).toHaveURL(/\/sidak\/agents\/agent-fatal$/);
  });

  test("di layar 768px (tablet) Ranking memakai tata letak HP yang sama", async ({
    page,
  }) => {
    // Satu batas HP untuk semua halaman: < 1024px (review desain 12 Des,
    // temuan 10). Sebelumnya Ranking sudah jadi tabel mulai 768px.
    await page.setViewportSize({ width: 768, height: 1024 });
    const audit = await openRanking(page, MOVEMENT_ROWS);
    await expect(
      rankingTable(page).getByRole("columnheader", {
        name: "Perubahan posisi",
      }),
    ).toBeHidden();
    await expect(
      rowFor(page, "Agent Fatal").getByTestId("rank-change-short"),
    ).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(
      rankingTable(page).getByRole("columnheader", {
        name: "Perubahan posisi",
      }),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("filter berlabel dan nama agen bisa dibuka dengan keyboard", async ({
    page,
  }) => {
    const audit = await openRanking(page, MOVEMENT_ROWS);

    const filters = page.getByRole("region", { name: "Filter ranking" });
    for (const label of ["Layanan", "Tahun", "Tim"]) {
      await expect(selectTrigger(filters, label)).toBeVisible();
    }
    await expect(
      filters.getByRole("button", { name: /^Rentang bulan/ }),
    ).toBeVisible();
    await expect(filters.getByRole("combobox", { name: "Periode" })).toHaveCount(0);
    await expect(selectValue(selectTrigger(filters, "Layanan"))).toHaveText(
      "Call",
    );

    const agentLink = rankingTable(page).getByRole("link", {
      name: "Agent Normal",
    });
    await expect(agentLink).toHaveAttribute(
      "href",
      "/sidak/agents/agent-normal",
    );
    // Cek hermetic sebelum pindah halaman; detail agen sengaja tidak di-mock.
    expectHermetic(audit);

    await agentLink.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/sidak\/agents\/agent-normal$/);
  });

  test("nomor unik dan mengikuti urutan yang dipilih lewat judul kolom", async ({
    page,
  }) => {
    const audit = await openRanking(page, TIE_ROWS);

    const names = rankingTable(page).getByRole("row").getByRole("link");
    const expectOrder = async (expected: string[]) => {
      await expect(names).toHaveText(expected.map((n) => `Agent Tie ${n}`));
      for (const [index, n] of expected.entries()) {
        await expect(
          rowFor(page, `Agent Tie ${n}`).getByRole("cell").first(),
        ).toHaveText(String(index + 1));
      }
    };

    // Temuan sama: skor terendah lebih dulu; temuan kritikal tidak ikut.
    await expectOrder(["B", "C", "A", "D"]);
    await expect(rankingTable(page)).not.toContainText(/Berbagi\s+peringkat/);
    await expect(
      page.getByText("Urutan: temuan terbanyak, lalu skor QA terendah.", {
        exact: true,
      }),
    ).toBeVisible();

    const header = (name: string) =>
      rankingTable(page).getByRole("button", { name });
    await header("Temuan").click();
    await expectOrder(["D", "A", "C", "B"]);
    await expect(
      page.getByText("Urutan: temuan paling sedikit, lalu skor QA tertinggi.", {
        exact: true,
      }),
    ).toBeVisible();
    await header("Rata-rata Skor QA").click();
    await expectOrder(["D", "A", "C", "B"]);
    await header("Rata-rata Skor QA").click();
    await expectOrder(["B", "C", "A", "D"]);
    await header("Agen").click();
    await expectOrder(["A", "B", "C", "D"]);
    // Tombol Urutkan hanya untuk HP; laptop cukup judul kolom.
    await expect(page.getByRole("button", { name: /^Urutkan/ })).toBeHidden();
    expectHermetic(audit);
  });

  test("link dari dashboard membuka ranking dengan layanan dan tahun yang sama", async ({
    page,
  }) => {
    const previousYear = YEAR - 1;
    const audit = await openRanking(
      page,
      MOVEMENT_ROWS,
      `/sidak/ranking?service_type=chat&year=${previousYear}`,
    );

    const filters = page.getByRole("region", { name: "Filter ranking" });
    await expect(selectValue(selectTrigger(filters, "Layanan"))).toHaveText(
      "Chat",
    );
    await expect(selectValue(selectTrigger(filters, "Tahun"))).toHaveText(
      String(previousYear),
    );

    // Every ranking request uses the linked filters; no Call fetch first.
    const requests = audit.mockedApi.filter((entry) =>
      entry.includes("/sidak/ranking?"),
    );
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(request).toContain("service_type=chat");
      expect(request).toContain(`year=${previousYear}`);
    }
    expectHermetic(audit);
  });

  test("leader yang terkunci ke satu layanan tidak bisa dibuka ke layanan lain lewat URL", async ({
    page,
  }) => {
    const audit = await openRanking(
      page,
      MOVEMENT_ROWS,
      "/sidak/ranking?service_type=chat",
      ["call"],
    );

    const service = selectTrigger(
      page.getByRole("region", { name: "Filter ranking" }),
      "Layanan",
    );
    await expect(selectValue(service)).toHaveText("Call");
    await expect(service).toBeDisabled();
    // The page normalises back to the only allowed service and refetches it.
    await waitForMockedApi(audit, ["service_type=call"]);
    const requests = audit.mockedApi.filter((entry) =>
      entry.includes("/sidak/ranking?"),
    );
    expect(requests.at(-1)).toContain("service_type=call");
    expectHermetic(audit);
  });

  test("query layanan atau tahun yang tidak valid diabaikan", async ({
    page,
  }) => {
    const audit = await openRanking(
      page,
      MOVEMENT_ROWS,
      "/sidak/ranking?service_type=bogus&year=20x6",
    );

    const filters = page.getByRole("region", { name: "Filter ranking" });
    await expect(selectValue(selectTrigger(filters, "Layanan"))).toHaveText(
      "Call",
    );
    await expect(selectValue(selectTrigger(filters, "Tahun"))).toHaveText(
      String(YEAR),
    );
    const requests = audit.mockedApi.filter((entry) =>
      entry.includes("/sidak/ranking?"),
    );
    for (const request of requests) {
      expect(request).toContain("service_type=call");
      expect(request).toContain(`year=${YEAR}`);
    }
    expectHermetic(audit);
  });
});

const PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>')}`;

const TEAM_ROWS: RankingRow[] = [
  { rank: 1, agentId: "t-1", nama: "Andi", batch: "Batch A", tim: "Tim Sari", defects: 9, score: 84, hasCritical: true, criticalFindings: 2, rankChange: 1 },
  { rank: 2, agentId: "t-2", nama: "Bela", batch: "Batch A", tim: "Tim Andi", defects: 7, score: 88, hasCritical: false, criticalFindings: 0, rankChange: 0 },
  { rank: 3, agentId: "t-3", nama: "Caca", batch: "Batch B", tim: "Tim Sari", defects: 4, score: 93, hasCritical: false, criticalFindings: 0, rankChange: -2 },
  { rank: 4, agentId: "t-4", nama: "Dodi", batch: "Batch B", tim: "Tim Andi", defects: 2, score: 97, hasCritical: false, criticalFindings: 0, rankChange: null },
];

test.describe("Ranking SIDAK: pembanding dan Unduh Excel (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("tanpa segmen tampilan; baris jumlah menyebut periode pembanding", async ({
    page,
  }) => {
    const audit = await openRanking(page, TEAM_ROWS, undefined, undefined, {
      label: `Jan–Sep ${YEAR}`,
    });
    await expect(page.getByRole("group", { name: "Tampilan ranking" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Per tim leader" })).toHaveCount(0);
    await expect(page.getByTestId("ranking-count")).toHaveText(
      `4 agen · perubahan posisi dibanding Jan–Sep ${YEAR}`,
    );
    expectHermetic(audit);
  });

  test("tanpa periode pembanding, Perubahan posisi tetap berisi keterangan", async ({
    page,
  }) => {
    const audit = await openRanking(page, TIE_ROWS);
    await expect(page.getByTestId("ranking-count")).toContainText(
      "belum ada periode pembanding",
    );
    await expect(rowFor(page, "Agent Tie A")).toContainText("Tanpa pembanding");
    expectHermetic(audit);
  });

  test("Unduh > Excel di kepala halaman menyimpan baris ranking yang tampil", async ({
    page,
  }) => {
    const audit = await openRanking(page, TEAM_ROWS);
    const header = page.locator("header").filter({
      has: page.getByRole("heading", { level: 1, name: "Ranking" }),
    });
    const downloadPromise = page.waitForEvent("download");
    await header.getByRole("button", { name: "Unduh", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Excel/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(
      `ranking-sidak-call-${YEAR}-01-${pad2(MONTH)}.xlsx`,
    );

    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(await download.path());
    const sheet = workbook.worksheets[0];
    const rows: unknown[][] = [];
    sheet.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    expect(rows[0]).toEqual([
      "Peringkat",
      "Agen",
      "Tim",
      "Batch",
      "Temuan",
      "Skor QA",
      "Kritikal",
      "Perubahan posisi",
    ]);
    expect(rows.slice(1)).toEqual([
      [1, "Andi", "Tim Sari", "Batch A", 9, 84, 2, "Naik 1"],
      [2, "Bela", "Tim Andi", "Batch A", 7, 88, 0, "Tetap"],
      [3, "Caca", "Tim Sari", "Batch B", 4, 93, 0, "Turun 2"],
      [4, "Dodi", "Tim Andi", "Batch B", 2, 97, 0, "Baru"],
    ]);

    expectHermetic(audit);
  });

  test("kritikal tidak lagi ditampilkan di daftar ranking", async ({ page }) => {
    const audit = await openRanking(page, TEAM_ROWS);
    await expect(
      rankingTable(page).getByRole("columnheader", { name: "Temuan" }),
    ).toBeVisible();
    await expect(rankingTable(page)).not.toContainText(/kritikal/i);
    expectHermetic(audit);
  });

  test("HP: tombol Urutkan, naik turun per urutan, foto, dan judul kolom di dalam kartu", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openRanking(
      page,
      TEAM_ROWS.map((row) =>
        row.nama === "Caca"
          ? { ...row, foto_url: PHOTO, photo_frame: { x: 40, y: 20 } }
          : row,
      ),
      "/sidak/ranking?tim=ALL",
      undefined,
      { label: `Jan–Nov ${YEAR}` },
      { least_findings: { Andi: -1, Bela: 0, Caca: 2, Dodi: null } },
    );
    const names = rankingTable(page).getByRole("link");
    await expect(names).toHaveText(["Andi", "Bela", "Caca", "Dodi"]);

    await page
      .getByRole("button", { name: "Urutkan: Prioritas coaching" })
      .click();
    const sheet = page.getByRole("dialog", { name: "Urutkan" });
    await expect(sheet.getByRole("button", { name: /^(Temuan|Skor|Nama)/ })).toHaveText([
      "Temuan paling sedikit",
      "Skor QA tertinggi",
      "Skor QA terendah",
      "Nama A–Z",
    ]);
    await sheet.getByRole("button", { name: "Temuan paling sedikit" }).click();
    await expect(sheet).toBeHidden();

    await expect(names).toHaveText(["Dodi", "Caca", "Bela", "Andi"]);
    await expect(rowFor(page, "Dodi").getByRole("cell").first()).toHaveText("1");
    const move = (name: string) =>
      rowFor(page, name).getByTestId("rank-change-short");
    await expect(move("Dodi")).toHaveText("Baru");
    await expect(move("Caca")).toHaveText("▲ Naik 2");
    await expect(move("Caca")).toHaveClass(/\btext-success\b/);
    await expect(move("Bela")).toHaveText("Tetap");
    await expect(move("Andi")).toHaveText("▼ Turun 1");
    await expect(move("Andi")).toHaveClass(/\btext-destructive-text\b/);

    // Foto dari Profiler; tanpa foto tetap inisial.
    const avatar = (name: string) =>
      rowFor(page, name).locator("[data-slot=avatar]");
    await expect(avatar("Caca").locator("img")).toBeVisible();
    await expect(avatar("Caca").locator("img")).toHaveCSS(
      "object-position",
      "40% 20%",
    );
    await expect(avatar("Andi")).toHaveText("A");

    // Judul kolom tidak menimpa baris pertama.
    const head = await page.getByTestId("ranking-mobile-head").boundingBox();
    const card = await rankingTable(page).boundingBox();
    const first = await rowFor(page, "Dodi").boundingBox();
    expect(head!.y).toBeGreaterThanOrEqual(card!.y);
    expect(head!.y + head!.height).toBeLessThanOrEqual(first!.y + 0.5);
    // Nama tim tidak terpotong.
    const team = rowFor(page, "Dodi")
      .getByText("Tim Andi · Batch B")
      .filter({ visible: true });
    await expect(team).toHaveCount(1);
    expect(
      await team.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);

    await page.screenshot({ path: testInfo.outputPath("ranking-urut-hp.png") });

    // Urutan nama tidak punya naik turun.
    await page.getByRole("button", { name: /^Urutkan/ }).click();
    await page.getByRole("button", { name: "Nama A–Z" }).click();
    await expect(names).toHaveText(["Andi", "Bela", "Caca", "Dodi"]);
    await expect(page.getByTestId("rank-change-short")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("rentang bulan memakai cakupan bersama dan dikirim ke API", async ({
    page,
  }) => {
    const audit = await openRanking(page, TEAM_ROWS);
    const filters = page.getByRole("region", { name: "Filter ranking" });
    await filters.getByRole("button", { name: /^Rentang bulan/ }).click();
    const picker = page.getByRole("dialog", { name: "Pilih rentang bulan" });
    await picker.getByRole("button", { name: "Februari", exact: true }).click();
    await picker.getByRole("button", { name: "April", exact: true }).click();
    await expect(page).toHaveURL(/dari=2/);
    await expect(page).toHaveURL(/sampai=4/);
    await expect
      .poll(() =>
        audit.mockedApi.some(
          (e) =>
            e.includes("/sidak/ranking?") &&
            e.includes("startMonth=2") &&
            e.includes("endMonth=4"),
        ),
      )
      .toBe(true);
    await expect(page.getByTestId("sidak-scope-line")).toContainText("Feb–Apr");
    expectHermetic(audit);
  });
});
