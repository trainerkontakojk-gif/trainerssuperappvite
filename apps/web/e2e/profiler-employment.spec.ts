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

test(
  "menyimpan resign menampilkan galat lalu memperbarui profil tanpa memuat ulang halaman",
  { tag: "@hp" },
  async ({ page }, info) => {
    await page.clock.setFixedTime(new Date("2026-12-23T08:00:00Z"));
    const id = BATCH_PAGI_PESERTA[0]!.id;
    let attempts = 0;
    await openHermeticShell(page, {
      path: `/profiler?batch=Batch%20Pagi&participant=${id}`,
      apiMocks: PROFILER_MOCKS,
      beforeNavigate: async (target) => {
        await target.route(
          /\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
          (route) =>
            route.fulfill({
              json: {
                success: true,
                data: BATCH_PAGI_PESERTA.map((person) =>
                  person.id === id && attempts > 1
                    ? {
                        ...person,
                        employment: {
                          version: 1,
                          status: "scheduled",
                          lastWorkingDate: "2026-12-31",
                        },
                      }
                    : person,
                ),
              },
            }),
        );
        await target.route(
          `**/api/v1/profiler/peserta/${id}/employment`,
          (route) => {
            attempts += 1;
            return attempts === 1
              ? route.fulfill({
                  status: 409,
                  json: {
                    success: false,
                    error: {
                      code: "CONFLICT",
                      message: "Status sudah diubah orang lain. Coba lagi.",
                    },
                  },
                })
              : route.fulfill({ json: { success: true, data: null } });
          },
        );
      },
    });
    await page
      .getByRole("button", { name: "Tandai Resign" })
      .click({ timeout: 20000 });
    const dialog = page.getByRole("dialog", { name: "Tandai Resign" });
    const date = dialog.getByLabel("Hari terakhir bekerja");
    await date.fill("2026-12-31");
    const save = dialog.getByRole("button", { name: "Jadwalkan Resign" });
    for (const control of [
      date,
      save,
      dialog.getByRole("button", { name: "Batal" }),
    ])
      // offsetHeight: tidak ikut animasi membesar saat dialog dibuka.
      expect(
        await control.evaluate((el) => (el as HTMLElement).offsetHeight),
      ).toBeGreaterThanOrEqual(44);
    if (await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches))
      await expect(date).toHaveCSS("font-size", "16px");

    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = "yes";
    });
    await save.click();
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText("Status sudah diubah orang lain");
    await expect(alert).toHaveClass(/\btext-destructive-text\b/);
    await page.screenshot({ path: info.outputPath("galat.png") });

    await save.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Akan Resign · Hari terakhir/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Batalkan Resign" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "data-same-document",
      "yes",
    );
    await page.screenshot({ path: info.outputPath("tersimpan.png") });
  },
);
