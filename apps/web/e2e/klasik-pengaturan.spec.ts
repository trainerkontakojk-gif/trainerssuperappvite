/**
 * Pengaturan KLASIK (hermetic): plans/markdown/klasik-pengaturan.md.
 * Penyimpanan dan hak akses diuji di `klasik-api.spec.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { createKlasikApi } from "./helpers/klasikApi";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

async function openSettings(page: Page) {
  const api = createKlasikApi();
  const audit = await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
    beforeNavigate: (target) => api.install(target),
  });
  await page
    .getByRole("navigation", { name: "Menu KLASIK" })
    .getByRole("button", { name: "Pengaturan" })
    .click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Pengaturan KLASIK" });
  await expect(dialog.getByText("6 dari 6 kasus aktif")).toBeVisible();
  return { api, audit, dialog };
}
const editorOf = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });

/** PNG 1x1. */
const PHOTO = {
  name: "ktp.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
};

async function pick(page: Page, name: string, option: string) {
  await page.getByRole("combobox", { name, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test.describe("Pengaturan KLASIK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  });

  test("membuat kasus: wilayah bertingkat, data fiktif, kunci otomatis, dan pratinjau", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const { api, audit, dialog } = await openSettings(page);
    await page.screenshot({ path: test.info().outputPath("daftar.png") });
    await dialog.getByRole("button", { name: "Kasus baru" }).click();
    const editor = editorOf(page, "Kasus baru");

    // Kabupaten/kota menunggu provinsi, dan kosong lagi saat provinsi diganti.
    const regency = editor.getByRole("combobox", { name: "Kabupaten/Kota" });
    await expect(regency).toBeDisabled();
    await pick(page, "Provinsi", "Bali");
    await pick(page, "Kabupaten/Kota", "Kota Denpasar");
    await expect(regency).toContainText("Kota Denpasar");
    await pick(page, "Provinsi", "Papua Barat Daya");
    await expect(regency).toContainText("Pilih kabupaten/kota");
    await regency.click();
    await expect(page.getByRole("option")).toHaveCount(6);
    await page.keyboard.press("Escape");

    // Isian kosong ditandai di tempatnya dan tidak dikirim.
    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(editor.getByText("Judul kasus belum diisi.")).toBeVisible();
    await expect(editor.getByText("Pilih kabupaten/kota.")).toBeVisible();
    await expect(editor.getByLabel("Judul kasus")).toBeFocused();

    await editor.getByLabel("Judul kasus").fill("Tanggal lahir berbeda");
    await editor.getByRole("button", { name: "Isi data fiktif" }).click();
    await expect(editor.getByLabel("NIK", { exact: true })).toHaveValue(
      /^99\d{14}$/,
    );
    await expect(editor.getByLabel("Nomor telepon")).toHaveValue(/^0800/);
    await expect(regency).not.toContainText("Pilih");
    await editor.getByLabel("NIK", { exact: true }).fill("3404011703930003");
    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(
      editor.getByText("NIK latihan harus 16 angka dan diawali 99."),
    ).toBeVisible();
    await editor.getByLabel("NIK", { exact: true }).fill("9901011703930003");
    await editor.getByRole("radio", { name: /Selengkap-lengkapnya/ }).check();

    const key = editor.getByRole("region", { name: "Kunci jawaban" });
    await expect(key).toContainText("Setuju");
    await editor
      .getByRole("checkbox", { name: /Tanggal lahir di KTP berbeda/ })
      .check();
    await expect(key).toContainText("Tolak");
    await expect(key).toContainText("Data dan Dokumen Berbeda");
    await expect(key).toContainText(
      "Boleh ditambah: Data Tidak Tervalidasi Dukcapil",
    );
    await key.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("editor.png") });

    await key.getByRole("button", { name: "Pratinjau di iDebKu" }).click();
    const preview = editorOf(page, "Pratinjau di iDebKu");
    await expect(
      preview.getByRole("row", { name: /Tanggal Lahir Tidak Sesuai/ }),
    ).toBeVisible();
    await expect(
      preview.getByRole("row", { name: /^Alamat .*\((6\d|7\d|80)\)/ }),
    ).toBeVisible();
    // Escape menutup jendela fotonya saja; pratinjau dan editor tetap terbuka.
    await preview.getByRole("button", { name: /^Perbesar Identitas/ }).click();
    const photo = page.getByRole("dialog", { name: /^Identitas Asli/ });
    await expect(photo).toBeFocused();
    await photo.getByRole("button", { name: "Putar" }).click();
    await page.screenshot({ path: test.info().outputPath("pratinjau.png") });
    await page.keyboard.press("Escape");
    await expect(photo).toHaveCount(0);
    await preview.getByRole("button", { name: "Tutup pratinjau" }).click();
    expect(api.cases()).toHaveLength(6);

    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(dialog.getByText("Kasus tersimpan.")).toBeVisible();
    await expect(dialog.getByText("7 dari 7 kasus aktif")).toBeVisible();
    expect(api.cases().at(-1)).toMatchObject({
      title: "Tanggal lahir berbeda",
      irregularities: ["tanggal-lahir-beda"],
      explanation: null,
    });
    expectHermetic(audit);
  });

  test("unggahan menggantikan ilustrasi di pratinjau dan latihan", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const { api, dialog } = await openSettings(page);
    await dialog.getByRole("button", { name: "Ubah Foto KTP buram" }).click();
    const editor = editorOf(page, "Ubah kasus");
    const slot = (name: string) =>
      editor.getByRole("listitem").filter({ hasText: name });
    await expect(
      editor.getByText("Memakai ilustrasi", { exact: true }),
    ).toHaveCount(3);

    const upload = editor.getByLabel("Unggah KTP", { exact: true });
    await upload.setInputFiles({
      name: "besar.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    await expect(slot("KTP").first()).toContainText("paling besar 5 MB");
    expect(api.calls).not.toContain("POST /documents");
    api.failNext("POST /documents", 400, "Berkas ini tidak bisa dibaca.");
    await upload.setInputFiles(PHOTO);
    await expect(slot("KTP").first()).toContainText("tidak bisa dibaca");
    await upload.setInputFiles(PHOTO);
    await expect(slot("KTP").first()).toContainText("Foto diunggah");
    // Ilustrasi buram tidak dipakai lagi, jadi trainer diingatkan.
    await expect(editor.getByText(/tampil apa adanya/)).toBeVisible();
    await slot("KTP").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("berkas.png") });

    await editor.getByRole("button", { name: "Pratinjau di iDebKu" }).click();
    const preview = editorOf(page, "Pratinjau di iDebKu");
    await expect(
      preview.getByRole("img", { name: "Identitas Asli (KTP)", exact: true }),
    ).toHaveAttribute("src", /^data:image\/png/);
    await expect(preview.getByRole("img", { name: /buram/ })).toHaveCount(0);
    await expect(
      preview.getByRole("img", { name: /memegang KTP/ }),
    ).toBeVisible();
    await preview.getByRole("button", { name: "Tutup pratinjau" }).click();
    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(dialog.getByText("Kasus tersimpan.")).toBeVisible();

    await dialog.getByRole("button", { name: /^Ubah Ahli waris/ }).click();
    await editor.getByLabel("Unggah Akta kematian").setInputFiles({
      name: "akta.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await expect(slot("Akta kematian")).toContainText("PDF diunggah");
    await editor.getByRole("checkbox", { name: /Akta kematian tidak/ }).check();
    await expect(editor.getByText(/tetapi berkasnya diunggah/)).toBeVisible();
    await editor
      .getByRole("button", { name: "Hapus berkas Akta kematian" })
      .click();
    await expect(editor.getByText(/tetapi berkasnya diunggah/)).toHaveCount(0);
    await editor.getByRole("button", { name: "Batal" }).click();
    await page.getByRole("button", { name: "Buang perubahan" }).click();
    await dialog.getByRole("button", { name: "Tutup pengaturan" }).click();

    await page.getByRole("button", { name: "Mulai simulasi" }).click();
    await page.getByRole("radio", { name: /Verifikasi saja/ }).check();
    await page.getByRole("button", { name: "Mulai", exact: true }).click();
    await page.getByRole("button", { name: /^Pilih .*Bagas/ }).click();
    await page.getByRole("button", { name: "Proses", exact: true }).click();
    await page
      .getByRole("button", { name: "Perbesar Identitas Asli (KTP)" })
      .click();
    await expect(
      page.getByRole("dialog").getByRole("img", { name: /Identitas Asli/ }),
    ).toBeVisible();
  });

  test("ubah, gagal simpan, buang perubahan, nonaktif, dan hapus", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const { api, dialog } = await openSettings(page);
    await dialog.getByRole("searchbox", { name: "Cari kasus" }).fill("harun");
    await expect(dialog.getByRole("listitem")).toHaveCount(1);
    await dialog.getByRole("searchbox", { name: "Cari kasus" }).fill("");
    await pick(page, "Jenis debitur", "Badan usaha");
    await expect(dialog.getByRole("listitem")).toHaveCount(1);
    await pick(page, "Jenis debitur", "Semua jenis");

    await dialog
      .getByRole("button", { name: "Ubah Ahli waris, dokumen lengkap" })
      .click();
    const editor = editorOf(page, "Ubah kasus");
    await expect(
      editor.getByText("OL/MD/DPLK/291226/09016994374945"),
    ).toBeVisible();
    await editor.getByRole("checkbox", { name: /Akta kematian tidak/ }).check();
    await editor.getByRole("checkbox", { name: /Nama di akta/ }).check();
    await expect(editor.getByText(/Pilih salah satu/)).toBeVisible();
    await editor.getByLabel("Judul kasus").scrollIntoViewIfNeeded();
    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(editor.getByText(/Pilih salah satu/)).toBeInViewport();
    expect(api.calls.filter((call) => call.startsWith("PUT"))).toEqual([]);
    await editor.getByRole("checkbox", { name: /Nama di akta/ }).uncheck();

    // Simpan yang ditolak server tidak membuang isian.
    api.failNext("PUT /cases/", 409, "Kasus ini sudah diubah orang lain.");
    await editor.getByRole("button", { name: "Simpan kasus" }).click();
    await expect(editor.getByRole("alert")).toContainText(
      "sudah diubah orang lain",
    );
    await expect(editor.getByRole("alert")).toBeInViewport();
    await expect(
      editor.getByRole("checkbox", { name: /Akta kematian tidak/ }),
    ).toBeChecked();
    await editor.getByRole("button", { name: "Batal" }).click();
    await page.getByRole("button", { name: "Buang perubahan" }).click();
    await expect(
      dialog.getByRole("listitem").filter({ hasText: "Ahli waris" }),
    ).toContainText("Setuju");

    await dialog
      .getByRole("switch", { name: "Nonaktifkan Foto KTP buram" })
      .click();
    await expect(dialog.getByText("5 dari 6 kasus aktif")).toBeVisible();

    await dialog.getByRole("button", { name: "Ubah Foto KTP buram" }).click();
    await editor.getByRole("button", { name: "Hapus kasus" }).click();
    await page
      .getByRole("dialog", { name: "Hapus kasus ini?" })
      .getByRole("button", { name: "Hapus kasus" })
      .click();
    await expect(dialog.getByText("5 dari 5 kasus aktif")).toBeVisible();
  });

  test("paket baru langsung dipakai saat mulai, sesuai urutannya", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const { api, dialog } = await openSettings(page);
    await dialog.getByRole("tab", { name: /Paket/ }).click();
    await expect(dialog.getByRole("listitem")).toHaveCount(2);
    await expect(
      dialog.getByRole("listitem").filter({ hasText: "Dasar verifikasi" }),
    ).toContainText("1 setuju, 2 tolak");
    await dialog.getByRole("button", { name: "Paket baru" }).click();
    const editor = editorOf(page, "Paket baru");
    await editor.getByRole("button", { name: "Simpan paket" }).click();
    await expect(editor.getByText("Nama paket belum diisi.")).toBeVisible();
    await expect(editor.getByText("Pilih minimal satu kasus.")).toBeVisible();
    await editor.getByLabel("Nama paket").fill("Paket ahli waris");
    await editor.getByRole("checkbox", { name: /Ahli waris/ }).check();
    await editor.getByRole("checkbox", { name: /Foto KTP buram/ }).check();
    await page.screenshot({ path: test.info().outputPath("paket.png") });
    await editor.getByRole("button", { name: "Simpan paket" }).click();
    await expect(dialog.getByText("Paket tersimpan.")).toBeVisible();
    await dialog.getByRole("button", { name: "Tutup pengaturan" }).click();

    api.keepOnlyPackage("Paket ahli waris");
    await page.getByRole("button", { name: "Mulai simulasi" }).click();
    const picker = page.getByRole("dialog", { name: "Mulai simulasi" });
    await picker.getByRole("radio", { name: /Verifikasi saja/ }).check();
    await expect(picker).toContainText("Paket ahli waris, 2 kasus");
    await picker.getByRole("button", { name: "Mulai", exact: true }).click();
    const rows = page.getByRole("button", { name: /^Pilih / });
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(
      "OL/MD/DPLK/291226/09016994374945",
    );
  });

  test(
    "HP: daftar dan editor muat dan terbaca di kedua tema",
    { tag: "@hp" },
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const { dialog } = await openSettings(page);
      await page.screenshot({ path: test.info().outputPath("hp-daftar.png") });
      await dialog.getByRole("button", { name: "Ubah Foto KTP buram" }).click();
      const editor = editorOf(page, "Ubah kasus");
      await expect(editor.getByLabel("Judul kasus")).toBeVisible();
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect
          .poll(() =>
            editor.evaluate((node) =>
              [node, ...node.querySelectorAll("*")]
                .filter((item) => item.clientWidth > 1)
                .filter((item) =>
                  /auto|scroll|hidden/.test(getComputedStyle(item).overflowX),
                )
                .filter((item) => !item.matches("input, .truncate"))
                .filter((item) => item.scrollWidth > item.clientWidth)
                .map((item) => item.outerHTML.slice(0, 300)),
            ),
          )
          .toEqual([]);
      }
      for (const theme of ["dark", "light"] as const) {
        await setDocumentTheme(page, theme);
        await expect
          .poll(() =>
            findLowContrastText(editor, {
              selector: "p, span, h2, h3, button:not(:disabled), label",
            }),
          )
          .toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`hp-editor-${theme}.png`),
        });
      }
      await editor
        .getByRole("region", { name: "Kunci jawaban" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath("hp-kunci.png") });
    },
  );

  test("daftar gagal dimuat bisa dicoba lagi", async ({ page }) => {
    const api = createKlasikApi();
    api.failUntilRecovered(
      "GET /settings",
      500,
      "Data KLASIK belum bisa dimuat.",
    );
    await openHermeticShell(page, {
      path: "/klasik",
      auth: { role: "admin" },
      beforeNavigate: (target) => api.install(target),
    });
    await page
      .getByRole("button", { name: "Pengaturan" })
      .click({ timeout: 20000 });
    const retry = page.getByRole("button", { name: "Coba lagi" });
    await expect(retry).toBeVisible();
    api.recover();
    await retry.click();
    await expect(page.getByText("6 dari 6 kasus aktif")).toBeVisible();
  });
});
