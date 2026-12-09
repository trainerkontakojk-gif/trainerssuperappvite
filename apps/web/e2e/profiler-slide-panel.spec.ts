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
 * Tab Slide sesuai artboard "Slide" (artifact Design "Redesign KTP Profiler"):
 *   - kolom "Pilih peserta" di kiri: cari nama di folder ini, klik untuk lompat;
 *   - pratinjau dengan "Slide X dari N", tombol sebelumnya/berikutnya,
 *     "Layar penuh", "Simpan gambar", "Simpan PDF";
 *   - keputusan Fajar 2026-12-09: data sensitif (KTP, NPWP, rekening, alamat)
 *     tetap tampil di slide.
 */

const ID = (n: number) => `55555555-5555-5555-5555-55555555557${n}`;
const person = (
  n: number,
  nama: string,
  extra: Record<string, unknown> = {},
) => ({
  id: ID(n),
  batch_name: "Batch Pagi",
  nomor_urut: n,
  nama,
  tim: "Telepon",
  jabatan: "agent",
  ...extra,
});

const PESERTA = [
  person(1, "Lestari Saputra"),
  person(2, "Reza Pratiwi", {
    no_ktp: "3174000000000777",
    alamat_tinggal: "Jl. Contoh 7, Jakarta",
  }),
  person(3, "Ilham Permana"),
];

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: { success: true, data: PESERTA },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/counts",
    body: { success: true, data: { "Batch Pagi": 3, "Tim Email": 0 } },
  },
  ...PROFILER_MOCKS,
];

test.describe("Profiler: tab Slide (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("pilih peserta dari kolom kiri, cari nama, dan geser slide", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=slide",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    const aside = page.getByRole("complementary", { name: "Pilih peserta" });
    const preview = page.getByRole("region", { name: "Pratinjau slide" });
    await expect(preview.getByText("Slide 1 dari 3")).toBeVisible({
      timeout: 20000,
    });
    await expect(aside.getByRole("button")).toHaveCount(3);
    await expect(
      aside.getByRole("button", { name: "Lestari Saputra" }),
    ).toHaveAttribute("aria-current", "true");
    await expect(
      preview.getByRole("button", { name: "Slide sebelumnya" }),
    ).toBeDisabled();

    await aside.getByRole("button", { name: "Reza Pratiwi" }).click();
    await expect(page).toHaveURL(new RegExp(`participant=${ID(2)}`));
    await expect(preview.getByText("Slide 2 dari 3")).toBeVisible();
    const slide = page.getByRole("region", { name: "Slide Reza Pratiwi" });
    await expect(slide).toBeVisible();
    // Data sensitif tetap tampil di slide.
    await expect(slide.getByText("3174000000000777")).toBeVisible();
    await expect(slide.getByText("Jl. Contoh 7, Jakarta")).toBeVisible();

    await preview.getByRole("button", { name: "Slide berikutnya" }).click();
    await expect(preview.getByText("Slide 3 dari 3")).toBeVisible();
    await expect(
      aside.getByRole("button", { name: "Ilham Permana" }),
    ).toHaveAttribute("aria-current", "true");
    await expect(
      preview.getByRole("button", { name: "Slide berikutnya" }),
    ).toBeDisabled();

    const search = aside.getByRole("searchbox", { name: "Cari peserta slide" });
    await expect(search).toHaveAttribute(
      "placeholder",
      "Cari nama di folder ini",
    );
    await search.fill("lest");
    await expect(aside.getByRole("button")).toHaveCount(1);
    await expect(
      aside.getByRole("button", { name: "Lestari Saputra" }),
    ).toBeVisible();
    await search.fill("tidak ada");
    await expect(aside.getByRole("button")).toHaveCount(0);
    await expect(aside.getByText("Tidak ada nama yang cocok.")).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("layar penuh, simpan gambar, dan simpan PDF", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=slide",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    const preview = page.getByRole("region", { name: "Pratinjau slide" });
    await expect(
      preview.getByRole("button", { name: "Simpan gambar" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      preview.getByRole("button", { name: "Simpan PDF" }),
    ).toBeVisible();

    await preview.getByRole("button", { name: "Layar penuh" }).click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement !== null))
      .toBe(true);
    const exit = page.getByRole("button", { name: "Keluar layar penuh" });
    await expect(exit).toBeVisible();
    await exit.click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement === null))
      .toBe(true);
    await expect(
      preview.getByRole("button", { name: "Layar penuh" }),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
