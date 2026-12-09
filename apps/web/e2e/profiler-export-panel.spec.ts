import { readFile } from "node:fs/promises";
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
 * Tab Ekspor sesuai artboard "Ekspor" (artifact Design "Redesign KTP Profiler"):
 *   - "Siapa yang diekspor": Folder ini, Seluruh {tim}, Peserta terpilih (dari
 *     Pilih banyak di tab Peserta);
 *   - "Kolom yang ikut" untuk Excel/CSV: Identitas & pekerjaan selalu ikut; Data
 *     pribadi & latar belakang, Kontak darurat, dan Data sensitif bisa dilepas.
 *     Keputusan Fajar 2026-12-09: Data sensitif tercentang secara default;
 *   - daftar format dengan tombol "Unduh .xlsx/.csv/.pptx/.pdf" dan nama file
 *     `KTP_{tahun}_{Tim}_{Folder}`.
 */

const SORE_ID = "33333333-3333-3333-3333-333333333334";

const person = (
  n: number,
  nama: string,
  batch_name: string,
  extra: Record<string, unknown> = {},
) => ({
  id: `55555555-5555-5555-5555-55555555558${n}`,
  batch_name,
  nomor_urut: n,
  nama,
  tim: "Telepon",
  jabatan: "agent",
  ...extra,
});

const PAGI = [
  person(1, "Rina Kartika", "Batch Pagi", {
    nik_ojk: "1572001",
    no_ktp: "3174000000000881",
    alamat_tinggal: "Jl. Contoh 1",
    nama_kontak_darurat: "Siti Kartika",
    agama: "Islam",
  }),
  person(2, "Dimas Prasetyo", "Batch Pagi", { nik_ojk: "1572002" }),
];
const SORE = [person(3, "Maya Putri", "Batch Sore", { nik_ojk: "1572003" })];

const MOCKS: readonly ApiMock[] = [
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
          id: SORE_ID,
          name: "Batch Sore",
          year_id: YEAR_ID,
          parent_id: TEAM_ID,
        },
        {
          id: SOLO_TEAM_ID,
          name: "Tim Email",
          year_id: YEAR_ID,
          parent_id: null,
        },
      ],
    },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/counts",
    body: {
      success: true,
      data: { "Batch Pagi": 2, "Batch Sore": 1, "Tim Email": 0 },
    },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: { success: true, data: PAGI },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Sore$/,
    body: { success: true, data: SORE },
  },
  ...PROFILER_MOCKS,
];

async function downloadCsv(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh .csv" }).click();
  const download = await pending;
  const text = await readFile((await download.path())!, "utf8");
  const [header, ...rows] = text.trim().split(/\r?\n/);
  return { name: download.suggestedFilename(), header, rows, text };
}

test.describe("Profiler: tab Ekspor (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("folder ini: kolom bawaan termasuk data sensitif, lalu bisa dilepas", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=ekspor",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    const siapa = page.getByRole("group", { name: "Siapa yang diekspor" });
    await expect(
      siapa.getByRole("radio", { name: /^Folder ini · 2 peserta/ }),
    ).toBeChecked({ timeout: 20000 });
    await expect(
      siapa.getByRole("radio", {
        name: /^Seluruh Tim Call · 3 peserta, 2 folder/,
      }),
    ).not.toBeChecked();
    await expect(
      siapa.getByRole("radio", { name: /Peserta terpilih/ }),
    ).toBeDisabled();
    await expect(siapa).toContainText("pilih dulu di tab Peserta");

    const kolom = page.getByRole("group", { name: "Kolom yang ikut" });
    const identitas = kolom.getByRole("checkbox", {
      name: /Identitas & pekerjaan/,
    });
    await expect(identitas).toBeChecked();
    await expect(identitas).toBeDisabled();
    for (const name of [
      /Data pribadi & latar belakang/,
      /Kontak darurat/,
      /Data sensitif/,
    ])
      await expect(kolom.getByRole("checkbox", { name })).toBeChecked();

    await expect(
      page.getByText("KTP_2026_Tim-Call_Batch-Pagi.xlsx"),
    ).toBeVisible();

    const full = await downloadCsv(page);
    expect(full.name).toBe("KTP_2026_Tim-Call_Batch-Pagi.csv");
    expect(full.rows).toHaveLength(2);
    expect(full.header).toContain("No. KTP");
    expect(full.text).toContain("3174000000000881");
    expect(full.header).toContain("Nama Kontak Darurat");
    expect(full.header).toContain("Agama");

    await kolom.getByRole("checkbox", { name: /Data sensitif/ }).uncheck();
    await kolom.getByRole("checkbox", { name: /Kontak darurat/ }).uncheck();
    const lean = await downloadCsv(page);
    expect(lean.header).not.toContain("No. KTP");
    expect(lean.header).not.toContain("Alamat Tinggal");
    expect(lean.text).not.toContain("3174000000000881");
    expect(lean.header).not.toContain("Nama Kontak Darurat");
    expect(lean.header).toContain("Agama");
    expect(lean.header).toContain("NIK OJK");

    const xlsx = page.waitForEvent("download");
    await page.getByRole("button", { name: "Unduh .xlsx" }).click();
    expect((await xlsx).suggestedFilename()).toBe(
      "KTP_2026_Tim-Call_Batch-Pagi.xlsx",
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("seluruh tim memuat semua folder tim dengan kolom Folder", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=ekspor",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    await page
      .getByRole("radio", { name: /^Seluruh Tim Call/ })
      .check({ timeout: 20000 });
    await expect(page.getByText("KTP_2026_Tim-Call.xlsx")).toBeVisible();
    const csv = await downloadCsv(page);
    expect(csv.name).toBe("KTP_2026_Tim-Call.csv");
    expect(csv.header.split(",")).toContain("Folder");
    expect(csv.rows).toHaveLength(3);
    expect(csv.text).toContain("Maya Putri");
    expect(csv.text).toContain("Batch Sore");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("peserta terpilih dari tab Peserta", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await workspace
      .getByRole("button", { name: "Pilih banyak" })
      .click({ timeout: 20000 });
    await workspace.getByRole("button", { name: "Pilih Rina Kartika" }).click();
    await page.getByRole("link", { name: "Ekspor", exact: true }).click();

    const terpilih = page.getByRole("radio", {
      name: /^Peserta terpilih · 1 peserta/,
    });
    await expect(terpilih).toBeEnabled({ timeout: 20000 });
    await terpilih.check();
    const csv = await downloadCsv(page);
    expect(csv.name).toBe("KTP_2026_Tim-Call_Batch-Pagi_terpilih.csv");
    expect(csv.rows).toHaveLength(1);
    expect(csv.text).toContain("Rina Kartika");
    expect(csv.text).not.toContain("Dimas Prasetyo");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
