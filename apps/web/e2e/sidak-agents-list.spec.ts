import { expect, test, type Page } from "@playwright/test";
import { getSidakCalendarMonth } from "@trainers/types";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { pickSelect, selectTrigger } from "./helpers/pickSelect";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Halaman Agen SIDAK sesuai mockup "Halaman SIDAK" (hermetic): filter Status,
 * urutan skor/nama, ringkasan jumlah, dan satu baris filter di desktop.
 * Plan: plans/markdown/sidak-redesign.md.
 */

function agent(id: string, nama: string, avgScore: number | null) {
  return {
    id,
    nama,
    tim: "Tim Andi",
    batch: "batch alpha",
    batch_name: "batch alpha",
    foto_url: null,
    jabatan: null,
    avgScore,
    trend: "same",
    trendValue: null,
    atRisk: avgScore !== null && avgScore < 95,
    periodMonth: avgScore === null ? null : 9,
  };
}

const AGENTS = [
  agent("a-1", "Dewi Anggraini", 96.5),
  agent("a-2", "Bayu Saputra", 88),
  agent("a-3", "Citra Lestari", null),
  agent("a-4", "Andi Wijaya", 72.4),
  agent("a-5", "Eko Prasetyo", 99),
];

const PERIOD = {
  year: getSidakCalendarMonth().year,
  month: 9,
  latestMonth: 9,
  recordedAgents: 4,
};

function auditEntry(entry: ReturnType<typeof agent>) {
  return {
    ...entry,
    hasAuditRecord: entry.avgScore !== null,
    hasAuditHistory: entry.avgScore !== null,
    lastAuditMonth: null,
    previousAuditScore: null,
    trendMonth: null,
    findingsCount: entry.avgScore !== null ? 1 : null,
  };
}

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: { success: true, data: {} },
  },
  {
    method: "GET",
    path: "/api/v1/sidak/agents",
    body: {
      success: true,
      data: {
        agents: AGENTS.map(auditEntry),
        batches: ["batch alpha"],
        period: PERIOD,
      },
    },
  },
];

async function open(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/sidak/agents",
    apiMocks: MOCKS,
  });
  await waitForMockedApi(audit, ["/sidak/agents"]);
  await expect(page.getByText("Dewi Anggraini")).toBeVisible();
  return audit;
}

const cardNames = (page: Page) =>
  page
    .getByRole("region", { name: "Daftar agen" })
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) =>
        (link.getAttribute("aria-label") ?? "").replace(
          "Lihat detail audit ",
          "",
        ),
      ),
    );

test.describe("Daftar agen SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("periode acuan membedakan audit bersih, skor historis, dan catatan kosong", async ({
    page,
  }) => {
    const clean = {
      ...auditEntry(agent("clean", "Dewi Anggraini", 100)),
      periodMonth: 11,
      findingsCount: 0,
    };
    const scored = {
      ...auditEntry(agent("scored", "Bayu Saputra", 88)),
      periodMonth: 11,
      trend: "down",
      trendValue: -4,
      trendMonth: 9,
    };
    const older = {
      ...auditEntry(agent("older", "Eko Prasetyo", null)),
      hasAuditHistory: true,
      lastAuditMonth: 9,
      previousAuditScore: { month: 9, score: 99 },
    };
    const newer = {
      ...auditEntry(agent("newer", "Andi Wijaya", null)),
      hasAuditHistory: true,
      lastAuditMonth: 10,
      previousAuditScore: { month: 10, score: 72.4 },
    };
    const unscored = {
      ...auditEntry(agent("unscored", "Fani Putri", null)),
      hasAuditRecord: true,
      hasAuditHistory: true,
      findingsCount: 2,
      periodMonth: 11,
    };
    const never = auditEntry(agent("never", "Citra Lestari", null));
    const agents = [clean, scored, older, newer, unscored, never];
    const period = {
      year: 2025,
      month: 11,
      latestMonth: 11,
      recordedAgents: 3,
    };
    const dec = agents.map((entry) => ({
      ...entry,
      avgScore: null,
      atRisk: false,
      hasAuditRecord: false,
      lastAuditMonth: entry.periodMonth ?? entry.lastAuditMonth,
      previousAuditScore:
        entry.avgScore !== null
          ? { month: 11, score: entry.avgScore }
          : entry.previousAuditScore,
      periodMonth: null,
      findingsCount: null,
      trend: "none",
      trendValue: null,
      trendMonth: null,
    }));
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents?tahun=2025",
      apiMocks: [
        {
          method: "GET",
          path: /\/api\/v1\/sidak\/agents\?.*\bmonth=12(?:&|$)/,
          body: {
            success: true,
            data: {
              agents: dec,
              batches: [],
              period: { ...period, month: 12, recordedAgents: 0 },
            },
          },
        },
        {
          method: "GET",
          path: "/api/v1/sidak/agents",
          body: { success: true, data: { agents, batches: [], period } },
        },
        MOCKS[0]!,
      ],
    });
    await waitForMockedApi(audit, ["/sidak/agents"]);
    const card = (name: string) =>
      page.getByRole("link", { name: `Lihat detail audit ${name}` });
    await expect(
      page.getByText(/^6 agen, \d di bawah target, skor November 2025$/),
    ).toBeVisible();
    expect(audit.mockedApi).toContainEqual(
      expect.stringMatching(/\bmonth=latest(?:&|$)/),
    );
    await expect(card("Dewi Anggraini")).toHaveAttribute(
      "href",
      "/sidak/agents/clean",
    );
    await expect(card("Dewi Anggraini")).toContainText("Tim Andi");
    await expect(card("Dewi Anggraini")).toContainText("Batch Alpha");
    await expect(card("Dewi Anggraini")).toContainText(/100[.,]0?%|100%/);
    await expect(card("Dewi Anggraini")).toContainText("Tanpa temuan");
    await expect(card("Bayu Saputra")).toContainText("−4 poin");
    await expect(card("Eko Prasetyo")).toContainText(
      "Belum ada audit November",
    );
    await expect(card("Eko Prasetyo")).toContainText(/Terakhir.*Sep.*99/);
    await expect(card("Citra Lestari")).toContainText("Belum ada audit 2025");
    await expect(card("Citra Lestari")).not.toContainText(/tetap|poin/);
    await expect(card("Fani Putri")).toContainText("Skor belum tersedia");
    expect((await cardNames(page)).slice(0, 2)).toEqual([
      "Bayu Saputra",
      "Dewi Anggraini",
    ]);
    await page.getByRole("button", { name: "Skor tertinggi" }).click();
    expect((await cardNames(page)).slice(0, 2)).toEqual([
      "Dewi Anggraini",
      "Bayu Saputra",
    ]);

    await pickSelect(page, "Status", "Belum ada catatan audit November");
    expect(await cardNames(page)).toEqual([
      "Citra Lestari",
      "Eko Prasetyo",
      "Andi Wijaya",
    ]);
    await page.getByRole("button", { name: "Nama A–Z" }).click();
    expect(await cardNames(page)).toEqual([
      "Andi Wijaya",
      "Citra Lestari",
      "Eko Prasetyo",
    ]);
    await pickSelect(page, "Periode acuan", "Desember");
    await expect(
      page.getByText(/6 agen, 0 di bawah target, skor Desember 2025$/),
    ).toBeVisible();
    await expect(card("Dewi Anggraini")).toContainText(
      "Belum ada audit Desember",
    );
    await expect(card("Dewi Anggraini")).toContainText(/Terakhir.*Nov.*100/);
    await expect(card("Dewi Anggraini")).not.toContainText("Tanpa temuan");
    expectHermetic(audit);
  });

  test("respons lama bisa dicoba lagi; daftar memuat enam agen yang tersisa", async ({
    page,
  }) => {
    const agents = Array.from({ length: 30 }, (_, index) =>
      auditEntry(
        agent(
          `paged-${index}`,
          `Agen ${String(index + 1).padStart(2, "0")}`,
          96,
        ),
      ),
    );
    let allowPeriodResponse = false;
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents",
      apiMocks: [
        MOCKS[0]!,
        {
          method: "GET",
          path: "/api/v1/sidak/agents",
          body: {
            success: true,
            data: {
              agents,
              batches: ["batch alpha"],
              period: { ...PERIOD, recordedAgents: agents.length },
            },
          },
        },
      ],
      beforeNavigate: async (page) => {
        await page.route(/\/api\/v1\/sidak\/agents\?/, async (route) => {
          if (allowPeriodResponse) return route.fallback();
          await route.fulfill({
            json: { success: true, data: { agents: [], batches: [] } },
          });
        });
      },
    });
    await expect(page.getByText("Gagal memuat daftar agen")).toBeVisible();
    allowPeriodResponse = true;
    await page.getByRole("button", { name: "Coba lagi" }).click();
    const batch = selectTrigger(page, "Batch");
    await expect(batch).toHaveCount(1);
    await expect(batch).toContainText("Semua batch");
    const links = page
      .getByRole("region", { name: "Daftar agen" })
      .getByRole("link");
    await expect(links).toHaveCount(24);
    await page.getByRole("button", { name: "Muat 6 agen lagi" }).click();
    await expect(links).toHaveCount(30);
    await expect(
      page.getByRole("button", { name: /Muat \d+ agen lagi/ }),
    ).toHaveCount(0);
    expectHermetic(audit);
  });

  test("urutan bawaan skor terendah dulu; bisa tertinggi dulu dan Nama A–Z", async ({
    page,
  }) => {
    const audit = await open(page);
    const sort = page.getByRole("group", { name: "Urutkan agen" });

    await expect(
      sort.getByRole("button", { name: "Skor terendah" }),
    ).toHaveAttribute("aria-pressed", "true");
    // Belum diaudit selalu di akhir: tidak punya skor untuk dibandingkan.
    expect(await cardNames(page)).toEqual([
      "Andi Wijaya",
      "Bayu Saputra",
      "Dewi Anggraini",
      "Eko Prasetyo",
      "Citra Lestari",
    ]);

    await sort.getByRole("button", { name: "Skor tertinggi" }).click();
    expect(await cardNames(page)).toEqual([
      "Eko Prasetyo",
      "Dewi Anggraini",
      "Bayu Saputra",
      "Andi Wijaya",
      "Citra Lestari",
    ]);

    await sort.getByRole("button", { name: "Nama A–Z" }).click();
    expect(await cardNames(page)).toEqual([
      "Andi Wijaya",
      "Bayu Saputra",
      "Citra Lestari",
      "Dewi Anggraini",
      "Eko Prasetyo",
    ]);
    for (const button of await sort.getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    expectHermetic(audit);
  });

  test("filter Status menyaring per status skor dan catatan audit kosong", async ({
    page,
  }) => {
    const audit = await open(page);

    await pickSelect(page, "Status", "Perlu perhatian");
    expect(await cardNames(page)).toEqual(["Andi Wijaya"]);

    await pickSelect(page, "Status", "Sedikit di bawah target");
    expect(await cardNames(page)).toEqual(["Bayu Saputra"]);

    await pickSelect(page, "Status", "Memenuhi target");
    expect(await cardNames(page)).toEqual(["Dewi Anggraini", "Eko Prasetyo"]);

    await pickSelect(page, "Status", "Belum ada catatan audit September");
    expect(await cardNames(page)).toEqual(["Citra Lestari"]);

    await page
      .getByRole("button", { name: "Atur ulang filter" })
      .first()
      .click();
    await expect(selectTrigger(page, "Status")).toContainText("Semua status");
    expect(await cardNames(page)).toHaveLength(5);
    expectHermetic(audit);
  });

  test("ringkasan jumlah menyebut agen di bawah target", async ({ page }) => {
    const audit = await open(page);
    await expect(page.getByTestId("sidak-agents-count")).toHaveText(
      "5 agen, 2 di bawah target, skor September " + PERIOD.year,
    );
    await pickSelect(page, "Status", "Memenuhi target");
    await expect(page.getByTestId("sidak-agents-count")).toHaveText(
      "2 dari 5 agen, 2 di bawah target, skor September " + PERIOD.year,
    );
    expectHermetic(audit);
  });

  test("?status=below membuka daftar dengan filter Di bawah target 95 aktif", async ({
    page,
  }) => {
    // Tautan "Lihat N agen" di Beranda membawa filter ini di alamat.
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents?status=below",
      apiMocks: MOCKS,
    });
    await waitForMockedApi(audit, ["/sidak/agents"]);
    await expect(selectTrigger(page, "Status")).toContainText(
      "Di bawah target 95",
    );
    await expect(page.getByTestId("sidak-agents-count")).toHaveText(
      "2 dari 5 agen, 2 di bawah target, skor September " + PERIOD.year,
    );
    // Hanya agen berskor di bawah 95, urut skor terendah.
    expect(await cardNames(page)).toEqual(["Andi Wijaya", "Bayu Saputra"]);

    // Validator status tidak boleh membuang cakupan SIDAK yang sudah ada.
    const year = new Date().getFullYear();
    await page.goto(
      `/sidak/agents?status=below&layanan=chat&tahun=${year}&dari=3&sampai=6`,
    );
    await expect(selectTrigger(page, "Status")).toContainText(
      "Di bawah target 95",
    );
    for (const [key, value] of Object.entries({
      layanan: "chat",
      tahun: String(year),
      dari: "3",
      sampai: "6",
    })) {
      expect(new URL(page.url()).searchParams.get(key)).toBe(value);
    }
    // Nilai status lain diabaikan, bukan error: kembali ke "Semua status".
    await page.goto("/sidak/agents?status=tidak-dikenal");
    await expect(selectTrigger(page, "Status")).toContainText("Semua status");
    expect(await cardNames(page)).toHaveLength(5);
    expectHermetic(audit);
  });

  test("di desktop, Cari, Batch, Periode acuan, Status, dan agen tambahan satu baris", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const audit = await open(page);
    const tops = await Promise.all(
      [
        page.getByRole("searchbox", { name: /Cari agen/ }),
        selectTrigger(page, "Batch"),
        selectTrigger(page, "Periode acuan"),
        selectTrigger(page, "Status"),
        page.getByRole("button", { name: /agen tambahan/ }),
      ].map(async (locator) => {
        const box = await locator.boundingBox();
        if (!box) throw new Error("kontrol filter tidak terlihat");
        return Math.round(box.y + box.height);
      }),
    );
    // Sejajar di bawah (label di atas tiap kontrol boleh berbeda tinggi).
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
    expectHermetic(audit);
  });

  test("desktop: satu baris per agen dengan satu kepala kolom", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const audit = await open(page);
    const list = page.getByRole("region", {
      name: "Daftar agen",
      exact: true,
    });
    for (const column of [
      "Agen",
      "Tim",
      "Batch",
      "Skor",
      "Status",
      "Perubahan",
    ]) {
      await expect(list.getByText(column, { exact: true })).toHaveCount(1);
    }
    const rows = list.getByRole("link");
    const boxes = await Promise.all(
      (await rows.all()).map((row) => row.boundingBox()),
    );
    for (const [index, box] of boxes.entries()) {
      expect(box!.x).toBe(boxes[0]!.x);
      expect(box!.height).toBeLessThan(80);
      if (index > 0) expect(box!.y).toBeGreaterThan(boxes[index - 1]!.y);
    }
    await page.screenshot({ path: test.info().outputPath("agen-desktop.png") });
    expectHermetic(audit);
  });

  test(
    "HP: baris ringkas memuat skor dan status, seluruh baris bisa diketuk",
    { tag: "@hp" },
    async ({ page }) => {
      const audit = await open(page);
      const row = page.getByRole("link", {
        name: "Lihat detail audit Andi Wijaya",
      });
      await expect(
        row.getByText("72,4%").filter({ visible: true }),
      ).toHaveCount(1);
      await expect(row.getByText("Perlu perhatian")).toBeVisible();
      const box = await row.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeLessThan(90);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: test.info().outputPath("agen-hp.png"),
        fullPage: true,
      });
      expectHermetic(audit);
    },
  );

  test("tanpa overflow horizontal di 390", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await open(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expectHermetic(audit);
  });
});
