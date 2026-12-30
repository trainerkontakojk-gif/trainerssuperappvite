/**
 * Latihan Walk-in KLASIK (hermetic): plans/markdown/klasik-walkin.md.
 * Simulasi lokal formulir pendaftaran iDebKu (6 layar); semua data fiktif.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import type { CreateKlasikWalkin } from "@trainers/types";
import { createKlasikApi } from "./helpers/klasikApi";
import { walkinData } from "./helpers/klasikWalkinData";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function sampleDocument(page: Page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 480;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ae8c62";
    context.fillRect(0, 0, 360, 480);
    context.fillStyle = "#b5dff5";
    context.fillRect(48, 158, 264, 164);
    context.fillStyle = "#23476a";
    context.font = "bold 18px sans-serif";
    context.fillText("DOKUMEN LATIHAN", 79, 222);
    context.font = "14px sans-serif";
    context.fillText("KLASIK  •  SIMULASI", 110, 260);
    return canvas.toDataURL();
  });
  return Buffer.from(png.split(",")[1], "base64");
}

async function openWalkinFromLanding(
  page: Page,
  api = createKlasikApi(),
  mode: "alur" | "walk-in" = "walk-in",
) {
  const audit = await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
    beforeNavigate: (target) => api.install(target),
  });
  await page
    .getByRole("button", { name: "Mulai simulasi" })
    .click({ timeout: 20000 });
  const picker = page.getByRole("dialog", { name: "Mulai simulasi" });
  const walkinRadio = picker.getByRole("radio", {
    name: mode === "alur" ? /Walk-in lalu verifikasi/ : /Walk-in saja/,
  });
  await expect(walkinRadio).toBeEnabled();
  await walkinRadio.check();
  await expect(
    picker.getByRole("combobox", { name: "Paket kasus" }),
  ).toHaveCount(0);
  await picker.getByRole("button", { name: "Mulai", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/klasik\\?tahap=${mode}`));
  return audit;
}

async function requestRegistration(page: Page) {
  await page.getByLabel(/JENIS DEBITUR/i).selectOption("Perseorangan");
  await page.getByLabel(/KEWARGANEGARAAN DEBITUR/i).selectOption("WNI");
  await page.getByLabel(/JENIS IDENTITAS DEBITUR/i).selectOption("KTP");
  await page.getByLabel(/NOMOR IDENTITAS DEBITUR/i).fill("3201010101900001");

  const captchaBox = page.getByTestId("walkin-captcha-code");
  const firstCaptcha = (await captchaBox.textContent())?.trim() ?? "";
  expect(firstCaptcha.length).toBeGreaterThanOrEqual(5);
  await page.getByRole("button", { name: /Muat ulang captcha/i }).click();
  const activeCaptcha = (await captchaBox.textContent())?.trim() ?? "";
  expect(activeCaptcha.length).toBeGreaterThanOrEqual(5);
  await page.getByLabel(/CAPTCHA KEAMANAN/i).fill(activeCaptcha);

  await page.getByRole("button", { name: "Selanjutnya" }).click();
}

/** Dari cek layanan sampai layar konfirmasi, dengan data fiktif. */
async function fillForm(page: Page) {
  await requestRegistration(page);
  await page.getByRole("button", { name: "Ya", exact: true }).click();
  const data = walkinData();
  await page.getByLabel(/NAMA LENGKAP DEBITUR/i).fill(data.namaLengkap);
  await page
    .getByLabel(/JENIS KELAMIN DEBITUR/i)
    .selectOption(data.jenisKelamin);
  await page.getByLabel(/TEMPAT LAHIR DEBITUR/i).fill(data.tempatLahir);
  await page.getByLabel(/TANGGAL LAHIR DEBITUR/i).fill(data.tanggalLahir);
  await page.getByLabel(/^ALAMAT DEBITUR/i).fill(data.alamat);
  await page.getByLabel(/PROVINSI DEBITUR/i).selectOption(data.provinsi);
  await page
    .getByLabel(/KABUPATEN\/KOTA DEBITUR/i)
    .selectOption(data.kabupatenKota);
  await page.getByLabel(/ALAMAT EMAIL AKTIF/i).fill(data.email);
  await page.getByLabel(/NOMOR HANDPHONE/i).fill(data.noHandphone);
  await page
    .getByLabel(/TUJUAN PERMOHONAN INFORMASI DEBITUR/i)
    .selectOption(data.tujuanPermohonan);
  await page.getByLabel(/NAMA IBU KANDUNG DEBITUR/i).fill(data.namaIbuKandung);
  await page.getByRole("button", { name: "Selanjutnya" }).click();
  for (const label of [
    /UNGGAH IDENTITAS ASLI/i,
    /UNGGAH FOTO DIRI DENGAN IDENTITAS ASLI/i,
    /UNGGAH FOTO DIRI MENGIKUTI GAMBAR BERIKUT/i,
  ])
    await page.getByLabel(label).setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: await sampleDocument(page),
    });
  await page.getByRole("button", { name: "Selanjutnya" }).click();
  await page.getByRole("checkbox", { name: /Saya menyatakan/i }).check();
}

const seed = (mode: "alur" | "walk-in"): CreateKlasikWalkin => ({
  mode,
  participantName: "Budi Santoso",
  data: walkinData(),
  photos: { ktp: PIXEL, "foto-ktp": PIXEL, "foto-diri": PIXEL },
});

test.describe("KLASIK Walk-in (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  });

  test("Walk-in tetap bisa dipilih untuk peserta resmi di layar pendek", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 460 });
    const api = createKlasikApi();
    const audit = await openHermeticShell(page, {
      path: "/klasik",
      auth: { role: "admin" },
      beforeNavigate: (target) => api.install(target),
    });
    await page
      .getByRole("button", { name: "Mulai simulasi" })
      .click({ timeout: 20000 });
    const picker = page.getByRole("dialog", { name: "Mulai simulasi" });
    await picker.getByRole("radio", { name: /Peserta resmi/ }).check();
    for (const control of [
      picker.getByRole("heading", { name: "Mulai simulasi" }),
      picker.getByRole("radio", { name: /Walk-in saja/ }),
      picker.getByRole("button", { name: "Mulai", exact: true }),
    ]) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await picker.getByRole("radio", { name: /Walk-in saja/ }).check();
    await page.screenshot({ path: test.info().outputPath("pendek.png") });
    await picker.getByRole("radio", { name: /Diri sendiri/ }).check();
    await picker.getByRole("button", { name: "Mulai", exact: true }).click();
    await expect(page).toHaveURL(/tahap=walk-in/);
    expectHermetic(audit);
  });

  test("laptop: alur lengkap 6 layar Walk-in hingga pendaftaran berhasil", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-30T09:00:00+07:00"));
    await page.setViewportSize({ width: 1280, height: 670 });
    const audit = await openWalkinFromLanding(page);

    // Pemberitahuan simulasi lokal harus terlihat jelas.
    await expect(
      page.getByRole("note").filter({ hasText: /Simulasi pelatihan KLASIK/i }),
    ).toBeVisible();

    await expect(
      page.getByRole("img", { name: "OJK dan iDebKu" }),
    ).toBeVisible();
    // Layar 1: Cek Ketersediaan Layanan.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /CEK KETERSEDIAAN LAYANAN/i,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("1.png"),
      fullPage: true,
    });
    await requestRegistration(page);

    // Layar 2: Modal konfirmasi Pre-Registrasi.
    const confirmDialog = page.getByRole("dialog", {
      name: /Pre-Registrasi/i,
    });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText("3201010101900001");
    await page.screenshot({
      path: test.info().outputPath("2.png"),
      fullPage: true,
    });
    await confirmDialog.getByRole("button", { name: "Batal" }).click();
    await expect(confirmDialog).toBeHidden();

    await page.getByRole("button", { name: "Selanjutnya" }).click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Ya" }).click();

    await page.setViewportSize({ width: 1280, height: 1086 });
    // Layar 3: Data Registrasi + batas waktu WIB.
    await expect(
      page.getByRole("heading", { level: 1, name: /DATA REGISTRASI/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/BATAS WAKTU PENDAFTARAN : 30 DES 2026 09:15:00/i),
    ).toBeVisible();
    await expect(page.getByLabel(/NOMOR IDENTITAS DEBITUR/i)).toHaveValue(
      "3201010101900001",
    );
    await expect(page.getByLabel(/NOMOR IDENTITAS DEBITUR/i)).toBeDisabled();

    await page.screenshot({
      path: test.info().outputPath("3.png"),
      fullPage: true,
    });
    await page.getByLabel(/NAMA LENGKAP DEBITUR/i).fill("Budi Santoso");
    await page.getByLabel(/JENIS KELAMIN DEBITUR/i).selectOption("Laki-laki");
    await page.getByLabel(/TEMPAT LAHIR DEBITUR/i).fill("Bandung");
    await page.getByLabel(/TANGGAL LAHIR DEBITUR/i).fill("1990-01-15");
    await page
      .getByLabel(/^ALAMAT DEBITUR/i)
      .fill("Jl. Contoh Pelatihan No. 10");
    await page.getByLabel(/PROVINSI DEBITUR/i).selectOption("JAWA BARAT");
    await page
      .getByLabel(/KABUPATEN\/KOTA DEBITUR/i)
      .selectOption("Kota Bandung");
    await page
      .getByLabel(/ALAMAT EMAIL AKTIF/i)
      .fill("budi.latihan@example.test");
    await page.getByLabel(/NOMOR HANDPHONE/i).fill("081200000001");
    await page
      .getByLabel(/TUJUAN PERMOHONAN INFORMASI DEBITUR/i)
      .selectOption("Dokumentasi Riwayat Kredit");
    await page.getByLabel(/NAMA IBU KANDUNG DEBITUR/i).fill("Siti Aminah");

    await page.getByRole("button", { name: "Selanjutnya" }).click();

    // Layar 4: Unggah Dokumen Pendukung + Panduan Swafoto.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /UNGGAH DOKUMEN PENDUKUNG/i,
      }),
    ).toBeVisible();
    await expect(page.getByText("Pilih File", { exact: true })).toHaveCount(3);
    const instruction = page.getByText(
      /^MEMPERAGAKAN ANGKA [45] DI (SAMPING|BAWAH) WAJAH$/i,
    );
    const pose = (await instruction.innerText()).toUpperCase();
    const poseImage = page.getByRole("img", {
      name: "Contoh " + pose.toLowerCase(),
    });
    await expect(poseImage).toBeVisible();
    const position = pose.includes("BAWAH") ? "below" : "hand";
    const digits = pose.includes("4") ? "four" : "five";
    const photo = `${position}-${digits}.png`;
    await expect(poseImage).toHaveAttribute(
      "src",
      new RegExp("/" + photo + "$"),
    );
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.images, (image) => image.decode()));
    });
    await page.screenshot({
      path: test.info().outputPath("4.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Panduan Swafoto" }).click();
    const guideDialog = page.getByRole("dialog", { name: /Panduan Swafoto/i });
    await expect(guideDialog).toBeVisible();
    await expect(guideDialog).toContainText(pose);
    await guideDialog.getByRole("button", { name: "Tutup" }).click();

    await page.getByLabel(/UNGGAH IDENTITAS ASLI/i).setInputFiles({
      name: "ktp-simulasi.png",
      mimeType: "image/png",
      buffer: await sampleDocument(page),
    });
    await page
      .getByLabel(/UNGGAH FOTO DIRI DENGAN IDENTITAS ASLI/i)
      .setInputFiles({
        name: "selfie-ktp.png",
        mimeType: "image/png",
        buffer: readFileSync("src/routes/klasik/walkin/assets/with-id.png"),
      });
    await page
      .getByLabel(/UNGGAH FOTO DIRI MENGIKUTI GAMBAR BERIKUT/i)
      .setInputFiles({
        name: "pose.png",
        mimeType: "image/png",
        buffer: readFileSync(`src/routes/klasik/walkin/assets/${photo}`),
      });

    await expect(
      page.getByRole("img", { name: /Pratinjau KTP/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Selanjutnya" }).click();

    // Layar 5: Konfirmasi Registrasi + persetujuan.
    await expect(
      page.getByRole("heading", { level: 1, name: /KONFIRMASI REGISTRASI/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/NAMA LENGKAP DEBITUR/i)).toHaveValue(
      "Budi Santoso",
    );
    await expect(
      page.getByRole("img", { name: /Pratinjau KTP/i }),
    ).toBeVisible();

    await expect(page.getByText(/FOTO DIRI MENGIKUTI GAMBAR “/i)).toContainText(
      pose,
    );
    const submitBtn = page.getByRole("button", { name: "Ajukan Permohonan" });

    await expect(submitBtn).toBeDisabled();
    await page
      .getByRole("checkbox", {
        name: /Saya menyatakan bahwa seluruh data yang disampaikan adalah benar/i,
      })
      .check();
    await expect(submitBtn).toBeEnabled();
    await page.setViewportSize({ width: 1280, height: 1800 });
    await page
      .getByRole("region", { name: "Konten halaman" })
      .evaluate((node) => node.scrollTo(0, 0));
    await page
      .getByRole("region", { name: /KONFIRMASI REGISTRASI/i })
      .screenshot({ path: test.info().outputPath("5.png") });
    await page.setViewportSize({ width: 1280, height: 1024 });
    await submitBtn.click();

    // Layar 6: Pendaftaran Berhasil + salin kode + tutup.
    const successDialog = page.getByRole("dialog", {
      name: /Pendaftaran Berhasil/i,
    });
    await expect(successDialog).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "PERMOHONAN INFORMASI DEBITUR SLIK OJK",
      }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("6.png") });
    await expect(successDialog).toContainText(/WI\/PS\/DPLK\/301226\/\d{14}”/);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: undefined,
      });
    });
    await successDialog
      .getByRole("button", { name: "Salin Kode Pendaftaran" })
      .click();
    await expect(
      successDialog.getByText(/Salin kode secara manual/i),
    ).toBeVisible();
    await page.evaluate(() => Reflect.deleteProperty(navigator, "clipboard"));
    await page
      .context()
      .grantPermissions(["clipboard-write", "clipboard-read"]);
    await successDialog
      .getByRole("button", { name: "Salin Kode Pendaftaran" })
      .click();
    await expect(successDialog.getByText(/Kode disalin/i)).toBeVisible();

    await setDocumentTheme(page, "light");
    await expect
      .poll(() =>
        findLowContrastText(page.locator("#konten-halaman"), {
          selector: "p, span, h1, h2, label, button:not(:disabled)",
        }),
      )
      .toEqual([]);
    await page.screenshot({
      path: test.info().outputPath("walkin-berhasil.png"),
      fullPage: true,
    });

    await successDialog.getByRole("button", { name: "Tutup" }).click();
    await expect(successDialog).toBeHidden();
    expectHermetic(audit);
  });

  test(
    "HP: formulir Walk-in dapat diisi tanpa luapan horizontal",
    { tag: "@hp" },
    async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-30T09:00:00+07:00") });
      await page.setViewportSize({ width: 390, height: 844 });
      const audit = await openWalkinFromLanding(page);

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: /CEK KETERSEDIAAN LAYANAN/i,
        }),
      ).toBeVisible();

      const content = page.locator("#konten-halaman");
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect
          .poll(() =>
            content.evaluate((node) => node.scrollWidth - node.clientWidth),
          )
          .toBeLessThanOrEqual(0);
      }

      await page.screenshot({
        path: test.info().outputPath("walkin-hp.png"),
        fullPage: true,
      });
      await requestRegistration(page);
      await page.getByRole("button", { name: "Ya", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: /DATA REGISTRASI/i }),
      ).toBeVisible();
      await expect
        .poll(() =>
          content.evaluate((node) => node.scrollWidth - node.clientWidth),
        )
        .toBeLessThanOrEqual(0);
      await page.screenshot({
        path: test.info().outputPath("walkin-hp-registration.png"),
      });
      await page.clock.fastForward("15:01");
      const expired = page.getByRole("dialog", {
        name: /Batas Waktu Pendaftaran Habis/i,
      });
      await expect(expired).toBeVisible();
      await expired.getByRole("button", { name: "Ulangi Simulasi" }).click();
      await expect(page.getByLabel(/NOMOR IDENTITAS DEBITUR/i)).toHaveValue("");
      expectHermetic(audit);
    },
  );

  test(
    "Walk-in lalu verifikasi: gagal kirim bisa diulang, lalu permohonan yang sama diverifikasi",
    { tag: "@hp" },
    async ({ page }) => {
      const api = createKlasikApi();
      const audit = await openWalkinFromLanding(page, api, "alur");
      await fillForm(page);

      api.failNext("POST /walkins/", 503, "Server sedang sibuk.");
      await page.getByRole("button", { name: "Ajukan Permohonan" }).click();
      await expect(page.getByRole("alert")).toContainText(
        "Server sedang sibuk.",
      );
      await page.getByRole("button", { name: "Kirim lagi" }).click();
      const success = page.getByRole("dialog", {
        name: "Pendaftaran Berhasil",
      });
      await expect(success).toBeVisible();
      const [saved] = api.walkins();
      await expect(success).toContainText(saved.registration);
      expect(api.walkins()).toHaveLength(1);
      const sent = api.calls.filter((call) => call.startsWith("POST /walkins"));
      expect(new Set(sent).size).toBe(1);
      await page.screenshot({ path: test.info().outputPath("berhasil.png") });
      await success
        .getByRole("button", { name: "Lanjut ke verifikasi" })
        .click();

      await expect(
        page.getByRole("heading", { level: 1, name: "Layanan Walk In" }),
      ).toBeVisible();
      // Petugas dan tanggal terisi sejak awal; di HP kolomnya tidak tampil.
      const cells = page.locator("tbody tr").locator("td");
      await expect(cells.nth(8)).toHaveText("Admin Contoh");
      await expect(cells.nth(9)).toHaveText(
        (await cells.nth(6).textContent()) ?? "",
      );
      await page.getByRole("button", { name: /^Pilih .*Rudi Hartono/ }).click();
      await page.screenshot({ path: test.info().outputPath("antrean.png") });
      await page.getByRole("button", { name: "Proses", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Verifikasi Layanan Walk In" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
      await expect(
        page.getByRole("img", { name: /Identitas Asli/ }).first(),
      ).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("verifikasi.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Tolak", exact: true }).click();
      await page
        .getByRole("combobox", { name: "Alasan" })
        .selectOption("Dokumen Tidak Jelas");
      await page.getByLabel("Keterangan Lainnya").fill("Foto KTP buram.");
      await page.getByRole("button", { name: "Tambah Alasan" }).click();
      await page.getByRole("button", { name: "Tolak", exact: true }).click();
      await page.getByRole("button", { name: "Ya, tolak" }).click();
      await expect(
        page.getByRole("region", { name: "Keputusan terkirim" }),
      ).toContainText("Foto KTP buram.");
      expect(api.walkins()[0].status).toBe("verified");

      // Setelah dimuat ulang keputusannya tetap ada, tanpa penilaian otomatis.
      await page.reload();
      await expect(
        page.getByRole("region", { name: "Keputusan terkirim" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Bahas jawaban" }),
      ).toHaveCount(0);

      // Paket dari trainer tetap di Layanan Online.
      await page.getByRole("button", { name: "Layanan Online" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Layanan Online" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^Pilih .*Sari Wulandari/ }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Layanan Walk In" })
        .last()
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Layanan Walk In" }),
      ).toBeVisible();
      expectHermetic(audit);
    },
  );

  test("Walk-in saja berhenti di nomor pendaftaran", async ({ page }) => {
    const api = createKlasikApi();
    const audit = await openWalkinFromLanding(page, api);
    await fillForm(page);
    await page.getByRole("button", { name: "Ajukan Permohonan" }).click();
    const success = page.getByRole("dialog", { name: "Pendaftaran Berhasil" });
    await expect(success).toBeVisible();
    await expect(
      success.getByRole("button", { name: "Lanjut ke verifikasi" }),
    ).toHaveCount(0);
    expect(api.walkins()[0].mode).toBe("walk-in");
    expectHermetic(audit);
  });

  test("foto yang rusak dikembalikan ke langkah unggah", async ({ page }) => {
    const api = createKlasikApi();
    await openWalkinFromLanding(page, api);
    await fillForm(page);
    await page.getByRole("button", { name: "Kembali", exact: true }).click();
    await page.getByLabel(/UNGGAH IDENTITAS ASLI/i).setInputFiles({
      name: "rusak.png",
      mimeType: "image/png",
      buffer: Buffer.from("bukan gambar"),
    });
    await page.getByRole("button", { name: "Selanjutnya" }).click();
    await page.getByRole("button", { name: "Ajukan Permohonan" }).click();
    await expect(
      page.getByRole("heading", { name: /UNGGAH DOKUMEN PENDUKUNG/i }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("tidak bisa dibaca");
    expect(api.walkins()).toHaveLength(0);
  });

  test(
    "Riwayat menampilkan data dan foto Walk-in, bisa dilanjutkan, dan bisa dihapus",
    { tag: "@hp" },
    async ({ page }) => {
      const api = createKlasikApi();
      const id = "7a1c0000-0000-4000-8000-000000000001";
      api.seedWalkin(id, seed("alur"));
      const audit = await openHermeticShell(page, {
        path: "/klasik",
        auth: { role: "admin" },
        beforeNavigate: (target) => api.install(target),
      });
      const openRecord = async () => {
        await page
          .getByRole("button", { name: "Riwayat latihan" })
          .click({ timeout: 20000 });
        await page
          .getByRole("button", { name: "Lihat data Rudi Hartono" })
          .click();
      };
      await openRecord();
      const history = page.getByRole("dialog", { name: "Riwayat latihan" });
      await expect(history).toContainText("3201010101900001");
      await expect(history).toContainText("Belum diverifikasi");
      await expect(history.getByRole("img")).toHaveCount(3);
      await history
        .getByRole("button", { name: "Lanjutkan ke verifikasi" })
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Layanan Walk In" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Selesai latihan" }).click();

      await openRecord();
      await history
        .getByRole("button", { name: "Hapus data dan foto" })
        .click();
      const confirm = page.getByRole("dialog", {
        name: "Hapus data walk-in ini?",
      });
      await page.screenshot({ path: test.info().outputPath("hapus.png") });
      await confirm.getByRole("button", { name: "Batal" }).click();
      expect(api.walkins()).toHaveLength(1);

      await history
        .getByRole("button", { name: "Hapus data dan foto" })
        .click();
      api.failNext("DELETE /walkins/", 502, "Fotonya belum bisa dihapus.");
      await confirm.getByRole("button", { name: "Hapus", exact: true }).click();
      await expect(history.getByRole("alert")).toContainText(
        "Fotonya belum bisa dihapus.",
      );
      await page.screenshot({ path: test.info().outputPath("rincian.png") });
      await history
        .getByRole("button", { name: "Hapus data dan foto" })
        .click();
      await confirm.getByRole("button", { name: "Hapus", exact: true }).click();
      await expect(history).toContainText("Belum ada data Walk-in.");
      expect(api.walkins()).toHaveLength(0);
      expectHermetic(audit);
    },
  );
});
