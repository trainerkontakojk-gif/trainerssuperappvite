/**
 * Ranking SIDAK — tab Matriks (plans/markdown/sidak-matriks-agen.md).
 *
 * Semua `/api` di-mock lewat `helpers/hermeticShell` (fail-closed), jadi spec
 * ini tidak menyentuh database mana pun.
 */

import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { pickSelect } from "./helpers/pickSelect";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

const YEAR = new Date().getFullYear();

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

async function openMatrix(page: Page): Promise<ShellAudit> {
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
            rankings: ROWS,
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
      "Prioritas coaching": ["Agent Fatal"],
      "Banyak salah kecil": ["Agent Ringan"],
      "Sedikit tapi berat": ["Agent Berat"],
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
      "Banyak salah kecil": ["Agent Ringan", "Agent Rapi"],
      Pertahankan: [],
    });

    // Satu parameter: Ringan tidak punya temuan Verifikasi data.
    await matrix.getByRole("button", { name: "Jumlah" }).click();
    await pickSelect(page, "Parameter", "Verifikasi data (kritikal)");
    await expectQuadrants(page, {
      "Prioritas coaching": ["Agent Fatal"],
      "Sedikit tapi berat": ["Agent Berat"],
      Pertahankan: ["Agent Ringan", "Agent Rapi"],
    });
    await expect(quadrant(page, "Sedikit tapi berat")).toContainText(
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
    await expect(quadrant(page, "Prioritas coaching")).toBeVisible();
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
