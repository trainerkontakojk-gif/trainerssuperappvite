import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * KTP saya sesuai artboard "Saya" (artifact Design "Redesign KTP Profiler"):
 *   - kepala: foto bulat, "KTP saya · {folder}", nama, "Jabatan · Tim ·
 *     bergabung {bulan tahun}";
 *   - bilah keterangan "Data ini hanya bisa dilihat. Jika ada yang salah,
 *     hubungi admin atau trainer Anda." dengan pilihan tampilan "Profil" /
 *     "Slide saya";
 *   - data sensitif tetap terbuka (keputusan Fajar: data sensitif profil tidak
 *     disamarkan), tanpa tombol ubah;
 *   - "Slide saya" memakai pratinjau yang sama dengan tab Slide: Layar penuh,
 *     Simpan gambar, Simpan PDF.
 */

const KTP_ME = {
  linked: true,
  peserta: {
    id: "p-self",
    batch_name: "Batch 12",
    nomor_urut: 3,
    nama: "Ilham Permana",
    tim: "Telepon",
    jabatan: "agent",
    nik_ojk: "1572074",
    bergabung_date: "2020-05-04",
    no_ktp: "3174000000004521",
    alamat_tinggal: "Jl. Contoh 4, Jakarta",
  },
};

test.describe("Profiler: KTP saya (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("kepala, keterangan, profil terbuka, lalu Slide saya", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler/saya",
      auth: { role: "agent" },
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/profiler/me",
          body: { success: true, data: KTP_ME },
        },
      ],
    });
    const main = page.getByRole("region", { name: "Konten halaman" });

    await expect(
      main.getByRole("heading", { level: 1, name: "Ilham Permana" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(main.getByText("KTP saya · Batch 12")).toBeVisible();
    await expect(
      main.getByText("Agent · Telepon · bergabung Mei 2020"),
    ).toBeVisible();
    await expect(
      main.getByText(
        "Data ini hanya bisa dilihat. Jika ada yang salah, hubungi admin atau trainer Anda.",
      ),
    ).toBeVisible();

    const tampilan = main.getByRole("tablist", { name: "Tampilan" });
    await expect(tampilan.getByRole("tab", { name: "Profil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(main.getByText("3174000000004521")).toBeVisible();
    await expect(main.getByText("Jl. Contoh 4, Jakarta")).toBeVisible();
    await expect(main.getByRole("button", { name: "Tampilkan" })).toHaveCount(
      0,
    );
    await expect(
      main.getByRole("button", { name: /Edit|Pindah folder/ }),
    ).toHaveCount(0);

    await tampilan.getByRole("tab", { name: "Slide saya" }).click();
    await expect(page).toHaveURL(/view=slide/);
    const preview = main.getByRole("region", { name: "Pratinjau slide" });
    await expect(
      preview.getByRole("region", { name: "Slide Ilham Permana" }),
    ).toBeVisible();
    for (const name of ["Layar penuh", "Simpan gambar", "Simpan PDF"])
      await expect(preview.getByRole("button", { name })).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
