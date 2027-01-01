import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Tambah peserta satu halaman: `?view=tambah` memuat "Cara menambah" (Isi
 * manual, Impor dari Excel). Satu orang hanya punya satu data KTP (keputusan
 * Fajar 2027-01-01), jadi tidak ada cara menyalin peserta atau menduplikat
 * folder; orang yang sudah ada dipindahkan lewat "Pindah folder".
 */
const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/profiler/teams",
    body: { success: true, data: [] },
  },
  ...PROFILER_MOCKS,
];

test.describe("Profiler: tambah peserta satu halaman (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("@hp hanya Isi manual dan Impor; orang yang sudah ada diarahkan ke Pindah folder", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      // Tautan lama ke cara salin membuka Isi manual.
      path: "/profiler?batch=Batch%20Pagi&view=tambah&cara=salin",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });
    const cara = page.getByRole("radiogroup", { name: "Cara menambah" });
    await expect(cara.getByRole("radio")).toHaveCount(2, { timeout: 20000 });
    await expect(
      cara.getByRole("radio", { name: /Isi manual/ }),
    ).toBeChecked();
    await expect(page.getByLabel("Nama lengkap *")).toBeVisible();
    await expect(page.getByText(/Sudah ada di folder lain\?/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("tambah.png") });

    await cara.getByRole("radio", { name: /Impor dari Excel/ }).click();
    await expect(page).toHaveURL(/view=impor/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("menu peserta dan menu folder tidak menawarkan salin atau duplikat", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });
    await page
      .getByRole("button", { name: "Tambah peserta" })
      .click({ timeout: 20000 });
    await expect(page.getByRole("menuitem")).toHaveText([
      /Isi manual/,
      /Impor dari Excel/,
      /Kelola daftar tim/,
    ]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Kelola folder" }).click();
    await page.getByRole("button", { name: "Aksi Tim Email" }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Tambah folder",
      "Ubah nama",
      "Hapus",
    ]);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
