/**
 * Ranking SIDAK — tab Matriks (plans/markdown/sidak-matriks-agen.md).
 *
 * Semua `/api` di-mock lewat `helpers/hermeticShell` (fail-closed), jadi spec
 * ini tidak menyentuh database mana pun.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { withPositions } from "./helpers/rankingPositions";
import {
  expectVerticalAxisLabelOnPage,
  printedIncludes,
  readPdfPages,
} from "./helpers/pdfReadback";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { pickSelect } from "./helpers/pickSelect";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

// Jam dipatok: tahun bawaan SIDAK pindah ke tahun berikutnya sejak 16 Desember.
const NOW = new Date("2026-12-15T05:00:00.000Z");
const YEAR = 2026;

const agent = (
  agentId: string,
  nama: string,
  score: number,
  sessions: number,
  parameterFindings: Record<string, number>,
  rank: number,
) => ({
  agentId,
  nama,
  batch: "Batch A",
  tim: "Tim Call",
  defects: Object.values(parameterFindings).reduce((a, b) => a + b, 0),
  score,
  hasCritical: (parameterFindings["Verifikasi data"] ?? 0) > 0,
  criticalFindings: parameterFindings["Verifikasi data"] ?? 0,
  sessions,
  parameterFindings,
  rank,
});

// Rata-rata temuan = (20 + 18 + 2 + 4) / 4 = 11; garis skor = target 95.
const ROWS = [
  agent("fatal", "Agent Fatal", 80, 10, { Salam: 5, "Verifikasi data": 15 }, 1),
  agent("ringan", "Agent Ringan", 97, 6, { Salam: 18 }, 2),
  agent("berat", "Agent Berat", 88, 4, { "Verifikasi data": 2 }, 4),
  agent("rapi", "Agent Rapi", 99, 2, { Salam: 4 }, 3),
];

// Sepuluh agen berdempetan: tidak semua nama muat di grafik layar.
const FIRST = [
  "Ani",
  "Budi",
  "Cici",
  "Dedi",
  "Euis",
  "Fajri",
  "Gani",
  "Hana",
  "Iwan",
  "Joni",
];
const CROWDED = [
  ...FIRST.map((first, i) =>
    agent(
      `c${i}`,
      `${first} Uji`,
      96 + i * 0.05,
      5,
      { Salam: 3 + (i % 2) },
      i + 2,
    ),
  ),
  agent("jauh", "Kiki Jauh", 80, 8, { Salam: 20 }, 1),
];
const SHORT_NAMES = CROWDED.map(({ nama }) => {
  const [first, second] = nama.split(" ");
  return `${first} ${second![0]}.`;
});
// 60 agen: daftar nama tidak muat di kolom kanan slide matriks.
const MANY = Array.from({ length: 60 }, (_, i) =>
  agent(
    `m${i}`,
    `Agen Panjang Nomor ${String(i + 1).padStart(2, "0")}`,
    86 + (i % 15),
    6,
    { Salam: i % 9 },
    i + 1,
  ),
);
const MONTH = 12;
const pad2 = (n: number) => String(n).padStart(2, "0");

async function openMatrix(page: Page, rows = ROWS): Promise<ShellAudit> {
  const audit = await openHermeticShell(page, {
    path: "/sidak/ranking",
    apiMocks: [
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
            rankings: withPositions(rows),
            periods: [{ id: "period-1", month: 5, year: YEAR }],
            folders: [],
            availableYears: [YEAR],
            comparison: null,
            parameters: [
              { name: "Salam", category: "non_critical" },
              { name: "Verifikasi data", category: "critical" },
            ],
          },
        },
      },
    ],
    waitForUrl: /\/sidak\/ranking(\?|$)/,
  });
  await waitForMockedApi(audit, ["/sidak/ranking?"]);
  // Tabel tetap tab bawaan.
  await expect(page.getByRole("tab", { name: "Tabel" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("region", { name: "Daftar ranking agen" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Matriks" }).click();
  await expect(
    page.getByRole("region", { name: "Matriks agen" }),
  ).toBeVisible();
  return audit;
}

const quadrant = (page: Page, name: string) =>
  page.getByRole("group", { name: new RegExp(`^${name}`) });

async function expectQuadrants(page: Page, expected: Record<string, string[]>) {
  for (const [name, agents] of Object.entries(expected)) {
    const list = quadrant(page, name).getByRole("button");
    await expect(list).toHaveText(agents.map((a) => new RegExp(`^${a}`)));
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

test.describe("Ranking SIDAK: matriks agen (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("menaruh agen di kuadran menurut skor dan temuan, lalu membuka rinciannya", async ({
    page,
  }) => {
    const audit = await openMatrix(page);
    const matrix = page.getByRole("region", { name: "Matriks agen" });
    const chart = matrix.getByRole("group", { name: /^Grafik skor QA/ });

    await expectQuadrants(page, {
      "Skor rendah, banyak temuan": ["Agent Fatal"],
      "Kurangi Temuan": ["Agent Ringan"],
      "Tingkatkan Skor": ["Agent Berat"],
      Pertahankan: ["Agent Rapi"],
    });
    await expect(matrix).toContainText("1 dari 4 agen");

    // Kotak sama besar (bawaan): kedua garis tengah tepat di tengah plot.
    const plot = matrix.locator("[data-plot-area]");
    const split = async (axis: "x" | "y") =>
      Number(
        await matrix.locator(`[data-split=${axis}]`).getAttribute(`data-pos`),
      );
    const box = {
      x: Number(await plot.getAttribute("x")),
      y: Number(await plot.getAttribute("y")),
      w: Number(await plot.getAttribute("width")),
      h: Number(await plot.getAttribute("height")),
    };
    expect(await split("x")).toBeCloseTo(box.x + box.w / 2, 0);
    expect(await split("y")).toBeCloseTo(box.y + box.h / 2, 0);
    await matrix.getByRole("button", { name: "Skala asli" }).click();
    expect(await split("x")).not.toBeCloseTo(box.x + box.w / 2, 0);

    // Titik bisa dibuka dengan keyboard dan menautkan ke detail agen.
    const dot = chart.getByRole("button", {
      name: "Agent Fatal: skor 80,0, 20 temuan",
    });
    await dot.focus();
    await page.keyboard.press("Enter");
    const card = matrix.getByRole("group", { name: "Rincian Agent Fatal" });
    await expect(card).toContainText("10 sesi audit");
    await expect(card).toContainText("Verifikasi data");
    await expect(
      card.getByRole("link", { name: "Buka detail agen" }),
    ).toHaveAttribute("href", "/sidak/agents/fatal");

    // Per sesi audit: Rapi (4 temuan / 2 sesi) di atas rata-rata 1,875.
    await matrix.getByRole("button", { name: "Per sesi audit" }).click();
    await expectQuadrants(page, {
      "Kurangi Temuan": ["Agent Ringan", "Agent Rapi"],
      Pertahankan: [],
    });

    // Satu parameter: Ringan tidak punya temuan Verifikasi data.
    await matrix.getByRole("button", { name: "Jumlah" }).click();
    await pickSelect(page, "Parameter", "Verifikasi data (kritikal)");
    await expectQuadrants(page, {
      "Skor rendah, banyak temuan": ["Agent Fatal"],
      "Tingkatkan Skor": ["Agent Berat"],
      Pertahankan: ["Agent Ringan", "Agent Rapi"],
    });
    await expect(quadrant(page, "Tingkatkan Skor")).toContainText(
      "bukan karena parameter ini",
    );

    // Cari agen: daftar kuadran tetap lengkap, titik lain diredupkan.
    await matrix.getByLabel("Cari agen").fill("ringan");
    await expect(
      chart.getByRole("button", { name: /^Agent Ringan:/ }),
    ).toHaveAttribute("data-dim", "false");
    await expect(
      chart.getByRole("button", { name: /^Agent Fatal:/ }),
    ).toHaveAttribute("data-dim", "true");
    expectHermetic(audit);
  });

  test("di layar 360px matriks dan daftar kuadran tidak melebar ke samping", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const audit = await openMatrix(page);
    await expect(quadrant(page, "Skor rendah, banyak temuan")).toBeVisible();
    const overflow = await page.evaluate(() => {
      const scroller =
        document.querySelector("main") ?? document.documentElement;
      return scroller.scrollWidth - scroller.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    // Nama yang tidak muat di grafik tetap ada di daftar kuadran.
    await expect(
      quadrant(page, "Pertahankan").getByRole("button", {
        name: /^Agent Rapi/,
      }),
    ).toBeVisible();
    expectHermetic(audit);
  });
});

test.describe("Ranking SIDAK: nama dan unduhan matriks (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("Tampilkan semua nama memaksa setiap nama tampil di grafik", async ({
    page,
  }) => {
    const audit = await openMatrix(page, CROWDED);
    const matrix = page.getByRole("region", { name: "Matriks agen" });
    const names = matrix.locator("text[data-name]");
    await expect(matrix).toContainText("nama tidak muat di grafik");
    expect(await names.count()).toBeLessThan(CROWDED.length);
    await matrix
      .getByRole("checkbox", { name: "Tampilkan semua nama" })
      .check();
    await expect(names).toHaveCount(CROWDED.length);
    await expect(matrix).toContainText("Semua nama tampil di grafik.");
    expectHermetic(audit);
  });

  test("PowerPoint menanyakan tabel ranking dan memuat semua nama di slide matriks", async ({
    page,
  }, testInfo) => {
    const audit = await openMatrix(page, CROWDED);
    await pickSelect(page, "Parameter", "Salam");

    const download = async (
      format: "PowerPoint" | "PDF",
      withTable: boolean,
    ) => {
      await page.getByRole("button", { name: "Unduh", exact: true }).click();
      await page
        .getByRole("menuitem", { name: new RegExp(`^${format}`) })
        .click();
      const dialog = page.getByRole("dialog", { name: `Unduh ${format}` });
      await expect(
        dialog.getByRole("radio", { name: "Hanya matriks" }),
      ).toBeChecked();
      if (withTable)
        await dialog
          .getByRole("radio", { name: "Matriks dan tabel ranking" })
          .check();
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        dialog.getByRole("button", { name: "Unduh", exact: true }).click(),
      ]);
      await expect(dialog).toBeHidden();
      const path = testInfo.outputPath(file.suggestedFilename());
      await file.saveAs(path);
      return { name: file.suggestedFilename(), path };
    };

    const onlyMatrix = await download("PowerPoint", false);
    expect(onlyMatrix.name).toBe(
      `ranking-sidak-call-${YEAR}-01-${pad2(MONTH)}.pptx`,
    );
    const listing = execFileSync("unzip", ["-l", onlyMatrix.path], {
      encoding: "utf8",
    });
    expect(listing).toContain("ppt/slides/slide1.xml");
    expect(listing).not.toContain("ppt/slides/slide2.xml");
    const slide1 = execFileSync(
      "unzip",
      ["-p", onlyMatrix.path, "ppt/slides/slide1.xml"],
      {
        encoding: "utf8",
      },
    );
    for (const name of SHORT_NAMES)
      expect(slide1).toContain(`<a:t>${name}</a:t>`);
    // Daftar kuadran di kanan memuat nama lengkap, tanpa "+n agen lainnya".
    for (const { nama } of CROWDED)
      expect(slide1).toContain(`<a:t>${nama}</a:t>`);
    expect(slide1).not.toContain("lainnya");
    expect(slide1).toContain("Skor rendah, banyak temuan");
    expect(slide1).toContain("Kurangi Temuan");
    expect(slide1).toContain("Tingkatkan Skor");
    // Judul kuadran berwarna sama dengan layar: Kurangi Temuan biru, Tingkatkan Skor amber.
    const titleRun = (color: string, title: string) =>
      new RegExp(
        `<a:r>(?:(?!</a:r>).)*val="${color}"(?:(?!</a:r>).)*<a:t>${title}</a:t>`,
        "s",
      );
    expect(slide1).toMatch(titleRun("1D4ED8", "Kurangi Temuan"));
    expect(slide1).toMatch(titleRun("B45309", "Tingkatkan Skor"));
    // Pilihan di tab Matriks ikut ke file.
    expect(slide1).toContain("Salam");
    expect(slide1).not.toContain("<p:pic>");
    expect(slide1).toMatch(/Jumlah temuan -(?:>|&gt;) lebih banyak/);
    expect(slide1).toContain("Skor QA, makin ke kanan makin tinggi");
    expect(slide1).toContain("Garis jumlah temuan:");
    expect(slide1).not.toContain("makin ke atas makin banyak");

    const withTable = await download("PowerPoint", true);
    const slide2 = execFileSync(
      "unzip",
      ["-p", withTable.path, "ppt/slides/slide2.xml"],
      {
        encoding: "utf8",
      },
    );
    expect(slide2).toContain("<a:tbl>");
    expect(slide2).toContain("<a:t>Ani Uji</a:t>");
    expect(slide2).toContain(
      "Urutan: temuan terbanyak, lalu skor QA terendah.",
    );

    const pdf = await download("PDF", true);
    expect(pdf.name).toBe(`ranking-sidak-call-${YEAR}-01-${pad2(MONTH)}.pdf`);
    const read = readPdfPages(readFileSync(pdf.path));
    const pages = read.texts;
    expect(pages).toHaveLength(2);
    expect(pages[0]!).toContain("Jumlah temuan -> lebih banyak");
    expectVerticalAxisLabelOnPage(
      read.contents[0]!,
      "Jumlah temuan -> lebih banyak",
    );
    expect(pages[0]!).toContain("Skor QA, makin ke kanan makin tinggi");
    expect(pages[0]!).toContain("Garis jumlah temuan:");
    expect(pages[0]!).not.toContain("makin ke atas makin banyak");
    for (const name of SHORT_NAMES)
      expect(printedIncludes(pages[0]!, name)).toBe(true);
    expect(printedIncludes(pages[1]!, "Kiki Jauh")).toBe(true);
    expectHermetic(audit);
  });

  test("bila daftar nama tidak muat, nama lengkap pindah ke slide berikutnya", async ({
    page,
  }, testInfo) => {
    const audit = await openMatrix(page, MANY);
    await page.getByRole("button", { name: "Unduh", exact: true }).click();
    await page.getByRole("menuitem", { name: /^PowerPoint/ }).click();
    const dialog = page.getByRole("dialog", { name: "Unduh PowerPoint" });
    await expect(dialog).toContainText("2 slide");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Unduh", exact: true }).click(),
    ]);
    const path = testInfo.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    const listing = execFileSync("unzip", ["-l", path], { encoding: "utf8" });
    expect(listing).not.toContain("ppt/slides/slide3.xml");
    const slide1 = execFileSync("unzip", ["-p", path, "ppt/slides/slide1.xml"], {
      encoding: "utf8",
    });
    expect(slide1).toContain("slide berikutnya");
    expect(slide1).not.toContain("lainnya");
    const slide2 = execFileSync("unzip", ["-p", path, "ppt/slides/slide2.xml"], {
      encoding: "utf8",
    });
    expect(slide2).toContain("Nama agen per kuadran");
    for (const { nama } of MANY) expect(slide2).toContain(`. ${nama}</a:t>`);
    expectHermetic(audit);
  });
});
