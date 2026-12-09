import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { BATCH_PAGI_PESERTA, PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Langkah Periksa impor sesuai artboard "Impor" (artifact Design "Redesign KTP
 * Profiler"):
 *   - lokasi "… › Batch Pagi › Tambah peserta › Impor dari Excel", judul
 *     "Impor peserta ke {folder}", "File: … · N baris terbaca";
 *   - ringkasan tiga angka: siap diimpor, perlu diperbaiki di Excel, sudah ada di
 *     folder (dilewati);
 *   - duplikat dikenali dari NIK OJK (di folder dan di file), lalu nama;
 *   - tanggal yang formatnya benar tetapi tidak ada di kalender ditolak;
 *   - saringan "Semua · N" / "Bermasalah · N";
 *   - tombol "Impor N peserta" hanya mengirim baris yang siap.
 */

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: {
      success: true,
      data: [{ ...BATCH_PAGI_PESERTA[0], nik_ojk: "1572037" }],
    },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/teams",
    body: { success: true, data: [] },
  },
  {
    method: "POST",
    path: "/api/v1/profiler/peserta/bulk",
    body: {
      success: true,
      data: [{ nama: "Andi Saputra" }, { nama: "Maya Putri" }],
    },
  },
  ...PROFILER_MOCKS,
];

const csv = (rows: string[][]) =>
  Buffer.from(rows.map((row) => row.join(",")).join("\n"), "utf8");

const FILE = csv([
  ["Nama Lengkap", "Tim", "Jabatan", "NIK OJK", "Tanggal Lahir"],
  ["Andi Saputra", "Telepon", "CCA", "1573001", "1999-01-02"], // 2: siap
  ["Maya Putri", "Telepon", "CCA", "1573002", ""], // 3: siap
  ["Reza Pratiwi", "Telepon", "CCA", "1572037", ""], // 4: NIK sudah di folder
  ["Wahyu Kusuma", "Telepon", "", "1573120", ""], // 5: jabatan kosong
  ["Mega Utami", "Telepon", "CCA", "1573157", "1998-02-31"], // 6: tanggal tidak ada
  ["Maya P.", "Telepon", "CCA", "1573002", ""], // 7: NIK sama dengan baris 3
]);

async function upload(page: Page) {
  await page
    .getByLabel("Pilih file")
    .setInputFiles({
      name: "peserta-batch-des.csv",
      mimeType: "text/csv",
      buffer: FILE,
    });
}

function collectBulk(page: Page) {
  const bodies: Array<{ items: Array<{ nama: string }> }> = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/profiler/peserta/bulk"
    )
      bodies.push(request.postDataJSON());
  });
  return bodies;
}

test.describe("Profiler: langkah Periksa impor (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("lokasi, judul, ringkasan, dan alasan per baris", async ({ page }) => {
    const bulk = collectBulk(page);
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=impor",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Impor peserta ke Batch Pagi",
      }),
    ).toBeVisible({ timeout: 20000 });
    const lokasi = page.getByRole("navigation", { name: "Lokasi" });
    await expect(
      lokasi.getByRole("link", { name: "Tambah peserta" }),
    ).toHaveAttribute("href", /view=tambah/);
    await expect(lokasi.getByText("Impor dari Excel")).toHaveAttribute(
      "aria-current",
      "page",
    );

    await upload(page);
    await expect(
      page.getByText("File: peserta-batch-des.csv · 6 baris terbaca"),
    ).toBeVisible();

    const summary = page.getByRole("list", { name: "Ringkasan pemeriksaan" });
    await expect(summary.getByRole("listitem")).toHaveText([
      /Siap diimpor\s*2 baris/,
      /Perlu diperbaiki di Excel\s*2 baris/,
      /Sudah ada di folder \(dilewati\)\s*2 baris/,
    ]);

    const table = page.getByRole("table", { name: "Hasil pemeriksaan" });
    const row = (name: RegExp) => table.getByRole("row", { name });
    await expect(row(/Reza Pratiwi/)).toContainText(
      "Sudah ada di folder ini (NIK sama), dilewati",
    );
    await expect(row(/Wahyu Kusuma/)).toContainText("Jabatan wajib diisi");
    await expect(row(/Mega Utami/)).toContainText(
      "Tanggal lahir “1998-02-31” tidak valid",
    );
    await expect(row(/Maya P\./)).toContainText(
      "NIK OJK sama dengan baris 3, dilewati",
    );
    expect(bulk).toHaveLength(0);

    await page.getByRole("button", { name: "Impor 2 peserta" }).click();
    await expect.poll(() => bulk.length).toBe(1);
    expect(bulk[0].items.map((item) => item.nama)).toEqual([
      "Andi Saputra",
      "Maya Putri",
    ]);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("saringan Bermasalah hanya menampilkan baris yang tidak ikut diimpor", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=impor",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });
    await page
      .getByLabel("Pilih file")
      .waitFor({ state: "attached", timeout: 20000 });
    await upload(page);

    const filter = page.getByRole("group", { name: "Saring baris" });
    const semua = filter.getByRole("button", { name: "Semua · 6" });
    const bermasalah = filter.getByRole("button", { name: "Bermasalah · 4" });
    await expect(semua).toHaveAttribute("aria-pressed", "true");
    const table = page.getByRole("table", { name: "Hasil pemeriksaan" });
    await expect(table.getByRole("row")).toHaveCount(7);

    await bermasalah.click();
    await expect(bermasalah).toHaveAttribute("aria-pressed", "true");
    await expect(table.getByRole("row")).toHaveCount(5);
    await expect(table.getByRole("row", { name: /Andi Saputra/ })).toHaveCount(
      0,
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
