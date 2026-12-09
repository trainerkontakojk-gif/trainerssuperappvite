import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  BATCH_ID,
  PROFILER_MOCKS,
  SOLO_TEAM_ID,
  TEAM_ID,
  YEAR_ID,
} from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Tambah peserta satu halaman (artboard "Tambah" di artifact Design "Redesign
 * KTP Profiler"): `?view=tambah` memuat pilihan "Cara menambah" (Isi manual,
 * Impor dari Excel, Pilih dari folder lain). `&cara=salin` menyalin peserta dari
 * folder lain, termasuk tahun lalu, langsung di halaman (bukan dialog):
 *   - pencarian + saring tahun (default tahun folder tujuan) dengan hitungan;
 *   - peserta yang sudah ada di folder tujuan (NIK OJK sama, atau nama sama bila
 *     NIK kosong) tampil tetapi tidak bisa dipilih;
 *   - "Salin N peserta ke {folder}" memanggil `POST /peserta/copy`, lalu kembali
 *     ke folder dengan jumlah yang bertambah.
 */

const YEAR_2025 = "11111111-1111-1111-1111-111111112025";
const OLD_TEAM = "22222222-2222-2222-2222-222222222025";
const OLD_BATCH = "33333333-3333-3333-3333-333333332025";

const person = (
  id: string,
  nama: string,
  batch_name: string,
  extra: Record<string, unknown> = {},
) => ({
  id: `66666666-6666-6666-6666-66666666660${id}`,
  batch_name,
  nomor_urut: Number(id),
  nama,
  tim: "Chat",
  jabatan: "agent",
  ...extra,
});

const POOL = [
  person("1", "Putri Santoso", "Tim Email", { nik_ojk: "1572333" }),
  person("2", "Rina Kartika", "Tim Email"),
  person("3", "Budi Santoso", "Tim Email", { jabatan: "sme" }),
  person("4", "Putri Handayani", "Batch 2025", { nik_ojk: "1572962" }),
];

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/profiler/years",
    body: {
      success: true,
      data: [
        { id: YEAR_ID, year: 2026, label: "2026", created_at: "2026-01-01" },
        { id: YEAR_2025, year: 2025, label: "2025", created_at: "2025-01-01" },
      ],
    },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/folders",
    body: {
      success: true,
      data: [
        { id: TEAM_ID, name: "Tim Call", year_id: YEAR_ID, parent_id: null },
        {
          id: BATCH_ID,
          name: "Batch Pagi",
          year_id: YEAR_ID,
          parent_id: TEAM_ID,
        },
        {
          id: SOLO_TEAM_ID,
          name: "Tim Email",
          year_id: YEAR_ID,
          parent_id: null,
        },
        { id: OLD_TEAM, name: "Tim Lama", year_id: YEAR_2025, parent_id: null },
        {
          id: OLD_BATCH,
          name: "Batch 2025",
          year_id: YEAR_2025,
          parent_id: OLD_TEAM,
        },
      ],
    },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/counts",
    body: {
      success: true,
      data: { "Batch Pagi": 2, "Tim Email": 3, "Batch 2025": 1 },
    },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/global-pool\?exclude_batch=Batch(%20|\+)Pagi$/,
    body: { success: true, data: POOL },
  },
  {
    method: "POST",
    path: "/api/v1/profiler/peserta/copy",
    status: 201,
    body: {
      success: true,
      data: [
        person("7", "Putri Santoso", "Batch Pagi"),
        person("8", "Putri Handayani", "Batch Pagi"),
      ],
    },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/teams",
    body: { success: true, data: [] },
  },
  ...PROFILER_MOCKS,
];

function collectCopies(page: Page) {
  const copies: unknown[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/profiler/peserta/copy"
    )
      copies.push(request.postDataJSON());
  });
  return copies;
}

const picker = (page: Page) =>
  page.getByRole("region", { name: "Pilih dari folder lain" });

test.describe("Profiler: tambah peserta satu halaman (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("menu Pilih dari folder lain membuka halaman tambah, bukan dialog", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: MOCKS,
    });

    await page
      .getByRole("button", { name: "Tambah peserta" })
      .click({ timeout: 20000 });
    await page
      .getByRole("menu")
      .getByRole("menuitem", { name: "Pilih dari folder lain" })
      .click();

    await expect(page).toHaveURL(/view=tambah/);
    await expect(page).toHaveURL(/cara=salin/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Tambah peserta ke Batch Pagi",
      }),
    ).toBeVisible();
    const lokasi = page.getByRole("navigation", { name: "Lokasi" });
    await expect(
      lokasi.getByRole("link", { name: "Batch Pagi" }),
    ).toBeVisible();
    await expect(lokasi.getByText("Tambah peserta")).toHaveAttribute(
      "aria-current",
      "page",
    );
    const cara = page.getByRole("radiogroup", { name: "Cara menambah" });
    await expect(
      cara.getByRole("radio", { name: /Pilih dari folder lain/ }),
    ).toBeChecked();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("cari, saring tahun, tandai yang sudah ada, lalu salin", async ({
    page,
  }) => {
    const copies = collectCopies(page);
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=tambah&cara=salin",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    const region = picker(page);
    const status = region.getByRole("status");
    await expect(status).toHaveText("3 peserta di 2026", { timeout: 20000 });

    // Rina Kartika sudah ada di Batch Pagi (nama sama, tanpa NIK).
    const rina = region.getByRole("checkbox", { name: /Rina Kartika/ });
    await expect(rina).toBeDisabled();
    await expect(region.getByText("Sudah ada di Batch Pagi")).toBeVisible();

    await region.getByRole("searchbox", { name: "Cari peserta" }).fill("putri");
    await expect(status).toHaveText("1 peserta cocok dengan “putri” di 2026");
    await region.getByRole("checkbox", { name: /Putri Santoso/ }).check();

    const tahun = region.getByRole("group", { name: "Tahun" });
    await tahun.getByRole("button", { name: "2025" }).click();
    await expect(tahun.getByRole("button", { name: "2025" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(status).toHaveText("1 peserta cocok dengan “putri” di 2025");
    await expect(region.getByText("Tim Lama › Batch 2025")).toBeVisible();
    await region.getByRole("checkbox", { name: /Putri Handayani/ }).check();

    await tahun.getByRole("button", { name: "Semua tahun" }).click();
    await expect(status).toHaveText(
      "2 peserta cocok dengan “putri” di semua tahun",
    );

    await expect(region.getByText("2 dipilih", { exact: false })).toBeVisible();
    await region
      .getByRole("button", { name: "Salin 2 peserta ke Batch Pagi" })
      .click();

    await expect.poll(() => copies.length).toBe(1);
    expect(copies[0]).toEqual({
      peserta_ids: [POOL[0].id, POOL[3].id],
      target_batch_name: "Batch Pagi",
    });
    await expect(
      page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Batch Pagi" })
        .getByText("4 peserta", { exact: true }),
    ).toBeVisible();
    await expect(page).not.toHaveURL(/view=/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("Cara menambah berpindah ke Isi manual dan Impor dari Excel", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=tambah&cara=salin",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });
    const cara = page.getByRole("radiogroup", { name: "Cara menambah" });

    await cara
      .getByRole("radio", { name: /Isi manual/ })
      .click({ timeout: 20000 });
    await expect(page).not.toHaveURL(/cara=/);
    await expect(page.getByLabel("Nama lengkap *")).toBeVisible();
    await expect(picker(page)).toHaveCount(0);

    await cara.getByRole("radio", { name: /Impor dari Excel/ }).click();
    await expect(page).toHaveURL(/view=impor/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
