import { expect, test, type Locator } from "@playwright/test";
import { settleFiniteAnimations } from "./helpers/settleAnimations";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { pickSelect, selectTrigger } from "./helpers/pickSelect";
import {
  OVERNIGHT_AGENT,
  assertLocalDevOnlyTarget,
  expectIsolation,
  openJadwalShifting,
} from "./helpers/sidakJadwalShiftingHarness";

/**
 * Sisa perapian SIDAK (hermetic): filter batch Daftar agen dan penanda shift
 * lintas tengah malam di Jadwal Shifting.
 * Plan: plans/markdown/sidak-minor-polish.md.
 */

const ACCESS_MOCK: ApiMock = {
  method: "GET",
  path: "/api/v1/me/access-status",
  body: { success: true, data: {} },
};

function agent(
  id: string,
  nama: string,
  batch: string,
  avgScore = 96,
  atRisk = false,
) {
  return {
    id,
    nama,
    tim: "Call",
    batch,
    batch_name: batch,
    foto_url: null,
    jabatan: null,
    avgScore,
    trend: "same",
    trendValue: null,
    atRisk,
    periodMonth: 9,
    hasAuditRecord: true,
    hasAuditHistory: true,
    lastAuditMonth: null,
    previousAuditScore: null,
    trendMonth: null,
    findingsCount: 1,
  };
}

const NOW = new Date("2026-12-10T03:00:00.000Z");
const PERIOD = { year: 2026, month: 9, latestMonth: 9, recordedAgents: 3 };

const AGENTS_MOCKS: readonly ApiMock[] = [
  ACCESS_MOCK,
  {
    method: "GET",
    path: "/api/v1/sidak/agents",
    body: {
      success: true,
      data: {
        agents: [
          agent("a-1", "Alya Pranoto", "batch alpha"),
          agent("a-2", "Bima Saputra", "batch beta"),
        ],
        batches: ["batch alpha", "batch beta"],
        period: PERIOD,
      },
    },
  },
];

async function fontSize(locator: Locator): Promise<number> {
  return locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
}

test.describe("Sisa perapian SIDAK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("Daftar agen: filter batch memakai ui/select 44px dan tetap menyaring", async ({
    page,
  }) => {
    await page.clock.setFixedTime(NOW);
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents",
      apiMocks: AGENTS_MOCKS,
    });
    await waitForMockedApi(audit, ["/sidak/agents"]);
    await expect(page.getByText("Alya Pranoto")).toBeVisible();

    await expect(page.locator("select")).toHaveCount(0);
    const trigger = selectTrigger(page, "Batch");
    await expect(trigger).toBeVisible();
    await settleFiniteAnimations(page);
    const box = await trigger.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(
      await fontSize(page.locator('label[for="sidak-batch-filter"]')),
    ).toBeGreaterThanOrEqual(12);

    await pickSelect(page, "Batch", "Batch Beta");
    await expect(page.getByText("Bima Saputra")).toBeVisible();
    await expect(page.getByText("Alya Pranoto")).toHaveCount(0);

    await pickSelect(page, "Batch", "Semua batch");
    await expect(page.getByText("Alya Pranoto")).toBeVisible();
    expectHermetic(audit);
  });

  test("Daftar agen: warna status mengikuti target QA 95 seperti detail agent", async ({
    page,
  }) => {
    await page.clock.setFixedTime(NOW);
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents",
      apiMocks: [
        ACCESS_MOCK,
        {
          method: "GET",
          path: "/api/v1/sidak/agents",
          body: {
            success: true,
            data: {
              agents: [
                agent("a-1", "Alya Pranoto", "batch alpha", 96),
                agent("a-2", "Bima Saputra", "batch alpha", 88, true),
                agent("a-3", "Citra Lestari", "batch alpha", 72, true),
              ],
              batches: ["batch alpha"],
              period: PERIOD,
            },
          },
        },
      ],
    });
    await waitForMockedApi(audit, ["/sidak/agents"]);

    const row = (name: string) =>
      page.getByRole("link", { name: `Lihat detail audit ${name}` });
    // Same tones as utils/sidakScoreStatus.ts: >=95 met, >=85 near, else attention.
    await expect(row("Alya Pranoto").getByText("Memenuhi target")).toHaveClass(
      /\btext-success\b/,
    );
    await expect(row("Bima Saputra").getByText("Sedikit di bawah target")).toHaveClass(
      /\btext-warning\b/,
    );
    await expect(row("Citra Lestari").getByText("Perlu perhatian")).toHaveClass(
      /\btext-destructive-text\b/,
    );
    expectHermetic(audit);
  });

  test("Jadwal Shifting: penanda +1 >= 12px tanpa warna mentah", async ({
    page,
  }) => {
    const audit = await openJadwalShifting(page, { role: "trainer" });
    const marker = page
      .getByTestId("jadwal-shifting-row")
      .filter({ hasText: OVERNIGHT_AGENT.nama })
      .locator('[title="Shift melintasi tengah malam"]');
    await expect(marker).toBeVisible();
    expect(await fontSize(marker)).toBeGreaterThanOrEqual(12);
    expect(await marker.getAttribute("class")).not.toMatch(/amber-\d/);
    expectIsolation(audit);
  });
});
