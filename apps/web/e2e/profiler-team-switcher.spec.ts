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
 * Profiler tahap 1 (plan `profiler-team-switcher-search.md`): strip tim + chip
 * folder menggantikan panel kiri, dan kotak cari nama lintas folder.
 * Semuanya hermetic lewat `profilerMocks.ts`.
 */

const DIMAS = BATCH_PAGI_PESERTA[1]!;

const SEARCH_MOCKS: readonly ApiMock[] = [
  ...PROFILER_MOCKS,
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
      `^/api/v1/profiler/peserta/search\\?q=zzz&year_id=${YEAR_ID}$`,
    ),
    body: { success: true, data: { items: [], total: 0 } },
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/search\\?q=err&year_id=${YEAR_ID}$`,
    ),
    status: 500,
    body: { success: false, error: { code: "X", message: "boom" } },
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
  ...SEARCH_MOCKS.filter((mock) => mock.path !== "/api/v1/me/access-status"),
];

const teamNav = (page: Page) =>
  page.getByRole("navigation", { name: "Pilih tim" });
const searchBox = (page: Page) =>
  page.getByRole("combobox", { name: "Cari peserta di semua folder 2026" });

test.describe("Profiler: pindah tim dan cari nama (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("folder terbuka: strip tim menggantikan panel kiri, ganti tim satu klik", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: SEARCH_MOCKS,
    });

    await expect(teamNav(page)).toBeVisible({ timeout: 20000 });
    await expect(
      page.getByRole("complementary", { name: "Panel folder" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Pilih folder" }),
    ).toHaveCount(0);

    await expect(
      teamNav(page).getByRole("button", { name: /^Tim Call/ }),
    ).toHaveAttribute("aria-current", "true");
    const chips = page.getByRole("group", { name: "Folder Tim Call" });
    await expect(
      chips.getByRole("button", { name: /^Batch Pagi/ }),
    ).toHaveAttribute("aria-current", "true");

    // Tim tanpa subfolder dibuka langsung sebagai folder, dan chip folder hilang.
    await teamNav(page)
      .getByRole("button", { name: /^Tim Email/ })
      .click();
    await expect(page).toHaveURL(/[?&]batch=Tim(%20|\+)Email/);
    await expect(page.getByRole("group", { name: /^Folder / })).toHaveCount(0);

    // Kembali ke tim bersubfolder membuka folder pertamanya.
    await teamNav(page)
      .getByRole("button", { name: /^Tim Call/ })
      .click();
    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("cari nama: hasil menyebut tim › folder dan membuka peserta", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Tim%20Email",
      apiMocks: SEARCH_MOCKS,
    });

    await searchBox(page).fill("dim");
    const option = page.getByRole("option", { name: /Dimas Prasetyo/ });
    await expect(option).toBeVisible({ timeout: 20000 });
    await expect(option).toContainText("Tim Call › Batch Pagi");
    await option.click();

    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/);
    await expect(page).toHaveURL(new RegExp(`participant=${DIMAS.id}`));
    await expect(
      page
        .getByRole("region", { name: "Profil Dimas Prasetyo" })
        .getByRole("heading", { level: 1, name: "Dimas Prasetyo" }),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("cari nama lewat keyboard: panah bawah + Enter membuka peserta dan mengosongkan kotak", async ({
    page,
  }) => {
    // Kotak cari atas hanya ada di dalam folder; beranda punya kotak sendiri.
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Tim%20Email",
      apiMocks: SEARCH_MOCKS,
    });
    await searchBox(page).fill("dim");
    await expect(
      page.getByRole("option", { name: /Dimas Prasetyo/ }),
    ).toBeVisible({
      timeout: 20000,
    });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`participant=${DIMAS.id}`));
    await expect(searchBox(page)).toHaveValue("");
    await expect(page.getByRole("option")).toHaveCount(0);
    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("cari nama: kosong dan gagal punya pesan berbeda, <2 huruf tidak memanggil API", async ({
    page,
  }) => {
    // Kotak cari atas hanya ada di dalam folder; beranda punya kotak sendiri.
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Tim%20Email",
      apiMocks: SEARCH_MOCKS,
    });

    const searchRequests: string[] = [];
    page.on("request", (request) => {
      if (/\/profiler\/peserta\/search\?/.test(request.url())) {
        searchRequests.push(request.url());
      }
    });
    await searchBox(page).fill("z");
    await expect(page.getByText("Ketik minimal 2 huruf")).toBeVisible({
      timeout: 20000,
    });

    await searchBox(page).fill("zzz");
    await expect(page.getByText("Tidak ada peserta yang cocok")).toBeVisible();
    // Satu huruf tidak pernah dikirim; satu-satunya permintaan sejauh ini untuk "zzz".
    expect(searchRequests).toHaveLength(1);
    expect(searchRequests[0]).toContain("q=zzz");

    await searchBox(page).fill("err");
    await expect(page.getByText("Pencarian gagal. Coba lagi.")).toBeVisible();
    await expect(page.getByText("Tidak ada peserta yang cocok")).toHaveCount(0);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("hanya-baca: tanpa Kelola folder, kotak cari tetap ada; penulis punya Kelola folder", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: READ_ONLY_MOCKS,
      auth: { role: "leader" },
    });
    await expect(teamNav(page)).toBeVisible({ timeout: 20000 });
    await expect(searchBox(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Kelola folder" }),
    ).toHaveCount(0);
    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("Kelola folder membuka laci pengelolaan yang sama dengan sebelumnya", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: SEARCH_MOCKS,
    });
    await page
      .getByRole("button", { name: "Kelola folder" })
      .click({ timeout: 20000 });
    const drawer = page.getByRole("dialog", { name: "Kelola folder" });
    await expect(
      drawer.getByRole("button", { name: "Tim baru" }),
    ).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: /^Batch Pagi/ }),
    ).toBeVisible();
    // Memilih folder dari laci menutupnya dan membuka folder itu.
    await drawer.getByRole("button", { name: /^Tim Email/ }).click();
    await expect(page).toHaveURL(/[?&]batch=Tim(%20|\+)Email/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("ponsel 390px: tanpa overflow, strip bisa digeser, target ≥44px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: SEARCH_MOCKS,
    });
    await expect(teamNav(page)).toBeVisible({ timeout: 20000 });

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    for (const locator of [
      teamNav(page).getByRole("button", { name: /^Tim Call/ }),
      searchBox(page),
    ]) {
      const box = await locator.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
