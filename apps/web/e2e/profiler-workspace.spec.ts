import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { BATCH_PAGI_PESERTA, PROFILER_MOCKS, TEAM_ID } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import { MIN_TEXT_PX, findTextBelowFloor } from "./helpers/typographyFloor";

/**
 * Workspace Profiler (plan `profiler-workspace-redesign.md`, tahap 1).
 *
 * Kontrak yang dibuktikan, semuanya hermetic lewat `profilerMocks.ts`:
 *   - satu navigasi tim → batch di panel kiri, tanpa navigator/hierarki ganda;
 *   - batch aktif ada di URL (`?batch=`), tahan refresh dan tombol back;
 *   - batch aktif langsung menampilkan peserta + pencarian + baris ulang tahun;
 *   - tampilan lain berupa tautan ke route yang sudah ada dengan `?batch=`;
 *   - aksi tulis hilang untuk peran hanya-baca;
 *   - viewport sempit memakai strip tim yang bisa digeser, tanpa overflow horizontal.
 */

const LEADER_APPROVED_MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/me/access-status",
    body: {
      success: true,
      data: { ktp: { status: "approved", module: "ktp", created_at: null } },
    },
  },
  ...PROFILER_MOCKS.filter((mock) => mock.path !== "/api/v1/me/access-status"),
];

function batchNav(page: Page) {
  return page.getByRole("navigation", { name: "Daftar tim dan folder" });
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Peserta dengan jabatan dan NIK OJK agar badge jabatan dan kode NIK di kartu tampil. */
const PESERTA_LENGKAP: readonly ApiMock[] = [
  ...PROFILER_MOCKS.filter(
    (mock) =>
      !(mock.path instanceof RegExp && String(mock.path).includes("Pagi")),
  ),
  // Form edit peserta memuat daftar tim.
  {
    method: "GET",
    path: "/api/v1/profiler/teams",
    body: { success: true, data: [{ id: TEAM_ID, nama: "Tim Call" }] },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: {
      success: true,
      data: BATCH_PAGI_PESERTA.map((peserta, index) => ({
        ...peserta,
        nik_ojk: `OJK-00${index + 1}`,
      })),
    },
  },
];

/** PESERTA_LENGKAP plus gender, pendidikan, dan dua jabatan agar semua grafik statistik berisi. */
const PESERTA_STATISTIK: readonly ApiMock[] = [
  ...PESERTA_LENGKAP.filter(
    (mock) =>
      !(mock.path instanceof RegExp && String(mock.path).includes("Pagi")),
  ),
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
    body: {
      success: true,
      data: [
        { ...BATCH_PAGI_PESERTA[0], jenis_kelamin: "Perempuan", pendidikan: "S1" },
        {
          ...BATCH_PAGI_PESERTA[1],
          jabatan: "leader",
          jenis_kelamin: "Laki-laki",
          pendidikan: "D3",
        },
      ],
    },
  },
];

test.describe("Workspace Profiler (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("tanpa batch: satu navigasi dan ringkasan batch tahun aktif", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: PROFILER_MOCKS,
    });

    const overview = page.getByRole("region", { name: /Peserta 2026/ });
    await expect(overview).toBeVisible({ timeout: 20000 });

    // Beranda: daftar tim → folder tampil sekali, di area utama; panel kiri
    // dan tabel folder datar tidak ikut tampil.
    await expect(batchNav(page)).toHaveCount(1);
    const nav = overview.getByRole("navigation", {
      name: "Daftar tim dan folder",
    });
    await expect(nav.getByRole("button", { name: /^Batch Pagi 2$/ })).toBeVisible();
    await expect(nav.getByRole("button", { name: /^Tim Email/ })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Panel folder" })).toHaveCount(0);
    await expect(overview.getByText("Tanpa batch")).toHaveCount(0);
    await expect(
      overview.getByRole("region", { name: "Ulang tahun terdekat" }),
    ).toBeVisible();

    // Masuk folder memunculkan strip tim dengan jalan kembali ke ringkasan.
    await nav.getByRole("button", { name: /^Batch Pagi/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Ringkasan tahun" }).click();
    await expect(page).not.toHaveURL(/batch=/);
    await expect(overview).toBeVisible();

    // Navigator tengah dan panel hierarki lama tidak lagi tampil berdampingan.
    await expect(page.getByText("Hierarki data")).toHaveCount(0);
    await expect(page.getByText("Pilih tahun data")).toHaveCount(0);

    await waitForMockedApi(audit, [
      "/profiler/years",
      "/profiler/folders",
      "/profiler/counts",
    ]);
    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test.describe("layar sentuh", () => {
    test.use({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });

    test("HP: kontrol workspace Profiler minimal 44px", { tag: "@hp" }, async ({
      page,
    }, testInfo) => {
      const audit = await openHermeticShell(page, {
        path: "/profiler?batch=Batch%20Pagi",
        apiMocks: PROFILER_MOCKS,
      });
      await expect(
        page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
      ).toBeVisible({ timeout: 20000 });
      const small = await page
        .getByRole("main")
        .locator('button:visible, select:visible, input:visible:not([type="checkbox"])')
        .evaluateAll((nodes) =>
          nodes
            .filter((node) => node.getAttribute("role") !== "checkbox")
            .map((node) => ({
              name: node.getAttribute("aria-label") || node.textContent,
              height: node.getBoundingClientRect().height,
            }))
            .filter(({ height }) => height < 44),
        );
      await page.screenshot({ path: testInfo.outputPath("workspace.png") });
      expect(small).toEqual([]);
      expectHermetic(audit);
    });
  });

  test("memilih batch menampilkan peserta, tersimpan di URL, dan back kembali ke ringkasan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      apiMocks: PROFILER_MOCKS,
    });

    await batchNav(page)
      .getByRole("button", { name: /^Batch Pagi/ })
      .click({ timeout: 20000 });

    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/);
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(
      workspace.getByRole("heading", { level: 1, name: "Batch Pagi" }),
    ).toBeVisible();
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible();
    await expect(workspace.getByText("Dimas Prasetyo").first()).toBeVisible();

    // Baris ulang tahun hanya satu baris dan membuka modal yang sudah ada.
    const birthdayButton = workspace.getByRole("button", {
      name: /Ulang tahun.*Rina Kartika.*hari ini/i,
    });
    await expect(birthdayButton).toBeVisible();
    await birthdayButton.click();
    await expect(page.getByRole("dialog").getByText("HARI INI")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
    ).toBeVisible({ timeout: 20000 });

    await page.goBack();
    await expect(page).not.toHaveURL(/batch=/);
    await expect(
      page.getByRole("region", { name: /Peserta 2026/ }),
    ).toBeVisible({ timeout: 20000 });

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("deep link batch: pencarian peserta dan tautan tampilan lain membawa ?batch=", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: PROFILER_MOCKS,
    });

    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible({
      timeout: 20000,
    });

    await workspace
      .getByRole("searchbox", { name: "Filter peserta di folder ini" })
      .fill("dim");
    await expect(workspace.getByText("Dimas Prasetyo").first()).toBeVisible();
    await expect(
      workspace.getByRole("button", { name: "Buka profil Rina Kartika" }),
    ).toHaveCount(0);

    const views = workspace.getByRole("navigation", {
      name: "Tampilan folder",
    });
    const BATCH_QS = "batch=Batch(%20|\\+)Pagi";
    for (const [name, href] of [
      ["Peserta", `^/profiler\\?${BATCH_QS}$`],
      ["Statistik", `^/profiler\\?${BATCH_QS}&view=statistik$`],
      ["Slide", `^/profiler\\?${BATCH_QS}&view=slide$`],
      ["Ekspor", `^/profiler\\?${BATCH_QS}&view=ekspor$`],
    ] as const) {
      await expect(views.getByRole("link", { name })).toHaveAttribute(
        "href",
        new RegExp(href),
      );
    }
    await expect(views.getByRole("link", { name: "Peserta" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Satu tombol tambah peserta dengan tiga cara.
    await workspace.getByRole("button", { name: "Tambah peserta" }).click();
    const menu = page.getByRole("menu");
    await expect(
      menu.getByRole("menuitem", { name: /Pilih dari folder lain/ }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: /Isi manual/ }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: /Impor dari Excel/ }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("batch tak dikenal kembali ke ringkasan; tim tanpa batch bisa dibuka langsung", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Tidak%20Ada",
      waitForUrl: /\/profiler/,
      apiMocks: PROFILER_MOCKS,
    });

    await expect(
      page.getByRole("region", { name: /Peserta 2026/ }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page).not.toHaveURL(/batch=/);

    await batchNav(page)
      .getByRole("button", { name: /^Tim Email/ })
      .click();
    await expect(page).toHaveURL(/[?&]batch=Tim(%20|\+)Email/);
    await expect(
      page.getByText("Folder ini belum memiliki peserta"),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("peran hanya-baca tidak melihat aksi tulis", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: LEADER_APPROVED_MOCKS,
      auth: { role: "leader" },
    });

    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.getByRole("button", { name: "Tambah peserta" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Aksi / })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tim baru" })).toHaveCount(0);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("leader dengan satu folder berizin langsung masuk folder itu", async ({
    page,
  }) => {
    // Backend hanya mengembalikan folder berizin (beserta induknya) dan
    // hitungan peserta yang boleh dilihat leader.
    const singleFolderMocks: readonly ApiMock[] = [
      ...LEADER_APPROVED_MOCKS.map((mock) =>
        mock.path === "/api/v1/profiler/counts"
          ? { ...mock, body: { success: true, data: { "Batch Pagi": 2 } } }
          : mock,
      ),
    ];
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      waitForUrl: /\/profiler/,
      apiMocks: singleFolderMocks,
      auth: { role: "leader" },
    });

    await expect(page).toHaveURL(/[?&]batch=Batch(%20|\+)Pagi/, {
      timeout: 20000,
    });
    await expect(
      page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Batch Pagi" }).getByText("Rina Kartika").first(),
    ).toBeVisible();

    // Kembali ke ringkasan tetap bisa dan tidak dialihkan lagi.
    await page.getByRole("button", { name: "Ringkasan tahun" }).click();
    await expect(page).not.toHaveURL(/batch=/);
    await expect(
      page.getByRole("region", { name: /Peserta 2026/ }),
    ).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page).not.toHaveURL(/batch=/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("leader dengan lebih dari satu folder berizin tetap memilih folder", async ({
    page,
  }) => {
    const multiFolderMocks: readonly ApiMock[] = [
      ...LEADER_APPROVED_MOCKS.map((mock) =>
        mock.path === "/api/v1/profiler/counts"
          ? {
              ...mock,
              body: { success: true, data: { "Batch Pagi": 2, "Tim Email": 1 } },
            }
          : mock,
      ),
    ];
    const audit = await openHermeticShell(page, {
      path: "/profiler",
      waitForUrl: /\/profiler/,
      apiMocks: multiFolderMocks,
      auth: { role: "leader" },
    });

    const overview = page.getByRole("region", { name: /Peserta 2026/ });
    await expect(overview).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(500);
    await expect(page).not.toHaveURL(/batch=/);
    await expect(
      overview.getByRole("button", { name: /^Tim Email/ }),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("tab Statistik, Slide, Ekspor dirender di workspace tanpa memuat ulang peserta", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      waitForUrl: /\/profiler/,
      apiMocks: PROFILER_MOCKS,
    });
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    const views = workspace.getByRole("navigation", { name: "Tampilan folder" });
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible({
      timeout: 20000,
    });
    // StrictMode dev bisa memicu fetch ganda saat mount; yang dibuktikan adalah
    // tidak ada fetch TAMBAHAN saat berpindah tab.
    const pesertaFetchCount = () =>
      audit.mockedApi.filter((entry) =>
        entry.includes("/profiler/peserta/batch/"),
      ).length;
    const fetchesBeforeTabs = pesertaFetchCount();
    expect(fetchesBeforeTabs).toBeGreaterThan(0);

    // Statistik
    await views.getByRole("link", { name: "Statistik" }).click();
    await expect(page).toHaveURL(/[?&]view=statistik/);
    await expect(
      views.getByRole("link", { name: "Statistik" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      workspace.getByRole("heading", { name: "Jabatan", exact: true }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      workspace.getByRole("heading", { name: "Pendidikan", exact: true }),
    ).toBeVisible();

    // Slide: navigasi peserta tersimpan di URL dan tahan reload.
    await views.getByRole("link", { name: "Slide" }).click();
    await expect(page).toHaveURL(/[?&]view=slide/);
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible({
      timeout: 20000,
    });
    await workspace.getByRole("button", { name: "Slide berikutnya" }).click();
    await expect(page).toHaveURL(
      /[?&]participant=55555555-5555-5555-5555-555555555552/,
    );
    await expect(workspace.getByText("Dimas Prasetyo").first()).toBeVisible();

    // Ekspor: Excel diunduh dari data peserta yang sudah ada.
    await views.getByRole("link", { name: "Ekspor" }).click();
    await expect(page).toHaveURL(/[?&]view=ekspor/);
    const downloadPromise = page.waitForEvent("download");
    await workspace
      .getByRole("button", { name: "Unduh .xlsx" })
      .click({ timeout: 20000 });
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("KTP_2026_Tim-Call_Batch-Pagi.xlsx");

    // Ketiga tab memakai data peserta yang sudah dimuat workspace.
    expect(pesertaFetchCount()).toBe(fetchesBeforeTabs);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("slide: participant tak dikenal dibersihkan dari URL dan menampilkan peserta pertama", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=slide&participant=tidak-ada",
      waitForUrl: /\/profiler/,
      apiMocks: PROFILER_MOCKS,
    });
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(
      workspace.getByRole("button", { name: "Slide sebelumnya" }),
    ).toBeDisabled({ timeout: 20000 });
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible();
    await expect(page).toHaveURL(/[?&]view=slide/);
    await expect(page).not.toHaveURL(/participant=/);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("slide deep link: participant di URL dibuka langsung dan tahan reload", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=slide&participant=55555555-5555-5555-5555-555555555552",
      waitForUrl: /\/profiler/,
      apiMocks: PROFILER_MOCKS,
    });
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(
      workspace.getByRole("button", { name: "Slide berikutnya" }),
    ).toBeDisabled({ timeout: 20000 });
    await expect(workspace.getByText("Dimas Prasetyo").first()).toBeVisible();

    await page.reload();
    await expect(
      page
        .getByRole("region", { name: "Batch Pagi" })
        .getByRole("button", { name: "Slide berikutnya" }),
    ).toBeDisabled({ timeout: 20000 });

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  for (const [legacy, expected] of [
    [
      "/profiler/analytics?batch=Batch%20Pagi",
      /\/profiler\?batch=Batch(%20|\+)Pagi&view=statistik$/,
    ],
    [
      "/profiler/slides?batch=Batch%20Pagi&participant=55555555-5555-5555-5555-555555555552",
      /\/profiler\?batch=Batch(%20|\+)Pagi&view=slide&participant=55555555-5555-5555-5555-555555555552$/,
    ],
    [
      "/profiler/export?batch=Batch%20Pagi",
      /\/profiler\?batch=Batch(%20|\+)Pagi&view=ekspor$/,
    ],
  ] as const) {
    test(`deep link lama ${legacy.split("?")[0]} diarahkan ke tab workspace`, async ({
      page,
    }) => {
      const audit = await openHermeticShell(page, {
        path: legacy,
        waitForUrl: /\/profiler/,
        apiMocks: PROFILER_MOCKS,
      });
      await expect(page).toHaveURL(expected, { timeout: 20000 });
      await expect(
        page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
      ).toBeVisible({ timeout: 20000 });

      console.log("[audit]", formatAudit(audit));
      expectHermetic(audit);
    });
  }

  for (const view of ["statistik", "slide", "ekspor"]) {
    test(`viewport 375px tab ${view}: tanpa overflow horizontal`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      const audit = await openHermeticShell(page, {
        path: `/profiler?batch=Batch%20Pagi&view=${view}`,
        waitForUrl: /\/profiler/,
        apiMocks: PROFILER_MOCKS,
      });
      await expect(
        page
          .getByRole("navigation", { name: "Tampilan folder" })
          .getByRole("link", { name: /./ })
          .and(page.locator('[aria-current="page"]')),
      ).toHaveAttribute("href", new RegExp(`view=${view}`), { timeout: 20000 });
      await page.waitForTimeout(1000);
      await expectNoHorizontalOverflow(page);

      console.log("[audit]", formatAudit(audit));
      expectHermetic(audit);
    });
  }

  for (const width of [320, 375, 768]) {
    test(`viewport ${width}px: strip tim dan tanpa overflow horizontal`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const audit = await openHermeticShell(page, {
        path: "/profiler?batch=Batch%20Pagi",
        waitForUrl: /\/profiler/,
        apiMocks: PROFILER_MOCKS,
      });

      await expect(
        page.getByRole("heading", { level: 1, name: "Batch Pagi" }),
      ).toBeVisible({ timeout: 20000 });
      await expectNoHorizontalOverflow(page);

      await page
        .getByRole("navigation", { name: "Pilih tim" })
        .getByRole("button", { name: /^Tim Email/ })
        .click();
      await expect(page).toHaveURL(/[?&]batch=Tim(%20|\+)Email/);
      await expectNoHorizontalOverflow(page);

      console.log("[audit]", formatAudit(audit));
      expectHermetic(audit);
    });
  }

  test(`teks kartu peserta di workspace Profiler minimal ${MIN_TEXT_PX}px`, async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: PESERTA_LENGKAP,
    });
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(workspace.getByText("Rina Kartika").first()).toBeVisible({
      timeout: 20000,
    });
    await expect(workspace.getByText("OJK-001")).toBeVisible();
    // Tombol aksi tidak menimpa nama, sepanjang apa pun namanya.
    const card = workspace.getByRole("button", {
      name: "Buka profil Rina Kartika",
    });
    const name = await card.getByRole("heading").boundingBox();
    const edit = await card
      .getByRole("button", { name: "Edit Rina Kartika" })
      .boundingBox();
    expect(edit!.y).toBeGreaterThanOrEqual(name!.y + name!.height);

    const offenders = await findTextBelowFloor(page.locator("main").first());
    expect(offenders, offenders.join("\n")).toEqual([]);
    expectHermetic(audit);
  });

  test(`teks tab Peserta mode Tabel minimal ${MIN_TEXT_PX}px`, async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&layout=tabel",
      waitForUrl: /\/profiler/,
      apiMocks: PESERTA_LENGKAP,
    });
    await expect(
      page.getByRole("table", { name: "Daftar peserta" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("OJK-001")).toBeVisible();

    const offenders = await findTextBelowFloor(page.locator("main").first());
    expect(offenders, offenders.join("\n")).toEqual([]);
    expectHermetic(audit);
  });

  test("teks grafik statistik Profiler memenuhi kontras 4.5:1 di tema terang dan gelap", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi&view=statistik",
      apiMocks: PESERTA_STATISTIK,
    });
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    await expect(
      workspace.getByRole("heading", { name: "Pendidikan", exact: true }),
    ).toBeVisible({ timeout: 20000 });
    // Label dan angka batang harus sudah tergambar sebelum dipindai.
    await expect(
      workspace.getByRole("button", { name: /^Perempuan: \d+ peserta/ }),
    ).toBeVisible();
    await workspace.getByRole("heading", { name: "Pendidikan", exact: true }).scrollIntoViewIfNeeded();

    const offenders: string[] = [];
    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      const found = await findLowContrastText(workspace);
      offenders.push(...new Set(found.map((o) => `[${theme}] ${o}`)));
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
    expectHermetic(audit);
  });
});
