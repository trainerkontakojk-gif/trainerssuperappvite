import { expect, test } from "@playwright/test";
import { openHermeticShell } from "./helpers/hermeticShell";
import { BATCH_PAGI_PESERTA, PROFILER_MOCKS } from "./helpers/profilerMocks";
test(
  "jadwal resign menjaga folder dan tanggal efektif",
  { tag: "@hp" },
  async ({ page }, info) => {
    await page.clock.setFixedTime(new Date("2026-12-23T08:00:00Z"));
    const id = BATCH_PAGI_PESERTA[0]!.id;
    await openHermeticShell(page, {
      path: `/profiler?batch=Batch%20Pagi&participant=${id}`,
      apiMocks: PROFILER_MOCKS,
    });
    await expect(
      page.getByRole("region", { name: "Profil Rina Kartika" }),
    ).toBeVisible({ timeout: 20000 });
    await page
      .getByRole("button", { name: "Tandai Resign" })
      .click({ timeout: 4000 });
    await page.getByLabel("Hari terakhir bekerja").fill("2026-12-31");
    await expect(page.getByText(/1 Januari 2027/)).toBeVisible();
    await page.screenshot({ path: info.outputPath("jadwal.png") });
    await page.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(page.getByLabel("Hari terakhir bekerja")).toBeHidden();
  },
);

test(
  "arsip setahun membuka peserta di folder asal",
  { tag: "@hp" },
  async ({ page }, info) => {
    await page.clock.setFixedTime(new Date("2027-01-01T00:01:00+07:00"));
    const person = {
      ...BATCH_PAGI_PESERTA[0],
      employment: {
        version: 1,
        status: "resigned",
        lastWorkingDate: "2026-12-31",
      },
    };
    await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/profiler/peserta/search",
          body: { success: true, data: { items: [person], total: 1 } },
        },
        {
          method: "GET",
          path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
          body: { success: true, data: [person, BATCH_PAGI_PESERTA[1]] },
        },
        ...PROFILER_MOCKS,
      ],
    });
    await page
      .getByRole("combobox", { name: "Status peserta", exact: true })
      .selectOption("resigned");
    const result = page.getByRole("button", {
      name: /Rina Kartika.*Batch Pagi/,
    });
    await expect(result).toBeVisible();
    await page.screenshot({ path: info.outputPath("arsip.png") });
    await result.click();
    await expect(
      page.getByRole("button", { name: "Aktifkan Kembali" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Koreksi salah catat" }),
    ).toBeVisible();
  },
);
