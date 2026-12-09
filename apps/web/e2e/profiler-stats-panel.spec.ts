import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Tab Statistik sesuai artboard "Statistik" (artifact Design "Redesign KTP
 * Profiler"), plus keputusan Fajar 2026-12-09 menambah "Kelengkapan data":
 *   - "Dihitung dari N peserta di folder ini.";
 *   - kartu Jabatan, Jenis kelamin, Pendidikan, Masa kerja di 157
 *     (< 1 tahun, 1–3 tahun, > 3 tahun, Belum diisi);
 *   - Kelengkapan data: berapa peserta belum punya foto, NIK OJK, tanggal
 *     bergabung (masing-masing membuka daftarnya) dan "Akun tertaut: x dari N".
 */

const yearsAgo = (years: number) => {
  const date = new Date();
  date.setMonth(date.getMonth() - Math.round(years * 12));
  return date.toISOString().slice(0, 10);
};

const person = (n: number, extra: Record<string, unknown>) => ({
  id: `55555555-5555-5555-5555-55555555556${n}`,
  batch_name: "Batch Pagi",
  nomor_urut: n,
  tim: "Telepon",
  jabatan: "agent",
  ...extra,
});

const PESERTA = [
  person(1, {
    nama: "Lestari Saputra",
    jenis_kelamin: "Perempuan",
    pendidikan: "S1",
    bergabung_date: yearsAgo(0.5),
    foto_url: "http://127.0.0.1:9/foto.png",
    nik_ojk: "1572001",
    akun_id: "10000000-0000-4000-8000-000000000001",
  }),
  person(2, {
    nama: "Reza Pratiwi",
    jenis_kelamin: "Perempuan",
    pendidikan: "D3",
    bergabung_date: yearsAgo(2),
    nik_ojk: "1572002",
  }),
  person(3, {
    nama: "Ilham Permana",
    jabatan: "sme",
    jenis_kelamin: "Laki-laki",
    pendidikan: "S1",
    bergabung_date: yearsAgo(5),
  }),
  person(4, {
    nama: "Zaki Wibowo",
    jenis_kelamin: "Laki-laki",
    pendidikan: "S1",
  }),
];

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: { success: true, data: PESERTA },
  },
  {
    method: "GET",
    path: "/api/v1/profiler/counts",
    body: { success: true, data: { "Batch Pagi": 4, "Tim Email": 0 } },
  },
  ...PROFILER_MOCKS,
];

test.describe("Profiler: tab Statistik (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("kartu distribusi, masa kerja, dan kelengkapan data", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=statistik",
      waitForUrl: /\/profiler/,
      apiMocks: MOCKS,
    });

    await expect(
      page.getByText("Dihitung dari 4 peserta di folder ini.", {
        exact: false,
      }),
    ).toBeVisible({ timeout: 20000 });

    for (const title of [
      "Jabatan",
      "Jenis kelamin",
      "Pendidikan",
      "Masa kerja di 157",
      "Kelengkapan data",
    ]) {
      await expect(
        page.getByRole("region", { name: title, exact: true }),
      ).toBeVisible();
    }

    const masa = page.getByRole("region", { name: "Masa kerja di 157" });
    for (const label of [
      "< 1 tahun: 1 peserta (25%)",
      "1–3 tahun: 1 peserta (25%)",
      "> 3 tahun: 1 peserta (25%)",
      "Belum diisi: 1 peserta (25%)",
    ]) {
      await expect(
        masa.getByRole("button", {
          name: new RegExp(`^${label.replace(/[()]/g, "\\$&")}`),
        }),
      ).toBeVisible();
    }

    const lengkap = page.getByRole("region", { name: "Kelengkapan data" });
    await expect(
      lengkap.getByRole("button", { name: "3 peserta belum punya foto" }),
    ).toBeVisible();
    await expect(
      lengkap.getByRole("button", {
        name: "1 peserta belum ada tanggal bergabung",
      }),
    ).toBeVisible();
    await expect(lengkap.getByText("Akun tertaut: 1 dari 4")).toBeVisible();

    await lengkap
      .getByRole("button", { name: "2 peserta belum ada NIK OJK" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Belum ada NIK OJK" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(2);
    await expect(dialog).toContainText("Ilham Permana");
    await expect(dialog).toContainText("Zaki Wibowo");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
