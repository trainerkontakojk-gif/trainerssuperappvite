/**
 * Latihan verifikasi KLASIK (hermetic): plans/markdown/klasik-landing.md.
 * Permohonannya fiktif, dari API KLASIK di memori (`helpers/klasikApi.ts`).
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { readDownloadedWorkbook } from "./helpers/sidakReportsDataHarness";
import { createKlasikApi } from "./helpers/klasikApi";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

async function openQueue(page: Page, api = createKlasikApi()) {
  api.keepOnlyPackage("Lengkap semua jenis");
  const audit = await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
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
  await expect(
    picker.getByRole("radio", { name: /Walk-in lalu verifikasi/ }),
  ).toBeChecked();
  await picker.getByRole("radio", { name: /Verifikasi saja/ }).check();
  await expect(picker.getByRole("combobox")).toHaveCount(0);
  await expect(picker).toContainText("Lengkap semua jenis, 6 kasus");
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

/** Escape baru didengar setelah jendela dokumen mengambil fokus. */
async function closeDialog(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeFocused();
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
  // Filter baru ada setelah antreannya selesai dimuat.
  await expect(
    page.getByRole("heading", { level: 1, name: "Layanan Online" }),
  ).toBeVisible();
  await expect(page.getByText("Memuat antrean…")).toHaveCount(0);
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

  test("riwayat privat tidak mengakui simpan yang gagal", async ({ page }) => {
    const api = createKlasikApi();
    await openQueue(page, api);
    await openCase(page, "Bagas Nugroho");
    api.failNext("POST /sessions/", 503, "Coba simpan lagi.");
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await page.getByRole("button", { name: "Ya, setujui" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Keputusan terkirim" }),
    ).toHaveCount(0);
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expectSubmittedWithoutKey(page);
  });

  test("riwayat privat membuka paket selesai langsung pada daftar selesai", async ({
    page,
  }) => {
    const api = createKlasikApi();
    await openQueue(page, api);
    api.packages()[0].caseIds.splice(1);
    await page.reload();
    await openCase(page, "Sari Wulandari");
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expectSubmittedWithoutKey(page);
    await page.goto(APP_ORIGIN + "/klasik");
    await page.getByRole("button", { name: "Riwayat latihan" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Tinjau" })
      .click();
    await expect(
      page.getByRole("combobox", { name: "Status Pendaftaran" }),
    ).toHaveValue("Selesai Latihan");
    await openCase(page, "Sari Wulandari");
    api.cases()[0].version++;
    await page.reload();
    await expect(page.getByRole("alert")).toContainText(
      "Isi paket sudah berubah",
    );
    await expect(
      page.getByRole("button", { name: "Bahas jawaban" }),
    ).toHaveCount(0);
  });

  test("@hp unduh rekap Excel hanya berisi keputusan sesi terpilih", async ({
    page,
  }) => {
    await openQueue(page);
    await openCase(page, "Bagas Nugroho");
    await page.getByRole("button", { name: "Tolak", exact: true }).click();
    await addReason(page, "Dokumen Tidak Jelas", "Tulisan kabur");
    await page.getByRole("button", { name: "Tolak", exact: true }).click();
    await confirm(page, "Tolak permohonan ini?", "Ya, tolak");
    await expectSubmittedWithoutKey(page);
    await page.goto(APP_ORIGIN + "/klasik");
    await page.getByRole("button", { name: "Riwayat latihan" }).click();
    const history = page.getByRole("dialog", { name: "Riwayat latihan" });
    await history.getByRole("button", { name: "Rekap" }).click();
    await expect(
      history.getByRole("button", { name: "Unduh Excel" }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("rekap.png") });
    const download = page.waitForEvent("download");
    await history.getByRole("button", { name: "Unduh Excel" }).click();
    const workbook = await readDownloadedWorkbook(await download);
    expect(workbook.KLASIK).toHaveLength(2);
    expect(workbook.KLASIK[1]).toEqual(
      expect.arrayContaining([
        "Tolak",
        "Dokumen Tidak Jelas",
        "Tulisan kabur",
        "Belum tepat",
      ]),
    );
    expect(JSON.stringify(workbook)).not.toMatch(
      /https?:|Bagas Nugroho|@example/,
    );
  });

  test("@hp riwayat privat bertahan setelah muat ulang", async ({ page }) => {
    await openQueue(page);
    await openCase(page, "Bagas Nugroho");
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await confirm(page, "Setujui permohonan ini?", "Ya, setujui");
    await expect(
      page.getByRole("region", { name: "Keputusan terkirim" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Keputusan terkirim" }),
    ).toBeVisible();
    await expect(page.getByText("Belum tepat")).toHaveCount(0);
    await page.goto(APP_ORIGIN + "/klasik");
    await page.getByRole("button", { name: "Riwayat latihan" }).click();
    const history = page.getByRole("dialog", { name: "Riwayat latihan" });
    await expect(history).toContainText("1 dari 6");
    await page.screenshot({ path: test.info().outputPath("riwayat.png") });
    await expect(history.getByText("Belum tepat")).toHaveCount(0);
    await history.getByRole("button", { name: "Rekap" }).click();
    await expect(history).toContainText(
      "0 dari 1 keputusan memenuhi seluruh kriteria",
    );
    await history.getByText("Belum tepat", { exact: true }).click();
    await expect(history).toContainText("Dokumen Tidak Jelas");
    await history.getByRole("button", { name: "Kembali ke riwayat" }).click();
    await history.getByRole("button", { name: "Lanjutkan" }).click();
    await expect(await discuss(page, "Bagas Nugroho")).toContainText(
      "Belum tepat",
    );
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

    // Dua keputusan tetap selesai setelah muat ulang.
    await page.reload();
    await page.getByRole("button", { name: "Kembali Ke Daftar" }).click();
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(4);
    await page
      .getByRole("combobox", { name: "Status Pendaftaran" })
      .selectOption("Selesai Latihan");
    await page.getByRole("button", { name: "Tampilkan" }).click();
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(2);
    for (const person of ["Bagas Nugroho", "Sari Wulandari"])
      await expect(
        page.getByRole("button", { name: new RegExp("^Pilih .*" + person) }),
      ).toBeVisible();
  });

  test("foto dibuka di jendela melayang seperti iDebKu", async ({ page }) => {
    await openQueue(page);
    await openCase(page, "Dewi Anggraini");
    const open = (name: RegExp) => page.getByRole("button", { name }).click();
    await open(/^Perbesar Identitas Asli/);
    const ktp = page.getByRole("dialog", { name: /^Identitas Asli/ });
    await expect(ktp).toBeFocused();
    const art = ktp.getByRole("img", { name: /^KTP latihan/ });
    const boxOf = async (target: Locator) => {
      const box = await target.boundingBox();
      if (!box) throw new Error("Elemen tidak terlihat");
      return {
        x: Math.round(box.x),
        y: Math.round(box.y),
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
    };
    const drag = async (target: Locator, dx: number, dy: number) => {
      const box = await boxOf(target);
      const x = box.x + Math.min(40, box.width / 2);
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      await page.mouse.up();
    };

    // Tombolnya sama dengan iDebKu, tanpa tambahan.
    await expect(ktp.getByRole("button")).toHaveCount(9);
    for (const name of [
      "Besarkan jendela",
      "Tutup",
      "Perbesar",
      "Perkecil",
      "Dokumen sebelumnya",
      "Layar penuh",
      "Dokumen berikutnya",
      "Kembalikan ke awal",
      "Putar",
    ])
      await expect(
        ktp.getByRole("button", { name, exact: true }),
      ).toBeVisible();

    const size = async () => {
      const { width, height } = await boxOf(art);
      return { width, height };
    };
    const start = await boxOf(ktp);
    const photo = await size();
    await drag(ktp.getByRole("heading"), 60, 30);
    expect(await boxOf(ktp)).toEqual({
      ...start,
      x: start.x + 60,
      y: start.y + 30,
    });
    await drag(ktp.getByRole("heading"), -60, -30);

    // Tiap sisi dan sudut menarik jendelanya; ukuran foto tetap.
    for (const edge of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
      const before = await boxOf(ktp);
      const dx = edge.includes("e") ? 12 : edge.includes("w") ? -12 : 0;
      const dy = edge.includes("s") ? 12 : edge.includes("n") ? -12 : 0;
      await drag(ktp.locator(`[data-edge="${edge}"]`), dx, dy);
      expect(await boxOf(ktp), edge).toEqual({
        x: before.x + Math.min(dx, 0),
        y: before.y + Math.min(dy, 0),
        width: before.width + Math.abs(dx),
        height: before.height + Math.abs(dy),
      });
    }
    expect(await size()).toEqual(photo);

    await ktp.getByRole("button", { name: "Besarkan jendela" }).click();
    expect((await boxOf(ktp)).width).toBeGreaterThan(1200);
    expect(await size()).toEqual(photo);
    await ktp.getByRole("button", { name: "Kecilkan jendela" }).click();

    await ktp.getByRole("button", { name: "Layar penuh" }).click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement?.role))
      .toBe("dialog");
    await ktp.getByRole("button", { name: "Layar penuh" }).click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement))
      .toBeNull();

    // Roda mouse membesarkan foto di titik yang ditunjuk kursor.
    const spot = await boxOf(art);
    const cursor = { x: spot.x + spot.width / 4, y: spot.y + spot.height / 4 };
    await page.mouse.move(cursor.x, cursor.y);
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, -100);
    await expect
      .poll(async () => (await size()).width / photo.width)
      .toBeGreaterThan(1.7);
    const zoomed = await boxOf(art);
    expect(Math.abs((cursor.x - zoomed.x) / zoomed.width - 0.25)).toBeLessThan(
      0.05,
    );
    expect(Math.abs((cursor.y - zoomed.y) / zoomed.height - 0.25)).toBeLessThan(
      0.05,
    );
    await page.screenshot({ path: test.info().outputPath("zoom.png") });
    const reset = ktp.getByRole("button", { name: "Kembalikan ke awal" });
    await reset.click();
    const fitted = await size();
    await ktp.getByRole("button", { name: "Putar" }).click();
    await expect
      .poll(size)
      .toEqual({ width: fitted.height, height: fitted.width });
    await reset.click();
    await expect.poll(size).toEqual(fitted);

    // Halaman di belakangnya tetap jelas dan bisa dipakai.
    await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);
    await drag(ktp.getByRole("heading"), -500, 0);
    await page.getByRole("button", { name: "Verifikasi Dukcapil" }).click();
    await expect(ktp).toBeVisible();

    // Beberapa jendela sekaligus; Escape menutup yang paling depan.
    await open(/^Perbesar Foto Diri Meng/);
    const pose = page.getByRole("dialog", { name: /^Foto Diri Meng/ });
    await expect(pose).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(2);
    await page.screenshot({ path: test.info().outputPath("jendela.png") });
    await page.keyboard.press("Escape");
    await expect(pose).toHaveCount(0);
    await expect(ktp).toBeVisible();

    await ktp.getByRole("button", { name: "Dokumen berikutnya" }).click();
    await expect(
      page.getByRole("dialog", { name: "Foto Diri dengan Identitas Asli" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Dokumen sebelumnya" }).click();
    await ktp.getByRole("button", { name: "Tutup", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test(
    "HP: jendela foto mengisi layar dan bisa dicubit",
    { tag: "@hp" },
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await openQueue(page);
      await openCase(page, "Dewi Anggraini");
      await page.getByRole("button", { name: /^Perbesar Identitas/ }).click();
      const ktp = page.getByRole("dialog", { name: /^Identitas Asli/ });
      const art = ktp.getByRole("img", { name: /^KTP latihan/ });
      const width = async () => (await art.boundingBox())?.width ?? 0;
      await expect.poll(width).toBeGreaterThan(280);
      for (const button of await ktp.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
      const start = await width();
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove", gap: number) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [
            { x: 160 - gap, y: 370, id: 0 },
            { x: 160 + gap, y: 370, id: 1 },
          ],
        });
      await touch("touchStart", 40);
      await touch("touchMove", 60);
      await touch("touchMove", 80);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await expect.poll(width).toBeGreaterThan(start * 1.7);
      await ktp.getByRole("button", { name: "Kembalikan ke awal" }).click();
      await page.screenshot({ path: test.info().outputPath("hp-foto.png") });
      await ktp.getByRole("button", { name: "Tutup", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    },
  );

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

for (const changed of [false, true]) {
  test(
    "@hp bandingkan sesi " +
      (changed ? "menolak versi berbeda" : "memadankan urutan berbeda"),
    async ({ page }) => {
      await assertLocalDevOnlyTargetAt(APP_ORIGIN);
      const api = createKlasikApi();
      const pack = api.packages()[0];
      for (const [i, name] of ["Rina", "Dani"].entries()) {
        for (const caseId of i ? [...pack.caseIds].reverse() : pack.caseIds) {
          api.seedDecision(api.cases()[i].id, {
            packageId: pack.id,
            participantName: name,
            caseId,
            version: changed && i ? 2 : 1,
            decision: "approved",
            dukcapilChecked: i === 0,
            rejections: [],
          });
        }
      }
      await openHermeticShell(page, {
        path: "/klasik",
        auth: { role: "admin" },
        beforeNavigate: (target) => api.install(target),
      });
      await page.getByRole("button", { name: "Riwayat latihan" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("checkbox", { name: /Rina/ }).check();
      await dialog.getByRole("checkbox", { name: /Dani/ }).check();
      await dialog.getByRole("button", { name: "Bandingkan" }).click();
      if (changed) {
        await expect(dialog.getByRole("alert")).toContainText("versi kasus");
        await expect(dialog.getByRole("table")).toHaveCount(0);
      } else {
        const table = dialog.getByRole("table");
        await expect(
          table
            .getByRole("row")
            .filter({ hasText: "Data lengkap" })
            .getByRole("cell"),
        ).toHaveText(["Tepat", "Belum tepat"]);
        await expect(dialog).toContainText("1 dari 3");
        await expect(dialog).toContainText("0 dari 3");
        await page.screenshot({ path: test.info().outputPath("banding.png") });
      }
      await dialog.getByRole("button", { name: "Kembali ke riwayat" }).click();
      await expect(dialog.getByRole("checkbox")).toHaveCount(2);
    },
  );
}

test("@hp sesi bersama memantau progres dan mengakhiri ruang", async ({
  page,
}) => {
  await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  const api = createKlasikApi();
  const pack = api.packages()[0];
  const room = {
    id: pack.id,
    packageId: pack.id,
    title: pack.title,
    total: 3,
    status: "active",
    members: [{ name: "Peserta Rina", completed: 0 }],
  };
  let created = false;
  await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
    beforeNavigate: async (target) => {
      await api.install(target);
      await target.route("**/api/v1/klasik/rooms**", async (route) => {
        const req = route.request();
        if (req.url().endsWith("/end")) room.status = "ended";
        else if (req.method() === "POST") {
          expect(req.postDataJSON()).toEqual({ packageId: pack.id });
          created = true;
        }
        await route.fulfill({
          json: { success: true, data: created ? room : null },
        });
      });
    },
  });
  await page.getByRole("button", { name: "Latihan bersama" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("combobox").selectOption(pack.id);
  await dlg.getByRole("button", { name: "Buat ruang" }).click();
  await expect(dlg).toContainText("Peserta Rina");
  await expect(dlg).toContainText("0 dari 3");
  room.members[0].completed = 2;
  await expect(dlg).toContainText("2 dari 3", { timeout: 12000 });
  await page.screenshot({ path: test.info().outputPath("monitor.png") });
  await dlg.getByRole("button", { name: "Akhiri sesi" }).click();
  await dlg.getByRole("button", { name: "Ya, akhiri" }).click();
  await expect(dlg).toContainText("Sesi berakhir");
});

test("@hp sesi bersama peserta masuk, memulihkan sesi dan menerima penutupan", async ({
  page,
}) => {
  await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  const api = createKlasikApi();
  const pack = api.packages()[0];
  const session = {
    id: pack.id,
    packageId: pack.id,
    participantName: "Peserta Rina",
    roomStatus: "active",
    entries: [],
    queue: pack.caseIds.map((id) => ({ id, version: 1 })),
  };
  await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
    beforeNavigate: async (target) => {
      await api.install(target);
      const respond = (data: unknown) => ({ json: { success: true, data } });
      await target.route("**/api/v1/klasik/rooms", (r) =>
        r.fulfill(respond(null)),
      );
      await target.route("**/api/v1/klasik/rooms/" + pack.id + "/join", (r) =>
        r.fulfill(respond(session)),
      );
      await target.route("**/api/v1/klasik/sessions/" + pack.id, (r) =>
        r.fulfill(respond(session)),
      );
      await target.route(
        "**/api/v1/klasik/sessions/" + pack.id + "/room",
        (r) => r.fulfill(respond(session.roomStatus)),
      );
    },
  });
  await page.getByRole("button", { name: "Latihan bersama" }).click();
  await page.getByLabel("Kode dari pemandu").fill(pack.id);
  await page.getByRole("button", { name: "Gabung ruang" }).click();
  await expect(
    page.getByRole("heading", { name: "Layanan Online", exact: true }),
  ).toBeVisible();
  await page.reload();
  await openCase(page, "Sari Wulandari");
  session.roomStatus = "ended";
  await expect(
    page.getByText("Sesi sudah berakhir.", { exact: false }),
  ).toBeVisible({ timeout: 12000 });
  await expect(
    page.getByRole("button", { name: "Setuju", exact: true }),
  ).toHaveCount(0);
});
