/**
 * Latihan verifikasi KLASIK (hermetic): plans/markdown/klasik-landing.md.
 * Permohonannya fiktif, dari API KLASIK di memori (`helpers/klasikApi.ts`).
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

async function openQueue(page: Page) {
  const api = createKlasikApi();
  const audit = await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "trainer" },
    beforeNavigate: (target) => api.install(target),
  });
  await page
    .getByRole("button", { name: "Mulai simulasi" })
    .click({ timeout: 20000 });
  const picker = page.getByRole("dialog", { name: "Mulai simulasi" });
  await expect(
    picker.getByRole("radio", { name: /Diri sendiri/ }),
  ).toBeChecked();
  await expect(
    picker.getByRole("radio", { name: /Peserta resmi/ }),
  ).toBeVisible();
  await expect(picker.getByRole("radio", { name: /Walk-in/ })).toBeDisabled();
  await expect(
    picker.getByRole("radio", { name: /Verifikasi data/ }),
  ).toBeChecked();
  await picker
    .getByRole("combobox", { name: "Paket kasus" })
    .selectOption({ label: "Lengkap semua jenis (6 kasus)" });
  await page.screenshot({ path: test.info().outputPath("pilihan.png") });
  await picker.getByRole("button", { name: "Mulai", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Layanan Online" }),
  ).toBeVisible();
  return audit;
}

/** Memilih baris tidak membuka permohonan; hanya Proses yang membukanya. */
async function openCase(page: Page, name: string) {
  const row = page.getByRole("button", {
    name: new RegExp(`^Pilih .*${name}`),
  });
  await row.dblclick();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", { level: 1, name: "Layanan Online" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Proses", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Verifikasi Layanan Online" }),
  ).toBeVisible();
}

/** Satu alasan penolakan: pilihan Alasan lalu Keterangan Lainnya. */
async function addReason(page: Page, reason: string, note: string) {
  await page.getByRole("combobox", { name: "Alasan" }).selectOption(reason);
  await page.getByLabel("Keterangan Lainnya").fill(note);
  await page.getByRole("button", { name: "Tambah Alasan" }).click();
  await expect(page.getByRole("row", { name: new RegExp(note) })).toBeVisible();
}

/** Escape baru didengar setelah dialog mengambil fokus. */
async function closeDialog(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

/** Keputusan baru berlaku setelah dikonfirmasi. */
async function confirm(page: Page, title: string, answer: string) {
  const dialog = page.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: answer, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

/** Kunci jawaban tidak tampil setelah mengirim; dibuka dari daftar selesai. */
async function expectSubmittedWithoutKey(page: Page) {
  const sent = page.getByRole("region", { name: "Keputusan terkirim" });
  await expect(sent.getByRole("heading")).toBeFocused();
  await expect(sent).toContainText("dibahas bersama trainer");
  await expect(page.getByText(/tepat|seharusnya|padahal/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bahas jawaban" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Kembali Ke Daftar" }).click();
}

async function discuss(page: Page, name: string) {
  const status = page.getByRole("combobox", { name: "Status Pendaftaran" });
  // Di HP filternya tidak tampil dan semua permohonan tetap terlihat.
  if (await status.isVisible()) {
    await status.selectOption("Selesai Latihan");
    await page.getByRole("button", { name: "Tampilkan" }).click();
  }
  await openCase(page, name);
  await page.getByRole("button", { name: "Bahas jawaban" }).click();
  const discussion = page.getByRole("region", { name: "Pembahasan" });
  await expect(discussion.getByRole("heading")).toBeFocused();
  return discussion;
}

const overflow = (page: Page) =>
  page
    .locator("#konten-halaman")
    .evaluate((node) => node.scrollWidth - node.clientWidth);

test.describe("KLASIK verifikasi (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  });

  test("menolak foto yang tidak sesuai, lalu membahas jawabannya", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const audit = await openQueue(page);
    await expect(
      page.getByRole("button", { name: "Proses", exact: true }),
    ).toBeDisabled();
    // Menu aplikasi diganti menu iDebKu; hanya Layanan Online yang aktif.
    await expect(page.getByRole("link", { name: /TELEFUN/ })).toHaveCount(0);
    const menu = page.getByRole("navigation", { name: "Menu latihan iDebKu" });
    await expect(
      menu.getByRole("button", { name: "Layanan Online" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(menu.locator("button:enabled")).toHaveCount(1);
    const filter = page.getByRole("form", { name: "Filter permohonan" });
    const status = filter.getByRole("combobox", { name: "Status Pendaftaran" });
    await expect(status).toHaveValue("Sedang Dalam Antrian Verifikasi");
    await expect(filter.locator("input:enabled, select:enabled")).toHaveCount(
      1,
    );
    await page.getByLabel("Cari Nama Lengkap Debitur").fill("dewi");
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(1);
    await page.getByLabel("Cari Nama Lengkap Debitur").fill("");
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(6);
    await page.screenshot({ path: test.info().outputPath("daftar.png") });
    await openCase(page, "Dewi Anggraini");

    await expect(page.getByRole("table", { name: "Data Diri" })).toContainText(
      "Nama Ibu Kandung Debitur",
    );
    const dukcapil = page.getByRole("table", { name: "Verifikasi Dukcapil" });
    await expect(dukcapil).not.toContainText("Sesuai");
    await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
    await expect(dukcapil).toContainText("Sesuai (100)");

    await expect(
      page.getByText(/Memperagakan Angka 4 di Samping Wajah/),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /^Perbesar Foto Diri Meng/ })
      .click();
    const photo = page.getByRole("dialog");
    await expect(
      photo.getByRole("img", { name: /memperagakan angka 2/ }),
    ).toBeVisible();
    await closeDialog(page);

    await page
      .locator("#konten-halaman")
      .evaluate((node) => node.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath("detail.png") });
    await page.getByRole("button", { name: "Tolak", exact: true }).hover();
    await page.screenshot({ path: test.info().outputPath("keputusan.png") });
    await page.getByRole("button", { name: "Tolak", exact: true }).click();
    // Formulir penolakan hanya punya Tolak dan Batal Tolak.
    const decision = page.getByRole("region", { name: "Hasil Verifikasi" });
    // Daftar resmi iDebKu, dengan urutan aslinya.
    await expect(
      decision.getByRole("combobox", { name: "Alasan" }).getByRole("option"),
    ).toHaveText([
      "Pilih...",
      "Data Tidak Tervalidasi Dukcapil",
      "Data dan Dokumen Berbeda",
      "Dokumen Tidak Jelas",
      "Dokumen Tidak Sesuai Ketentuan",
      "Lainnya",
    ]);
    const approve = decision.getByRole("button", { name: "Setuju" });
    const cancel = decision.getByRole("button", { name: "Batal Verifikasi" });
    const send = decision.getByRole("button", { name: "Tolak", exact: true });
    await expect(send).toBeDisabled();
    await expect(approve).toHaveCount(0);
    await expect(cancel).toHaveCount(0);
    await decision.getByRole("button", { name: "Batal Tolak" }).click();
    await expect(approve).toBeVisible();
    await expect(cancel).toBeVisible();
    await send.click();
    await addReason(
      page,
      "Dokumen Tidak Sesuai Ketentuan",
      "Peragakan angka 4.",
    );
    for (const theme of ["dark", "light"] as const) {
      await setDocumentTheme(page, theme);
      expect(
        await findLowContrastText(page.locator("#konten-halaman"), {
          selector:
            "p, span, strong, h1, h2, h3, button:not(:disabled), th, td",
        }),
      ).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath(`tolak-${theme}.png`),
      });
    }
    const sent = page.getByRole("region", { name: "Keputusan terkirim" });
    await send.click();
    await page.screenshot({ path: test.info().outputPath("konfirmasi.png") });
    await confirm(page, "Tolak permohonan ini?", "Batal");
    await expect(sent).toHaveCount(0);
    await send.click();
    await confirm(page, "Tolak permohonan ini?", "Ya, tolak");
    await expect(sent).toContainText("Peragakan angka 4.");
    await page.screenshot({ path: test.info().outputPath("terkirim.png") });
    await expectSubmittedWithoutKey(page);
    // Yang selesai keluar dari antrean, juga tanpa tanda tepat atau keliru.
    await expect(page.getByRole("row", { name: /Dewi Anggraini/ })).toHaveCount(
      0,
    );
    const discussion = await discuss(page, "Dewi Anggraini");
    await expect(discussion).toContainText("Tepat");
    await expect(discussion).toContainText("angka 2, padahal diminta angka 4");
    await page.screenshot({ path: test.info().outputPath("pembahasan.png") });
    expectHermetic(audit);
  });

  test("keputusan keliru dan Dukcapil yang terlewat ditandai", async ({
    page,
  }) => {
    await openQueue(page);
    await openCase(page, "Bagas Nugroho");
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expectSubmittedWithoutKey(page);
    const discussion = await discuss(page, "Bagas Nugroho");
    await expect(discussion).toContainText("Belum tepat");
    await expect(discussion).toContainText("Dokumen Tidak Jelas");
    await expect(discussion).toContainText(
      "Verifikasi Dukcapil belum dijalankan",
    );
    await page.getByRole("button", { name: "Kembali Ke Daftar" }).click();

    await openCase(page, "Sari Wulandari");
    await page.getByRole("button", { name: "Batal Verifikasi" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Layanan Online" }),
    ).toBeVisible();

    // Alamat yang ditulis lengkap menurunkan nilainya, tetapi tetap disetujui.
    await openCase(page, "Sari Wulandari");
    await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
    await expect(
      page.getByRole("row", {
        name: /^Alamat (Tidak )?Sesuai \((6\d|7\d|80)\)/,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expectSubmittedWithoutKey(page);
    const approved = await discuss(page, "Sari Wulandari");
    await expect(approved.getByRole("heading")).toHaveText("Tepat");
    await expect(approved).toContainText("bukan alasan menolak");

    // Muat ulang tetap di paket yang sama; hasilnya memang belum disimpan.
    await page.reload();
    await page.getByRole("button", { name: "Kembali Ke Daftar" }).click();
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(6);
  });

  test("ahli waris dan badan usaha memuat dokumennya sendiri", async ({
    page,
  }) => {
    await openQueue(page);
    await openCase(page, "Harun Santoso");
    await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
    await expect(
      page.getByRole("table", { name: "Verifikasi Dukcapil" }),
    ).toContainText("Data Ditemukan, Meninggal Dunia");
    await page.getByRole("button", { name: /Akta kematian/i }).click();
    await expect(page.getByRole("dialog")).toContainText("Harun Santoso");
    await closeDialog(page);

    // Tombol kembali browser membuka daftar, bukan keluar dari KLASIK.
    await page.goBack();
    await openCase(page, "PT Contoh Maju Bersama");
    await expect(page.getByRole("table", { name: "Data Diri" })).toContainText(
      "Nomor Akta Pendirian",
    );
    await expect(
      page.getByRole("button", { name: "Verifikasi Dukcapil" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expectSubmittedWithoutKey(page);
    await expect(await discuss(page, "PT Contoh Maju Bersama")).toContainText(
      "Tepat",
    );
  });

  test(
    "HP: daftar, detail, dan penolakan muat tanpa geser menyamping",
    { tag: "@hp" },
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openQueue(page);
      await page.screenshot({ path: test.info().outputPath("hp-daftar.png") });
      await openCase(page, "Dimas Prasetyo");
      await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
      await page.getByRole("button", { name: "Tolak", exact: true }).click();
      await addReason(
        page,
        "Data dan Dokumen Berbeda",
        "Nama berbeda dengan KTP.",
      );
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
      }
      await page.screenshot({ path: test.info().outputPath("hp-tolak.png") });
      await page
        .locator("#konten-halaman")
        .evaluate((node) => node.scrollTo(0, 0));
      await page.screenshot({ path: test.info().outputPath("hp-detail.png") });

      // Alasan kedua yang juga benar tidak menggagalkan jawaban.
      await addReason(
        page,
        "Data Tidak Tervalidasi Dukcapil",
        "Nilai nama di bawah batas.",
      );
      await page.getByRole("button", { name: "Tolak", exact: true }).click();
      await confirm(page, "Tolak permohonan ini?", "Ya, tolak");
      await expectSubmittedWithoutKey(page);
      const discussion = await discuss(page, "Dimas Prasetyo");
      await expect(discussion.getByRole("heading")).toHaveText("Tepat");
      await page.screenshot({ path: test.info().outputPath("hp-bahas.png") });
    },
  );
});
