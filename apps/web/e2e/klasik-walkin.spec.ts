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
import { createKlasikApi } from "./helpers/klasikApi";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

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

async function openWalkinFromLanding(page: Page) {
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
  const walkinRadio = picker.getByRole("radio", { name: /Walk-in/ });
  await expect(walkinRadio).toBeEnabled();
  await walkinRadio.check();
  await expect(
    picker.getByRole("combobox", { name: "Paket kasus" }),
  ).toHaveCount(0);
  await picker.getByRole("button", { name: "Mulai", exact: true }).click();
  await expect(page).toHaveURL(/\/klasik\?tahap=walk-in/);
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
      picker.getByRole("radio", { name: /Walk-in/ }),
      picker.getByRole("button", { name: "Mulai", exact: true }),
    ]) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await picker.getByRole("radio", { name: /Walk-in/ }).check();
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
});
