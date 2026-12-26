/**
 * E2E perilaku halaman Periode QA SIDAK (`/sidak/periods`).
 *
 * Hermetic: semua `/api` dijawab harness stateful (`sidakPeriodsHarness.ts`),
 * guard jaringan fail-closed, target dibuktikan dev-server lokal. Tidak ada
 * Supabase/produksi yang disentuh. Kontrak: `plans/markdown/sidak-periods-year-grid.md`.
 */

import { expect, test, type Page } from "@playwright/test";
import { settleFiniteAnimations } from "./helpers/settleAnimations";
import {
  assertLocalDevOnlyTarget,
  captured,
  capturedParams,
  clearFailures,
  emptyStore,
  expectIsolation,
  failAlways,
  failNext,
  openPeriods,
  resetStore,
  SEED,
  startAudit,
  storedPeriods,
  USED_ID,
  USED_MESSAGE,
  type OpenPeriodsOptions,
} from "./helpers/sidakPeriodsHarness";

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

// Sebelum 16 Desember, saat periode QA berjalan masih bulan kalender ini.
const now = new Date("2026-12-10T03:00:00.000Z");
const currentYear = now.getFullYear();

test.beforeEach(async ({ page }) => {
  resetStore();
  await page.clock.setFixedTime(now);
});

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

async function open(page: Page, opts: OpenPeriodsOptions = {}) {
  const audit = startAudit();
  await openPeriods(page, audit, opts);
  await expect(
    page.getByRole("heading", { level: 1, name: "Periode QA" }),
  ).toBeVisible({ timeout: 20000 });
  return audit;
}

const yearList = (page: Page, year: number) =>
  page.getByRole("list", { name: `Periode ${year}`, exact: true });
const monthItem = (page: Page, year: number, month: number) =>
  yearList(page, year)
    .getByRole("listitem")
    .nth(month - 1);
const addMonth = (page: Page, label: string) =>
  page.getByRole("button", { name: `Tambah ${label}`, exact: true });
const deleteMonth = (page: Page, label: string) =>
  page.getByRole("button", { name: `Hapus ${label}`, exact: true });
const openYear = (page: Page) =>
  page.getByRole("combobox", { name: "Buka tahun", exact: true });

test.describe("Periode QA (SIDAK)", () => {
  test("a layout: satu bagian per tahun terbaru dulu, 12 bulan Januari–Desember, aksi terlihat tanpa hover", async ({
    page,
  }) => {
    const audit = await open(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Periode QA" }),
    ).toHaveCount(1);

    // Tahun berjalan selalu tampil, ditambah tahun yang punya periode.
    const years = [...new Set([2026, 2025, 2023, currentYear])].sort(
      (a, b) => b - a,
    );
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(
      years.map(String),
    );

    const items2026 = yearList(page, 2026).getByRole("listitem");
    await expect(items2026).toHaveCount(12);
    for (const [i, name] of MONTHS.entries()) {
      await expect(items2026.nth(i)).toContainText(name);
    }

    // Ringkasan tahun dari data pemakaian.
    await expect(
      page.getByText("2 dari 12 bulan dibuat · 137 temuan"),
    ).toBeVisible();

    // Bulan yang ada: tombol hapus langsung terlihat; bulan kosong: tombol tambah.
    for (const btn of [
      deleteMonth(page, "Maret 2026"),
      deleteMonth(page, "Januari 2025"),
      addMonth(page, "Agustus 2026"),
    ]) {
      await expect(btn).toBeVisible();
      await expect(btn).toHaveCSS("opacity", "1");
    }

    // Penanda bulan berjalan.
    await expect(
      monthItem(page, currentYear, now.getMonth() + 1),
    ).toContainText("Berjalan");
    await expect(page.getByText("Berjalan", { exact: true })).toHaveCount(1);

    expect(
      await page.locator("#konten-halaman .uppercase").count(),
      "tidak ada teks uppercase di konten halaman",
    ).toBe(0);
    expectIsolation(audit);
  });

  test(
    "a2 setelah 15 Desember: Januari tahun depan bertanda Berjalan, bukan Bulan ini",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.clock.setFixedTime(new Date("2026-12-26T03:00:00.000Z"));
      const viewport =
        testInfo.project.use.viewport ?? { width: 1440, height: 900 };
      const audit = await open(page, { viewport });
      await openYear(page).click();
      await page.getByRole("option", { name: "2027", exact: true }).click();

      await expect(monthItem(page, 2027, 1)).toContainText("Berjalan");
      await expect(page.getByText("Berjalan", { exact: true })).toHaveCount(1);
      await expect(page.getByText("Bulan ini")).toHaveCount(0);
      expectIsolation(audit);
    },
  );

  test("b tambah: klik bulan kosong menghasilkan tepat satu POST, bulan terisi, toast sukses", async ({
    page,
  }) => {
    const audit = await open(page);

    await addMonth(page, "Agustus 2026").click();

    await expect(
      page.getByText("Periode Agustus 2026 ditambahkan."),
    ).toBeVisible();
    await expect(deleteMonth(page, "Agustus 2026")).toBeVisible();
    // Fokus pindah ke kontrol bulan yang baru dibuat, tidak jatuh ke body.
    await expect(deleteMonth(page, "Agustus 2026")).toBeFocused();
    await expect(addMonth(page, "Agustus 2026")).toHaveCount(0);
    await expect(monthItem(page, 2026, 8)).toContainText("Tanpa temuan");
    expect(captured("createPeriod")).toEqual([{ month: 8, year: 2026 }]);
    await expect(
      page.getByText("3 dari 12 bulan dibuat · 137 temuan"),
    ).toBeVisible();
    expectIsolation(audit);
  });

  test("b2 tambah gagal: toast manusiawi, tanpa pesan mentah, bulan tetap kosong", async ({
    page,
  }) => {
    await open(page);
    failNext("createPeriod");
    await addMonth(page, "Agustus 2026").click();

    await expect(
      page.getByText("Periode gagal ditambahkan. Coba lagi."),
    ).toBeVisible();
    await expect(page.getByText(/pg 23505|insert failed/)).toHaveCount(0);
    await expect(deleteMonth(page, "Agustus 2026")).toHaveCount(0);
    await expect(addMonth(page, "Agustus 2026")).toBeEnabled();
    expect(captured("createPeriod")).toHaveLength(1);
  });

  test("c bulan yang sudah ada tidak bisa ditambah lagi", async ({ page }) => {
    await open(page);

    await expect(deleteMonth(page, "Maret 2026")).toBeVisible();
    await expect(addMonth(page, "Maret 2026")).toHaveCount(0);
    await expect(addMonth(page, "Oktober 2026")).toHaveCount(0);
    await expect(page.getByText(/sudah ada\./)).toHaveCount(0);
    expect(captured("createPeriod")).toHaveLength(0);
  });

  test("d hapus: dialog; Batal dan Escape tanpa DELETE + fokus kembali; Hapus = satu DELETE", async ({
    page,
  }) => {
    const audit = await open(page);
    const trigger = deleteMonth(page, "Januari 2025");

    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Hapus periode?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Januari 2025");
    await expect(dialog).toContainText("tidak dapat dibatalkan");
    await expect(dialog).toContainText("sudah punya data temuan");

    // Batal
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(capturedParams("deletePeriod")).toHaveLength(0);

    // Escape
    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(capturedParams("deletePeriod")).toHaveLength(0);

    // Hapus: bulan kembali bisa ditambah.
    await trigger.click();
    await dialog.getByRole("button", { name: "Hapus", exact: true }).click();
    await expect(page.getByText("Periode Januari 2025 dihapus.")).toBeVisible();
    await expect(trigger).toHaveCount(0);
    await expect(addMonth(page, "Januari 2025")).toBeFocused();
    const target = SEED.find((p) => p.month === 1 && p.year === 2025)!;
    expect(capturedParams("deletePeriod")).toEqual([target.id]);
    expect(storedPeriods().some((p) => p.id === target.id)).toBe(false);
    expectIsolation(audit);
  });

  test("e hapus ditolak backend: toast berbahasa Indonesia, bulan tetap ada", async ({
    page,
  }) => {
    // Tanpa data pemakaian, semua bulan bisa dicoba dihapus dan backend yang menolak.
    failAlways("periodUsage");
    await open(page);
    await expect(
      page.getByText(
        "Jumlah temuan per periode gagal dimuat. Penghapusan tetap dicek saat dikonfirmasi.",
      ),
    ).toBeVisible();
    // Tanpa hitungan, ringkasan tahun tidak menyebut total temuan.
    await expect(
      page
        .getByRole("region", { name: "2026", exact: true })
        .getByText("2 dari 12 bulan dibuat", { exact: true }),
    ).toBeVisible();
    const row = deleteMonth(page, "Oktober 2026");
    await row.click();
    await page
      .getByRole("dialog", { name: "Hapus periode?" })
      .getByRole("button", { name: "Hapus", exact: true })
      .click();

    await expect(page.getByText(USED_MESSAGE)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row).toBeVisible();
    expect(capturedParams("deletePeriod")).toEqual([USED_ID]);
    expect(storedPeriods().some((p) => p.id === USED_ID)).toBe(true);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("i jumlah temuan per bulan; bulan terpakai tanpa tombol hapus", async ({
    page,
  }) => {
    const audit = await open(page);

    await expect(monthItem(page, 2026, 10)).toContainText("137 temuan");
    await expect(monthItem(page, 2026, 3)).toContainText("Tanpa temuan");
    await expect(monthItem(page, 2025, 2)).toContainText("12 temuan");
    await expect(monthItem(page, 2023, 12)).toContainText(
      "Dipakai versi parameter",
    );

    await expect(deleteMonth(page, "Oktober 2026")).toHaveCount(0);
    await expect(deleteMonth(page, "Februari 2025")).toHaveCount(0);
    await expect(deleteMonth(page, "Desember 2023")).toHaveCount(0);
    await expect(deleteMonth(page, "Maret 2026")).toBeEnabled();

    await expect(
      page.getByText(
        "Bulan tanpa tombol hapus sudah punya temuan atau dipakai versi parameter.",
      ),
    ).toBeVisible();
    expect(capturedParams("deletePeriod")).toHaveLength(0);
    expectIsolation(audit);
  });

  test("j 1440: rata kiri dan grid bulan mengisi lebar konten", async ({
    page,
  }) => {
    await open(page, { viewport: { width: 1440, height: 900 } });
    await settleFiniteAnimations(page);
    const main = (await page.locator("main").boundingBox())!;
    const h1 = (await page
      .getByRole("heading", { level: 1, name: "Periode QA" })
      .boundingBox())!;
    expect(h1.x - main.x).toBeLessThanOrEqual(40);

    // Tanpa ruang kosong besar di kanan: grid berakhir dekat tepi kanan konten.
    const grid = (await yearList(page, 2026).boundingBox())!;
    expect(main.x + main.width - (grid.x + grid.width)).toBeLessThanOrEqual(48);
    // Enam kolom di layar lebar: Januari dan Juni satu baris, Juli baris berikutnya.
    const jan = (await monthItem(page, 2026, 1).boundingBox())!;
    const jun = (await monthItem(page, 2026, 6).boundingBox())!;
    const jul = (await monthItem(page, 2026, 7).boundingBox())!;
    expect(jun.y).toBe(jan.y);
    expect(jul.y).toBeGreaterThan(jan.y);
  });

  test("f buka tahun: pilihan tahun dalam rentang yang belum tampil, lalu bagiannya muncul", async ({
    page,
  }) => {
    await open(page);
    await openYear(page).click();
    const texts = (await page.getByRole("option").allTextContents()).map((t) =>
      t.trim(),
    );
    const years = texts.map(Number);
    const shown = new Set([2026, 2025, 2023, currentYear]);
    const expected: number[] = [];
    for (
      let y = currentYear + 1;
      y >= Math.min(2023 - 1, currentYear - 1);
      y -= 1
    ) {
      if (!shown.has(y)) expected.push(y);
    }
    expect(years).toEqual(expected);
    expect(texts).toContain("2024");
    expect(texts).not.toContain("2021");
    expect(texts).not.toContain("2026");

    await page.getByRole("option", { name: "2024", exact: true }).click();
    await expect(yearList(page, 2024).getByRole("listitem")).toHaveCount(12);
    await expect(addMonth(page, "Mei 2024")).toBeVisible();
    expect(captured("createPeriod")).toHaveLength(0);
  });

  test("h kosong: pesan kosong + grid tahun berjalan untuk menambah", async ({
    page,
  }) => {
    emptyStore();
    await open(page);
    await expect(page.getByText("Belum ada periode")).toBeVisible();
    await expect(addMonth(page, `Januari ${currentYear}`)).toBeVisible();
    await expect(openYear(page)).toBeVisible();
  });

  test("h2 gagal memuat daftar: pesan + Coba lagi memuat ulang", async ({
    page,
  }) => {
    failAlways("listPeriods");
    const audit = startAudit();
    await openPeriods(page, audit);
    await expect(
      page.getByRole("heading", { level: 1, name: "Periode QA" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Periode gagal dimuat")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Tambah / })).toHaveCount(0);
    clearFailures();
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect(deleteMonth(page, "Maret 2026")).toBeVisible();
  });

  for (const vp of [
    { name: "390", width: 390, height: 844 },
    { name: "1440", width: 1440, height: 900 },
  ]) {
    test(`g ${vp.name}: tanpa overflow horizontal, kontrol >= 44px`, async ({
      page,
    }) => {
      await open(page, { viewport: { width: vp.width, height: vp.height } });

      const overflow = await page.evaluate(() => ({
        doc:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        body: document.body.scrollWidth - document.body.clientWidth,
      }));
      expect(overflow.doc).toBeLessThanOrEqual(0);
      expect(overflow.body).toBeLessThanOrEqual(0);

      const targets = [
        openYear(page),
        addMonth(page, "Agustus 2026"),
        deleteMonth(page, "Maret 2026"),
        deleteMonth(page, "Januari 2025"),
      ];
      await expect(targets[1]).toBeVisible();
      await settleFiniteAnimations(page);
      for (const t of targets) {
        const box = await t.boundingBox();
        expect(box, "kontrol punya bounding box").not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(43.5);
        expect(box!.width).toBeGreaterThanOrEqual(43.5);
      }
    });
  }
});
