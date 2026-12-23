import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  BATCH_PAGI_PESERTA,
  PROFILER_MOCKS,
  YEAR_ID,
} from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Beranda KTP Varian B (plan `profiler-year-landing-variant-b.md`).
 *
 * Kontrak: deret tahun di kepala halaman, satu kotak cari untuk nama, tim,
 * atau layanan, daftar satu baris per tim, dan ulang tahun dengan tanggal dan
 * umur. Semuanya hermetic lewat `profilerMocks.ts`.
 */

const DIMAS = BATCH_PAGI_PESERTA[1]!;
const YEAR_2025_ID = "66666666-6666-6666-6666-666666666666";
const BIRTHDAYS_PATH = "/api/v1/profiler/peserta/upcoming-birthdays";

const MOCKS: readonly ApiMock[] = [
  ...PROFILER_MOCKS.filter(
    (mock) =>
      mock.path !== "/api/v1/profiler/years" && mock.path !== BIRTHDAYS_PATH,
  ),
  {
    method: "GET",
    path: "/api/v1/profiler/years",
    body: {
      success: true,
      data: [
        {
          id: YEAR_2025_ID,
          year: 2025,
          label: "2025",
          created_at: "2025-01-01T00:00:00.000Z",
        },
        {
          id: YEAR_ID,
          year: 2026,
          label: "2026",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    },
  },
  {
    method: "GET",
    path: BIRTHDAYS_PATH,
    body: {
      success: true,
      data: [
        {
          id: BATCH_PAGI_PESERTA[0]!.id,
          nama: "Rina Kartika",
          tgl_lahir: "1994-03-12",
          batch_name: "Batch Pagi",
          daysUntil: 0,
          age: 32,
        },
        {
          id: "b-2",
          nama: "Andre Wijaya",
          tgl_lahir: "1996-03-13",
          batch_name: "Tim Email",
          daysUntil: 1,
          age: 30,
        },
        {
          id: "b-3",
          nama: "Nadia Putri",
          tgl_lahir: "1994-03-16",
          batch_name: "Batch Pagi",
          daysUntil: 4,
          age: 32,
        },
      ],
    },
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/search\\?q=dim&year_id=${YEAR_ID}$`,
    ),
    body: {
      success: true,
      data: {
        items: [
          {
            id: DIMAS.id,
            nama: DIMAS.nama,
            jabatan: DIMAS.jabatan,
            batch_name: DIMAS.batch_name,
          },
        ],
        total: 1,
      },
    },
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/search\\?q=email&year_id=${YEAR_ID}$`,
    ),
    body: { success: true, data: { items: [], total: 0 } },
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/search\\?q=zzz&year_id=${YEAR_ID}$`,
    ),
    body: { success: true, data: { items: [], total: 0 } },
  },
];

const READ_ONLY_MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: {
      success: true,
      data: { ktp: { status: "approved", module: "ktp", created_at: null } },
    },
  },
  // Dua folder berizin, supaya leader tidak langsung dibawa ke satu folder.
  ...MOCKS.filter((mock) => mock.path !== "/api/v1/me/access-status").map(
    (mock) =>
      mock.path === "/api/v1/profiler/counts"
        ? {
            ...mock,
            body: { success: true, data: { "Batch Pagi": 2, "Tim Email": 1 } },
          }
        : mock,
  ),
];

const overview = (page: Page) =>
  page.getByRole("region", { name: "Peserta 2026" });
const teamList = (page: Page) =>
  page.getByRole("navigation", { name: "Daftar tim dan folder" });
const searchBox = (page: Page) =>
  page.getByRole("searchbox", { name: "Cari nama, tim, atau layanan" });
const birthdays = (page: Page) =>
  page.getByRole("region", { name: "Ulang tahun terdekat" });

test.describe("Beranda KTP Varian B (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("kepala: deret tahun, ringkasan, satu kotak cari, daftar per tim", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: MOCKS,
    });

    await expect(
      overview(page).getByRole("heading", { level: 1, name: "Peserta 2026" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(overview(page)).toContainText("2 peserta · 2 tim · 2 folder");

    const years = page.getByRole("navigation", { name: "Tahun data" });
    await expect(years.getByRole("button", { name: "2026" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(
      years.getByRole("button", { name: "Tambah tahun" }),
    ).toBeVisible();

    // Satu kotak cari saja di beranda.
    await expect(searchBox(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: /cari/i })).toHaveCount(0);
    await expect(
      page.getByRole("searchbox", { name: "Cari tim atau folder" }),
    ).toHaveCount(0);

    // Satu baris per tim; tim tanpa subfolder disebut demikian.
    const rows = teamList(page).getByRole("listitem");
    await expect(rows).toHaveCount(2);
    const call = rows.filter({ hasText: "Tim Call" });
    await expect(
      call.getByRole("button", { name: "Batch Pagi 2" }),
    ).toBeVisible();
    await expect(call).toContainText("2 peserta");
    const email = rows.filter({ hasText: "Tim Email" });
    await expect(email).toContainText("Tanpa subfolder");

    await call.getByRole("button", { name: "Batch Pagi 2" }).click();
    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("tahun lain dipilih dari deret tahun", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: MOCKS,
    });

    const years = page.getByRole("navigation", { name: "Tahun data" });
    await years.getByRole("button", { name: "2025" }).click({ timeout: 20000 });
    await expect(years.getByRole("button", { name: "2025" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "Peserta 2025" }),
    ).toBeVisible();
    await expect(page.getByText("Belum ada tim di tahun ini.")).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("ulang tahun: hari, tanggal, umur, dan Tim › Folder", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: MOCKS,
    });

    const cells = birthdays(page).getByRole("listitem");
    await expect(cells).toHaveCount(3, { timeout: 20000 });
    const rina = cells.filter({ hasText: "Rina Kartika" });
    await expect(rina).toContainText("Hari ini · 12 Maret");
    await expect(rina).toContainText("Genap 32 tahun");
    await expect(rina).toContainText("Tim Call › Batch Pagi");
    await expect(cells.filter({ hasText: "Andre Wijaya" })).toContainText(
      "Besok · 13 Maret",
    );
    await expect(cells.filter({ hasText: "Nadia Putri" })).toContainText(
      "4 hari lagi · 16 Maret",
    );

    // Membuka peserta yang berulang tahun.
    await rina.getByRole("button").click();
    await expect(page).toHaveURL(
      new RegExp(`participant=${BATCH_PAGI_PESERTA[0]!.id}`),
    );

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("satu kotak cari: tim/layanan menyaring daftar, nama dicari di backend", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: MOCKS,
    });

    await expect(birthdays(page)).toBeVisible({ timeout: 20000 });

    // Layanan = nama tim.
    await searchBox(page).fill("email");
    await expect(teamList(page).getByRole("listitem")).toHaveCount(1);
    await expect(teamList(page)).toContainText("Tim Email");
    await expect(birthdays(page)).toHaveCount(0);

    // Nama peserta: bagian "Peserta cocok" dari backend.
    await searchBox(page).fill("dim");
    const people = page.getByRole("region", { name: /^Peserta cocok/ });
    await expect(people).toHaveAccessibleName("Peserta cocok (1)");
    const dimas = people.getByRole("button", { name: /Dimas Prasetyo/ });
    await expect(dimas).toContainText("Tim Call › Batch Pagi");
    await expect(
      page.getByText("Tidak ada tim atau layanan yang cocok."),
    ).toBeVisible();

    await searchBox(page).fill("zzz");
    await expect(
      page.getByText("Tidak ada nama, tim, atau layanan yang cocok"),
    ).toBeVisible();

    await searchBox(page).fill("dim");
    await page
      .getByRole("region", { name: /^Peserta cocok/ })
      .getByRole("button", { name: /Dimas Prasetyo/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`participant=${DIMAS.id}`));
    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/);

    // Mengosongkan kotak cari mengembalikan ulang tahun.
    await page.goBack();
    await expect(birthdays(page)).toBeVisible({ timeout: 20000 });

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("hanya-baca: tanpa Tim baru, Tambah tahun, dan menu aksi", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      waitForUrl: /\/profiler/,
      apiMocks: READ_ONLY_MOCKS,
      auth: { role: "leader" },
    });

    await expect(
      page.getByRole("heading", { level: 1, name: "Peserta 2026" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Tim baru" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Tambah tahun" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Aksi / })).toHaveCount(0);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("layar 390px: tidak ada scroll horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: MOCKS,
    });
    await expect(searchBox(page)).toBeVisible({ timeout: 20000 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expectHermetic(audit);
  });
});
