import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS, YEAR_ID } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Edit peserta tahap 2 (plan `profiler-profile-edit-redesign.md`): semua bagian
 * dalam satu halaman dengan navigasi bagian, bilah simpan yang menghitung
 * perubahan, peringatan NIK OJK ganda di tahun yang sama (tidak memblokir),
 * folder + Pindah folder, dan hapus lewat dialog konfirmasi.
 */

const ILHAM_ID = "55555555-5555-5555-5555-555555555561";
const REZA_ID = "55555555-5555-5555-5555-555555555562";

const ILHAM = {
  id: ILHAM_ID,
  batch_name: "Batch Pagi",
  nomor_urut: 1,
  nama: "Ilham Permana",
  tim: "Tim Call",
  jabatan: "agent",
  nik_ojk: "1572074",
};
const PESERTA = [
  ILHAM,
  {
    id: REZA_ID,
    batch_name: "Batch Pagi",
    nomor_urut: 2,
    nama: "Reza Pratiwi",
    tim: "Tim Call",
    jabatan: "agent",
    nik_ojk: "1572037",
  },
];

const nikCheck = (nik: string): RegExp =>
  new RegExp(
    `^/api/v1/profiler/peserta/nik-check\\?nik=${nik}&year_id=${YEAR_ID}&exclude_id=${ILHAM_ID}$`,
  );

const BASE: readonly ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: { success: true, data: PESERTA },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/teams",
    body: { success: true, data: [{ id: "t1", nama: "Tim Call" }] },
  },
  {
    method: "GET",
    path: nikCheck("1572074"),
    body: { success: true, data: { matches: [] } },
  },
  {
    method: "GET",
    path: nikCheck("1572037"),
    body: {
      success: true,
      data: {
        matches: [
          { id: REZA_ID, nama: "Reza Pratiwi", batch_name: "Batch Pagi" },
        ],
      },
    },
  },
  {
    method: "GET",
    path: nikCheck("999"),
    status: 500,
    body: { success: false, error: { code: "X", message: "boom" } },
  },
  {
    method: "PUT",
    path: `/api/v1/profiler/peserta/${ILHAM_ID}`,
    body: { success: true, data: ILHAM },
  },
];

const MOCKS: readonly ApiMock[] = [
  ...BASE,
  {
    method: "DELETE",
    path: `/api/v1/profiler/peserta/${ILHAM_ID}`,
    body: { success: true, data: null },
  },
  ...PROFILER_MOCKS,
];

const DELETE_FAILS: readonly ApiMock[] = [
  ...BASE,
  {
    method: "DELETE",
    path: `/api/v1/profiler/peserta/${ILHAM_ID}`,
    status: 500,
    body: { success: false, error: { code: "X", message: "Gagal menghapus" } },
  },
  ...PROFILER_MOCKS,
];

const EDIT_PATH = `/profiler?batch=Batch%20Pagi&participant=${ILHAM_ID}&edit=1`;

function collectWrites(page: Page) {
  const writes: Array<{ method: string; path: string; body: unknown }> = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/") || request.method() === "GET") return;
    writes.push({
      method: request.method(),
      path: url.pathname,
      body: request.postDataJSON(),
    });
  });
  return writes;
}

const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Edit Ilham Permana" });

test.describe("Profiler: halaman edit peserta (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("semua bagian satu halaman, folder, dan bilah simpan menghitung perubahan", async ({
    page,
  }) => {
    const writes = collectWrites(page);
    const audit = await openHermeticShell(page, {
      path: EDIT_PATH,
      apiMocks: MOCKS,
    });
    await expect(heading(page)).toBeVisible({ timeout: 20000 });

    const sections = [
      "Profil & foto",
      "Kontak & karier",
      "Pribadi & latar belakang",
      "Data sensitif",
      "Catatan",
    ];
    const sectionNav = page.getByRole("navigation", {
      name: "Bagian formulir",
    });
    await expect(sectionNav.getByRole("link")).toHaveText(sections);
    for (const title of sections) {
      await expect(
        page.getByRole("heading", { level: 2, name: title }),
      ).toBeVisible();
    }
    await expect(page.getByRole("tablist")).toHaveCount(0);

    await expect(page.getByText("Tim Call › Batch Pagi")).toBeVisible();

    const status = page.getByRole("status").filter({ hasText: "perubahan" });
    await expect(page.getByText("Belum ada perubahan")).toBeVisible();
    await page.getByLabel("Nama lengkap *").fill("Ilham Permana Putra");
    await page.getByLabel("Jurusan").fill("Akuntansi");
    await expect(status).toHaveText("2 perubahan belum disimpan");

    await page.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Ilham Permana Putra" }),
    ).toBeVisible();
    expect(writes).toContainEqual(
      expect.objectContaining({
        method: "PUT",
        path: `/api/v1/profiler/peserta/${ILHAM_ID}`,
        body: expect.objectContaining({
          nama: "Ilham Permana Putra",
          jurusan: "Akuntansi",
        }),
      }),
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("NIK OJK ganda di tahun yang sama: peringatan, tetap bisa disimpan; gagal cek ditulis jujur", async ({
    page,
  }) => {
    const writes = collectWrites(page);
    const audit = await openHermeticShell(page, {
      path: EDIT_PATH,
      apiMocks: MOCKS,
    });
    await expect(heading(page)).toBeVisible({ timeout: 20000 });

    const nik = page.getByLabel("NIK OJK");
    await nik.fill("999");
    await expect(
      page.getByText(
        "NIK OJK belum bisa dicek. Periksa sendiri sebelum menyimpan.",
      ),
    ).toBeVisible();

    await nik.fill("1572037");
    const warning = page.getByText(
      "NIK OJK ini juga dipakai Reza Pratiwi (Tim Call › Batch Pagi) di tahun yang sama.",
    );
    await expect(warning).toBeVisible();
    const describedBy = await nik.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`[id="${describedBy}"]`)).toContainText(
      "Reza Pratiwi",
    );

    await page.getByRole("button", { name: "Simpan perubahan" }).click();
    await expect(page).not.toHaveURL(/edit=/);
    expect(writes).toContainEqual(
      expect.objectContaining({
        method: "PUT",
        body: expect.objectContaining({ nik_ojk: "1572037" }),
      }),
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("hapus lewat dialog: batal tidak menghapus, konfirmasi menghapus", async ({
    page,
  }) => {
    const writes = collectWrites(page);
    const audit = await openHermeticShell(page, {
      path: EDIT_PATH,
      apiMocks: MOCKS,
    });
    await expect(heading(page)).toBeVisible({ timeout: 20000 });

    await page.getByRole("button", { name: "Hapus peserta…" }).click();
    const dialog = page.getByRole("dialog", { name: "Hapus Ilham Permana?" });
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes.filter((w) => w.method === "DELETE")).toHaveLength(0);

    await page.getByRole("button", { name: "Hapus peserta…" }).click();
    await page
      .getByRole("dialog", { name: "Hapus Ilham Permana?" })
      .getByRole("button", { name: "Hapus peserta" })
      .click();
    await expect(page).not.toHaveURL(/participant=/);
    await expect(
      page.getByRole("button", { name: "Buka profil Ilham Permana" }),
    ).toHaveCount(0);
    expect(writes).toContainEqual(
      expect.objectContaining({
        method: "DELETE",
        path: `/api/v1/profiler/peserta/${ILHAM_ID}`,
      }),
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("hapus gagal: pesan di dialog, peserta tetap ada", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: EDIT_PATH,
      apiMocks: DELETE_FAILS,
    });
    await expect(heading(page)).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "Hapus peserta…" }).click();
    const dialog = page.getByRole("dialog", { name: "Hapus Ilham Permana?" });
    await dialog.getByRole("button", { name: "Hapus peserta" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "Peserta belum terhapus",
    );
    await expect(page).toHaveURL(/participant=/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("ponsel 390px: tanpa overflow, tombol simpan ≥44px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: EDIT_PATH,
      apiMocks: MOCKS,
    });
    await expect(heading(page)).toBeVisible({ timeout: 20000 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await page
      .getByRole("button", { name: "Simpan perubahan" })
      .boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
