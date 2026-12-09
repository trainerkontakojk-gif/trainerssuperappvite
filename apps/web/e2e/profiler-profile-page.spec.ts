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
 * Profil peserta tahap 2 (plan `profiler-profile-edit-redesign.md`): lokasi
 * (tahun › tim › folder › nama; tim berupa teks karena tim bersubfolder tidak
 * punya satu halaman sendiri), kepala profil dengan NIK OJK, satu kartu
 * bagian data, dan kolom samping Akun aplikasi / Kualitas / Catatan.
 * Data sensitif tetap terbuka (keputusan Fajar 2026-12-09).
 */

const ILHAM_ID = "55555555-5555-5555-5555-555555555561";
const REZA_ID = "55555555-5555-5555-5555-555555555562";

const PESERTA = [
  {
    id: ILHAM_ID,
    batch_name: "Batch Pagi",
    nomor_urut: 1,
    nama: "Ilham Permana",
    tim: "Telepon",
    jabatan: "agent",
    nik_ojk: "1572074",
    email_ojk: "ilham.permana@kontak157.example",
    no_telepon: "081200002074",
    nama_kontak_darurat: "Siti Permana",
    hubungan_kontak_darurat: "Ibu",
    no_telepon_darurat: "081300005510",
    bergabung_date: "2020-05-04",
    tgl_lahir: "1996-02-23",
    jenis_kelamin: "Laki-laki",
    pendidikan: "D3",
    nama_lembaga: "Politeknik Contoh",
    no_ktp: "3174000000004521",
    no_npwp: "000000000117",
    nama_bank: "Bank Contoh",
    nomor_rekening: "0000008830",
    alamat_tinggal: "Jl. Contoh, Jakarta Selatan",
    catatan_tambahan: "Fokus coaching: empati di awal panggilan.",
    keterangan: "Pindahan dari tim Email.",
  },
  {
    id: REZA_ID,
    batch_name: "Batch Pagi",
    nomor_urut: 2,
    nama: "Reza Pratiwi",
    tim: "Telepon",
    jabatan: "agent",
  },
];

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: { success: true, data: PESERTA },
  },
  ...PROFILER_MOCKS,
];

const PROFILE_PATH = `/profiler?batch=Batch%20Pagi&participant=${ILHAM_ID}`;

test.describe("Profiler: halaman profil peserta (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("lokasi, kepala profil, bagian data, dan kolom ringkasan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: PROFILE_PATH,
      apiMocks: MOCKS,
    });
    const profile = page.getByRole("region", { name: "Profil Ilham Permana" });
    await expect(
      profile.getByRole("heading", { level: 1, name: "Ilham Permana" }),
    ).toBeVisible({ timeout: 20000 });

    // Lokasi: tahun › tim › folder › nama (halaman ini).
    const crumbs = profile.getByRole("navigation", { name: "Lokasi" });
    await expect(crumbs.getByRole("link")).toHaveText([
      "KTP / Profiler 2026",
      "Batch Pagi",
    ]);
    await expect(crumbs).toContainText("Tim Call");
    await expect(crumbs.getByText("Ilham Permana")).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Kepala: NIK OJK dan sejak kapan bergabung.
    await expect(profile.getByText("NIK OJK 1572074")).toBeVisible();
    await expect(
      profile.getByText(/^Bergabung di 157 sejak Mei 2020/),
    ).toBeVisible();
    await expect(profile.getByText("1 dari 2")).toBeVisible();

    // Bagian data di satu kartu; data sensitif tetap terbuka.
    for (const title of [
      "Data pekerjaan",
      "Data pribadi",
      "Latar belakang",
      "Data sensitif",
    ]) {
      await expect(
        profile.getByRole("heading", { level: 2, name: title }),
      ).toBeVisible();
    }
    await expect(profile.getByText("Tim Call › Batch Pagi")).toBeVisible();
    await expect(profile.getByText("Siti Permana · Ibu")).toBeVisible();
    await expect(profile.getByText("3174000000004521")).toBeVisible();
    await expect(profile.getByText("Bank Contoh · 0000008830")).toBeVisible();
    await expect(
      profile.getByRole("button", { name: "Tampilkan" }),
    ).toHaveCount(0);

    // Kolom samping.
    const aside = profile.getByRole("complementary", { name: "Ringkasan" });
    await expect(
      aside.getByRole("heading", { name: "Akun aplikasi" }),
    ).toBeVisible();
    await expect(aside).toContainText("Belum tertaut");
    await expect(
      aside.getByRole("link", { name: "Buka Analisis QA" }),
    ).toHaveAttribute("href", `/sidak/agents/${ILHAM_ID}`);
    await expect(aside).toContainText(
      "Fokus coaching: empati di awal panggilan.",
    );
    await expect(aside).toContainText("Pindahan dari tim Email.");

    // Aksi utama.
    await expect(
      profile.getByRole("button", { name: "Edit profil" }),
    ).toBeVisible();

    // Folder di lokasi kembali ke daftar peserta.
    await crumbs.getByRole("link", { name: "Batch Pagi" }).click();
    await expect(page).not.toHaveURL(/participant=/);
    await expect(
      page.getByRole("button", { name: "Buka profil Ilham Permana" }),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("ponsel 390px: tanpa overflow, aksi tetap ≥44px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: PROFILE_PATH,
      apiMocks: MOCKS,
    });
    const profile = page.getByRole("region", { name: "Profil Ilham Permana" });
    await expect(
      profile.getByRole("heading", { level: 1, name: "Ilham Permana" }),
    ).toBeVisible({ timeout: 20000 });

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const name of ["Edit profil", "Peserta berikutnya"]) {
      const box = await profile.getByRole("button", { name }).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
