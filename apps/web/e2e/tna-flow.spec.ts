import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { expectHermetic, waitForMockedApi } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { homeMocks } from "./helpers/sidakHomeFixture";
import {
  detail,
  ids,
  metrics,
  openTna,
  parameterUrl,
  planDetail,
} from "./helpers/tnaHarness";

test.beforeAll(() => assertLocalDevOnlyTarget());

test("trainer: semua parameter → validasi → rencana → edit peserta → aktivasi dan pembatalan", async ({
  page,
}) => {
  const current = { success: true, data: planDetail() };
  const audit = await openTna(page, "/tna/kelas", [
    {
      method: "GET",
      path: /\/tna\/parameters\?.*scope=all/,
      body: {
        success: true,
        data: {
          items: [metrics],
          compare_period_ids: [],
          selected_audit_status: "audited",
          selected_period_status: "selesai",
          insufficientData: true,
        },
      },
    },
    { method: "GET", path: `/api/v1/tna/plans/${ids.plan}`, body: current },
  ]);
  await expect(
    page.getByRole("link", { name: "TNA", description: "Prioritas coaching agen" }),
  ).toHaveClass(/active/, { timeout: 20000 });
  await expect(
    page.getByLabel("Layanan").locator("option[value='call']"),
  ).toHaveText("Call");
  await page.getByLabel("Tampilkan semua parameter").click();
  await expect(page.getByLabel("Tampilkan semua parameter")).toBeChecked();
  await page
    .getByRole("table", { name: "Daftar parameter" })
    .getByRole("link", { name: "Ketelitian verifikasi", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ketelitian verifikasi", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Parameter ini bukan kandidat otomatis"),
  ).toBeVisible();
  await expect(page.getByText(/Dugaan otomatis/)).toBeVisible();
  await expect(page.getByText("TIKET-CONTOH-01")).toBeVisible();
  await page
    .getByLabel("Catatan penyebab")
    .fill("Perlu latihan verifikasi ulang data");
  await page.getByRole("button", { name: "Simpan validasi" }).click();
  await expect(page).toHaveURL(new RegExp(`/tna/kebutuhan/${ids.need}`));
  await expect(page.getByLabel("Ana Contoh")).toBeChecked();
  await expect(page.getByLabel("Budi Contoh")).toBeChecked();
  await page.getByLabel("Judul rencana").fill("Latihan verifikasi data");
  await page.getByLabel("Tanggal mulai").fill("2026-10-10");
  await page.getByLabel("Tanggal selesai").fill("2026-10-11");
  await page.getByLabel("Tanggal evaluasi").fill("2026-11-11");
  const create = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/tna/plans"),
  );
  await page.getByRole("button", { name: "Buat rencana" }).click();
  expect((await create).postDataJSON().participant_peserta_ids).toEqual([
    ids.ana,
    ids.budi,
  ]);
  await expect(page.getByText(/^Angka awal masih pratinjau/)).toBeVisible();
  await expect(
    page.getByTestId("tna-plan-status").getByText("Draf", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Cari peserta").fill("Budi");
  await page.getByRole("button", { name: "Tambah Budi Contoh" }).click();
  const patch = page.waitForRequest((r) => r.method() === "PATCH");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  expect((await patch).postDataJSON()).toMatchObject({
    participant_peserta_ids: [ids.ana, ids.budi],
    expected_updated_at: current.data.plan.updated_at,
  });
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Angka awal dan peserta akan dikunci");
  await dialog.getByRole("button", { name: "Kembali" }).click();
  current.data = planDetail("aktif");
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Ya, aktifkan" })
    .click();
  await expect(page.getByText(/^Angka awal dikunci/)).toBeVisible();
  await expect(page.getByLabel("Cari peserta")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Ringkasan TNA" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Batalkan", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Kembali" })
    .click();
  current.data = planDetail("dibatalkan");
  await page.getByRole("button", { name: "Batalkan", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Alasan pembatalan")
    .fill("Jadwal pelatihan perlu disusun ulang.");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Ya, batalkan" })
    .click();
  await expect(
    page
      .getByTestId("tna-plan-status")
      .getByText("Dibatalkan", { exact: true }),
  ).toBeVisible();
  await waitForMockedApi(audit, [
    "scope=all",
    "POST /api/v1/tna/needs",
    "POST /api/v1/tna/plans",
    "PATCH",
    "/activate",
    "/cancel",
  ]);
  expectHermetic(audit);
});

test("409 mengunci aksi hingga muat ulang", async ({ page }) => {
  const audit = await openTna(page, `/tna/rencana/${ids.plan}`, [
    {
      method: "PATCH",
      path: `/api/v1/tna/plans/${ids.plan}`,
      status: 409,
      body: {
        success: false,
        error: {
          code: "TNA_PLAN_STALE",
          message: "Rencana sudah berubah, muat ulang sebelum melanjutkan.",
        },
      },
    },
  ]);
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Rencana sudah berubah, muat ulang",
  );
  await expect(
    page.getByRole("button", { name: "Aktifkan", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Muat ulang", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Aktifkan", exact: true }),
  ).toBeEnabled();
  await waitForMockedApi(audit, ["PATCH", `GET /api/v1/tna/plans/${ids.plan}`]);
  expectHermetic(audit);
});

test("no_audit tampil sebagai banner, bukan angka nol; nol temuan tidak bisa divalidasi", async ({
  page,
}) => {
  const audit = await openTna(page, "/tna/kelas", [
    {
      method: "GET",
      path: /\/tna\/parameters\?/,
      body: {
        success: true,
        data: {
          items: [
            {
              ...metrics,
              auditStatus: "no_audit",
              ratePer100: null,
              spreadPct: null,
              trendStatus: "no_current_audit",
            },
          ],
          selected_audit_status: "no_audit",
          selected_period_status: "selesai",
          compare_period_ids: [],
          insufficientData: true,
        },
      },
    },
  ]);
  await expect(
    page.getByText("Belum ada audit untuk layanan dan periode ini", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("0 per 100 sesi sampel")).toHaveCount(0);
  await waitForMockedApi(audit, ["/tna/parameters?"]);
  expectHermetic(audit);
  await page.unrouteAll();
  const second = await openTna(page, parameterUrl, [
    {
      method: "GET",
      path: "/api/v1/tna/parameters/detail",
      body: {
        success: true,
        data: { ...detail, metrics: { ...metrics, findings: 0 } },
      },
    },
  ]);
  await expect(
    page.getByRole("button", { name: "Simpan validasi" }),
  ).toBeDisabled();
  await waitForMockedApi(second, ["/tna/parameters/detail"]);
  expectHermetic(second);
});

test("kosong dan gagal dapat dicoba lagi", async ({ page }) => {
  const response = {
    success: false,
    error: { message: "Gagal memuat parameter" },
    data: undefined as unknown,
  };
  const audit = await openTna(page, "/tna/kelas", [
    { method: "GET", path: /\/tna\/parameters\?/, body: response },
  ]);
  await expect(page.getByRole("alert")).toContainText("Gagal memuat parameter");
  response.success = true;
  response.data = {
    items: [],
    selected_audit_status: "audited",
    selected_period_status: "selesai",
    compare_period_ids: [],
    insufficientData: true,
  };
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await expect(
    page.getByText("Tidak ada parameter untuk filter ini"),
  ).toBeVisible();
  await expect(
    page.getByText("Data belum cukup untuk kesimpulan kuat."),
  ).toHaveCount(0);
  await waitForMockedApi(audit, ["/tna/parameters?"]);
  expectHermetic(audit);
});

test(
  "TNA di HP: tab muat dan tersedia di detail kebutuhan",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 900 });
    const audit = await openTna(page, "/tna/kelas");
    const tabs = page.getByRole("navigation", { name: "Bagian TNA" });
    const catalog = tabs.getByRole("link", { name: "Katalog program" });
    await expect(catalog).toBeInViewport({ ratio: 1 });
    await expect(tabs.locator('[aria-current="page"]')).toHaveText(
      "Kebutuhan pelatihan",
    );

    for (const path of [
      parameterUrl,
      `/tna/kebutuhan/${ids.need}`,
      `/tna/rencana/${ids.plan}`,
    ]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(tabs.locator('[aria-current="page"]')).toHaveText(
        "Kebutuhan pelatihan",
      );
      await expect(catalog).toBeInViewport({ ratio: 1 });
    }
    await tabs.screenshot({ path: testInfo.outputPath("navigasi-tna-320.png") });
    expectHermetic(audit);
  },
);

for (const width of [1440, 390]) {
  test(`responsif ${width}: navigasi dan screenshot`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const audit = await openTna(page, parameterUrl);
    await expect(
      page.getByRole("heading", { name: "Ketelitian verifikasi" }),
    ).toBeVisible({ timeout: 20000 });
    if (width < 1024) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const drawer = page.getByRole("dialog", { name: "Menu navigasi" });
      await expect(
        drawer.getByRole("link", { name: "TNA", exact: true }),
      ).toHaveAttribute("aria-current", "page");
      await drawer.getByRole("link", { name: "TNA", exact: true }).click();
      await page.goto(parameterUrl);
      await expect(
        page.getByRole("heading", {
          name: "Ketelitian verifikasi",
          exact: true,
        }),
      ).toBeVisible();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const device = width === 390 ? "mobile" : "desktop";
    await page.screenshot({
      path: testInfo.outputPath(`tna-${device}.png`),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Simpan validasi" })
      .scrollIntoViewIfNeeded();
    expect(
      await page
        .getByRole("button", { name: "Simpan validasi" })
        .evaluate((el) => (el as HTMLElement).offsetHeight),
    ).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: testInfo.outputPath(`tna-${device}-validasi.png`),
    });
    for (const [path, heading, artifact] of [
      ["/tna/kelas", "Kebutuhan pelatihan", "daftar"],
      [`/tna/kebutuhan/${ids.need}`, "Ketelitian verifikasi", "kebutuhan"],
      [`/tna/rencana/${ids.plan}`, "Latihan verifikasi data", "rencana"],
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      if (artifact === "kebutuhan")
        await expect(page.getByLabel("Judul rencana")).toBeVisible();
      if (artifact === "rencana")
        await expect(
          page.getByRole("button", { name: "Simpan perubahan" }),
        ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`tna-${device}-${artifact}.png`),
      });
    }
    await testInfo.attach(`tna-${width}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await waitForMockedApi(audit, ["/tna/parameters/detail"]);
    expectHermetic(audit);
  });
}

test("memuat tetap eksplisit sebelum respons parameter tersedia", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let release: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    (window as typeof window & { releaseTna: () => void }).releaseTna = () =>
      release();
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (String(args[0]).includes("/tna/parameters?")) await gate;
      return response;
    };
  });
  const audit = await openTna(page, "/tna/kelas");
  await expect(
    page.getByRole("status", { name: "Memuat data TNA" }).first(),
  ).toBeVisible();
  await page.evaluate(() =>
    (window as typeof window & { releaseTna: () => void }).releaseTna(),
  );
  await expect(
    page.getByText("Tidak ada parameter untuk filter ini"),
  ).toBeVisible();
  await waitForMockedApi(audit, ["/tna/parameters?"]);
  expectHermetic(audit);
});

for (const width of [1440, 390]) {
  test(`leader ${width}: tanpa navigasi TNA dan route ditolak`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // `/sidak` dibuka hanya untuk memeriksa navigasi; route itu membuka
    // Dashboard SIDAK, jadi API-nya dijawab dari fixture SIDAK.
    const sidakHome = homeMocks().filter(
      (mock) => mock.path !== "/api/v1/me/access-status",
    );
    const audit = await openTna(
      page,
      "/tna",
      sidakHome,
      "leader",
      /\/unauthorized$/,
    );
    await expect(page).toHaveURL(/\/unauthorized$/);
    await page.goto("/sidak");
    if (width < 1024)
      await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(
      page.getByRole("link", { name: "TNA", exact: true }),
    ).toHaveCount(0);
    await waitForMockedApi(audit, ["/me/access-status"]);
    expectHermetic(audit);
  });
}

test("empty state /tna lolos kontras AA di tema terang", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("theme", "light"));
  const audit = await openTna(page, "/tna/kelas");
  await expect(
    page.getByText("Tidak ada parameter untuk filter ini"),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByText("Tidak ada rencana yang perlu dievaluasi"),
  ).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    ),
  ).toEqual([]);
  expectHermetic(audit);
});

test("tanpa periode pembanding, keterangannya tampil sekali", async ({
  page,
}) => {
  const audit = await openTna(page, parameterUrl);
  await expect(
    page.getByRole("heading", { name: "Ketelitian verifikasi" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Belum ada periode pembanding")).toHaveCount(1);
  await waitForMockedApi(audit, ["/tna/parameters/detail"]);
  expectHermetic(audit);

  // When the trend line talks about something else, the section still says it.
  await page.unrouteAll();
  const running = await openTna(page, parameterUrl, [
    {
      method: "GET",
      path: "/api/v1/tna/parameters/detail",
      body: {
        success: true,
        data: {
          ...detail,
          metrics: { ...metrics, trendStatus: "period_in_progress" },
        },
      },
    },
  ]);
  await expect(
    page.getByText("Tren belum dihitung; periode masih berjalan"),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByRole("heading", { name: "Angka per periode" }),
  ).toBeVisible();
  await expect(page.getByText("Belum ada periode pembanding")).toHaveCount(1);
  await waitForMockedApi(running, ["/tna/parameters/detail"]);
  expectHermetic(running);
});

test(
  "dropdown periode sejak 16 Desember: Desember bawaan, hanya Januari berjalan",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date("2026-12-28T01:45:00.000Z"));
    const option = (n: number, year: number, month: number) => ({
      id: `40000000-0000-4000-8000-00000000000${n}`,
      year,
      month,
      status: month === 12 ? "selesai" : "berjalan",
      is_default: month === 12,
    });
    const audit = await openTna(page, "/tna/kelas", [
      {
        method: "GET",
        path: "/api/v1/tna/periods",
        body: {
          success: true,
          data: [option(3, 2027, 2), option(2, 2027, 1), option(1, 2026, 12)],
        },
      },
      {
        method: "GET",
        path: /^\/api\/v1\/tna\/parameters\?.*period_id=40000000-0000-4000-8000-000000000003/,
        body: {
          success: true,
          data: {
            items: [],
            compare_period_ids: [],
            selected_audit_status: "no_audit",
            selected_period_status: "berjalan",
            insufficientData: true,
          },
        },
      },
    ]);
    const select = page.getByRole("combobox", { name: /^Periode/ });
    await expect(select.locator("option:checked")).toHaveText("Desember 2026");
    await expect(select.locator("option")).toHaveText([
      "Pilih periode",
      "Februari 2027 (belum mulai)",
      "Januari 2027 (berjalan)",
      "Desember 2026",
    ]);
    await select.selectOption({ label: "Februari 2027 (belum mulai)" });
    await expect(page.getByText("Periode ini belum mulai")).toBeVisible();
    await expect(page.getByText("Periode ini masih berjalan")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("periode.png") });
    await waitForMockedApi(audit, ["/tna/parameters?"]);
    expectHermetic(audit);
  },
);
