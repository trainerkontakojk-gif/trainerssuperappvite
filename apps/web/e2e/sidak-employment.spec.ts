import { expect, test } from "@playwright/test";
import {
  FIXTURE,
  openInputAudit,
  resetStore,
  selectPeriod,
  startAudit,
} from "./helpers/sidakTemuanDatesHarness";

const FIELD = "Tanggal layanan sesi tanpa temuan";

test(
  "sesi tanpa temuan pada periode parsial wajib bertanggal layanan",
  { tag: "@hp" },
  async ({ page }, info) => {
    resetStore();
    await page.clock.setFixedTime(new Date("2026-12-23T04:00:00Z"));
    const leaving = {
      ...FIXTURE.agent,
      lastWorkingDate: "2026-01-20",
      partialPeriods: [FIXTURE.period.id],
    };
    await openInputAudit(page, startAudit(), { agents: [leaving] });
    await selectPeriod(page);
    const field = page.getByLabel(FIELD);
    const save = page.getByRole("button", { name: "Sesi tanpa temuan" });
    await expect(save).toBeDisabled();
    await field.fill("2026-01-19");
    await expect(save).toBeEnabled();
    await page.screenshot({
      path: info.outputPath("layanan.png"),
      fullPage: true,
    });
  },
);

test("agen yang bekerja penuh tidak diminta tanggal sesi tanpa temuan", async ({
  page,
}) => {
  resetStore();
  await page.clock.setFixedTime(new Date("2026-12-23T04:00:00Z"));
  await openInputAudit(page, startAudit(), {});
  await selectPeriod(page);
  await expect(
    page.getByRole("button", { name: "Sesi tanpa temuan" }),
  ).toBeEnabled();
  await expect(page.getByLabel(FIELD)).toHaveCount(0);
});
