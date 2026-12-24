/**
 * PDKT — landing + modal workspace (hermetic).
 *
 * Modul terbesar tanpa E2E (plan 025 Wave 3, spec #10–#12). Semua `/api` dimock;
 * mutasi data nyata tetap milik spec backend loopback.
 *
 * Fixture memakai `data: null` / `[]`, yaitu keadaan pengguna baru tanpa
 * settings tersimpan — bentuk yang sama dengan yang diasumsikan unit test
 * `pdkt-landing` (`useApi` mengembalikan `data: null`). Handler asli juga
 * membalas `null` saat `readPdktSettings` tidak menemukan settings.
 */

import { expect, test } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  formatAudit,
  openHermeticShell,
  waitForMockedApi,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  expectAccessibleSampleTabs,
  expectScrollableResultsTable,
} from "./helpers/sampleCaseTabs";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import type { SessionHistory } from "../src/routes/pdkt/utils/sessionHistory";
import {
  OPEN_MAIL,
  NEWER_OPEN_MAIL,
  REPLIED_MAIL,
  EVALUATED_HISTORY,
  HISTORY_PAGE_SESSIONS,
  COMPANY_SCENARIO,
  OJK_SCENARIO,
  SAVED_SETTINGS,
  USAGE_SUMMARY_PATH,
  USAGE_SUMMARY_MOCK,
  PDKT_USAGE,
  pdktMocks,
  openScenarioSettings,
  enterWorkspace,
} from "./helpers/pdktFlowHarness";

test.describe("PDKT (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  test("landing PDKT: hero, menu modul di header, contoh telaah, dan keadaan kosong", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks([]),
    });
    console.log("[audit]", formatAudit(audit));

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Pahami keluhannya\.\s*Balas dengan tepat\./,
      }),
    ).toBeVisible({ timeout: 20000 });
    // Kepanjangan PDKT dijelaskan di paragraf hero; pill "PDKT · …" tidak ada lagi.
    const intro = page.getByTestId("pdkt-hero-intro");
    await expect(intro).toContainText(
      "PDKT (Paham Dulu Kasih Tanggapan) adalah latihan membalas email konsumen.",
    );
    await expect(intro).toContainText(
      "Baca emailnya sampai paham, tulis balasan dengan kata-kata Anda sendiri, lalu AI menelaah balasan itu dan menunjukkan bagian yang perlu diperbaiki.",
    );
    await expect(page.getByText("PDKT · Simulasi email konsumen")).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: /^Mulai simulasi/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Atur skenario" }),
    ).toHaveCount(0);
    // Animasi tiga tahap diganti contoh telaah statis.
    await expect(page.getByTestId("pdkt-stage-demo")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Jeda animasi" }),
    ).toHaveCount(0);

    // Menu modul duduk di header aplikasi, sebaris dengan breadcrumb, dan
    // tetap satu baris di ponsel (ikon saja, nama tetap terbaca pembaca layar).
    const menu = page.getByRole("navigation", { name: "Menu PDKT" });
    for (const label of ["Riwayat", "Pemakaian AI", "Pengaturan"]) {
      await expect(
        menu.getByRole("button", { name: new RegExp(`^${label}`) }),
        `menu "${label}" tidak tampil`,
      ).toBeVisible();
    }
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const crumbBox = await breadcrumb.boundingBox();
      const menuBox = await menu.boundingBox();
      expect(
        crumbBox && menuBox,
        `breadcrumb/menu tidak tampil di ${width}`,
      ).toBeTruthy();
      const crumbMid = crumbBox!.y + crumbBox!.height / 2;
      expect(
        Math.abs(menuBox!.y + menuBox!.height / 2 - crumbMid),
      ).toBeLessThan(4);
      expect(menuBox!.x).toBeGreaterThan(crumbBox!.x + crumbBox!.width);
      expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width);
      await expect(
        menu.getByRole("button", { name: "Pengaturan", exact: true }),
      ).toBeVisible();
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    // Contoh telaah: data contoh, tablist yang bisa dipakai keyboard.
    const preview = page.getByRole("region", { name: "Contoh telaah" });
    const cases = preview.getByRole("tablist", { name: "Contoh email" });
    const panel = preview.getByRole("tabpanel");
    await expect(
      cases.getByRole("tab", { name: /Penagihan Kasar Debt Collector/ }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(panel).toContainText("Cukup");
    await expect(panel).toContainText("perusahan");
    await expect(
      panel
        .getByRole("list", { name: "Unsur jawaban OJK" })
        .getByRole("listitem"),
    ).toHaveText([
      /^Kronologi.*ada/,
      /^Solusi.*ada/,
      /^Batas waktu.*belum ada/,
    ]);
    await expect(
      panel.getByRole("list", { name: "Aspek balasan" }).getByRole("listitem"),
    ).toHaveText([
      /^Arah penerima/,
      /^Kualitas OJK/,
      /^Kejelasan/,
      /^Ejaan/,
      /^Format balasan/,
    ]);
    await cases
      .getByRole("tab", { name: /Klaim Asuransi Kesehatan Ditolak/ })
      .click();
    await expect(panel).toContainText("Pecah menjadi dua");
    await page.keyboard.press("ArrowDown");
    const saldo = cases.getByRole("tab", { name: /Saldo Tabungan Berkurang/ });
    await expect(saldo).toBeFocused();
    await expect(saldo).toHaveAttribute("aria-selected", "true");
    await expect(panel).toContainText("Sudah tepat");
    await expectAccessibleSampleTabs(page, "Contoh email");

    // Keyboard selection scrolls across the tab strip even if its top edge
    // is clipped by the app header. It must leave the page's scroll alone.
    await page.setViewportSize({ width: 390, height: 900 });
    await cases.evaluate((list) => {
      list.scrollIntoView({ block: "start" });
      list.closest("#konten-halaman")?.scrollBy(0, 16);
      list.querySelector("button")?.focus({ preventScroll: true });
    });
    const top = await cases.evaluate(
      (list) => list.getBoundingClientRect().top,
    );
    await page.keyboard.press("End");
    await expect(cases.getByRole("tab").last()).toBeFocused();
    await expect
      .poll(() => cases.evaluate((list) => list.scrollLeft))
      .toBeGreaterThan(0);
    expect(
      await cases.evaluate((list) => list.getBoundingClientRect().top),
    ).toBe(top);

    // Pengguna baru: satu blok penjelasan, bukan deretan bagian kosong.
    await waitForMockedApi(audit, ["/pdkt/history", "/pdkt/mailbox"]);
    const start = page.getByRole("region", { name: "Belum ada latihan" });
    await expect(start).toBeVisible();
    await expect(start).toContainText(
      "Setelah balasan pertama Anda ditelaah, halaman ini menampilkan email yang belum dibalas, skor rata-rata, aspek yang perlu dilatih, dan hasil telaah terbaru.",
    );
    for (const section of [
      "Progres latihan",
      "Belum dibalas",
      "Fokus berikutnya",
      "Hasil telaah terbaru",
    ]) {
      await expect(page.getByRole("region", { name: section })).toHaveCount(0);
    }
    // Tanpa email yang menunggu, hero tidak menulis baris kotak masuk.
    await expect(page.getByTestId("pdkt-mailbox-status")).toHaveCount(0);
    await start.getByRole("button", { name: "Buka kotak masuk" }).click();
    await enterWorkspace(page);

    // Copy landing lama tidak boleh kembali.
    for (const stale of [
      /Latih balasan email/,
      /PDKT — singkatan dari/,
      /tanpa petunjuk jawaban/,
      /Mulai latihan/,
      /Daftar email masuk/,
      /Pemakaian bulan ini/,
    ]) {
      await expect(page.getByText(stale)).toHaveCount(0);
    }

    await waitForMockedApi(audit, [
      "/pdkt/settings",
      "/pdkt/scenarios",
      "/pdkt/consumer-types",
    ]);
    expectHermetic(audit);
  });

  test("Lihat riwayat di hero membuka halaman riwayat", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks([]),
    });
    await page
      .getByRole("button", { name: "Lihat riwayat" })
      .click({ timeout: 20000 });
    await expect(page).toHaveURL(/\/pdkt\/history$/);
    expectHermetic(audit);
  });

  test("landing PDKT merangkum progres, profil aspek, tindak lanjut, dan hasil terbaru", async ({
    page,
  }) => {
    const reviewing = {
      ...EVALUATED_HISTORY[0],
      id: "pdkt-processing-1",
      evaluation: null,
      evaluationStatus: "processing",
    } as SessionHistory;
    // Bentuk respons API, termasuk `evaluation_status: "failed"`.
    const failed = HISTORY_PAGE_SESSIONS.find(
      (session) => session.id === "pdkt-failed-1",
    )!;
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      // Urutan API mengikuti aktivitas terbaru; email terlama tampil paling atas.
      apiMocks: pdktMocks(
        [
          {
            ...EVALUATED_HISTORY[0],
            // Public history derives the subject from the replay email, not
            // from the evaluator's private scenario snapshot.
            emails: [REPLIED_MAIL.detail.inbound_email],
          },
          reviewing,
          failed,
        ],
        [NEWER_OPEN_MAIL, OPEN_MAIL, REPLIED_MAIL],
      ),
    });
    await waitForMockedApi(audit, ["/pdkt/history", "/pdkt/mailbox"]);

    await expect(page.getByTestId("pdkt-mailbox-status")).toContainText(
      "Kotak masuk: 2 email belum dibalas",
      { timeout: 20000 },
    );

    // Ringkasan progres berupa kalimat dengan angka tebal, bukan kartu statistik.
    const progress = page.getByRole("region", { name: "Progres latihan" });
    const summary = progress.getByTestId("pdkt-progress-summary");
    await expect(summary).toContainText(
      "Rata-rata skor 85 dari balasan terakhir.",
    );
    await expect(summary).toContainText("Aspek terendah: Kualitas OJK (80).");
    await expect(summary).toContainText("2 email menunggu dibalas");
    await expect(summary).toContainText("1 balasan sedang ditelaah AI");
    await expect(page.getByTestId(/^pdkt-stat-/)).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Belum ada latihan" }),
    ).toHaveCount(0);

    const aspects = progress.getByRole("list", { name: /Rata-rata per aspek/ });
    await expect(aspects.getByRole("listitem")).toHaveText([
      /Arah penerima.*90/,
      /Kualitas OJK.*terendah.*80/,
      /Kejelasan.*85/,
      /Ejaan.*88/,
      /Format balasan.*82/,
    ]);

    // "Belum dibalas" dan "Fokus berikutnya" tidak lagi jadi bagian sendiri.
    for (const section of ["Belum dibalas", "Fokus berikutnya"]) {
      await expect(page.getByRole("region", { name: section })).toHaveCount(0);
    }
    const followUp = page.getByRole("region", { name: "Perlu tindak lanjut" });
    const rows = followUp.getByRole("button");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(OPEN_MAIL.list.subject);
    await expect(rows.nth(0)).toContainText("Belum dibalas");
    await expect(rows.nth(1)).toContainText(NEWER_OPEN_MAIL.list.subject);
    await expect(rows.nth(2)).toContainText("Kartu terblokir");
    await expect(rows.nth(2)).toContainText("Telaah gagal");

    const recent = page.getByRole("region", { name: "Hasil telaah terbaru" });
    await expect(recent.getByRole("row")).toHaveCount(2); // header + 1 sesi
    const firstRow = recent.getByRole("row").nth(1);
    await expect(firstRow).toContainText(REPLIED_MAIL.list.subject);
    await expect(firstRow).toContainText("Kualitas OJK");
    await expect(firstRow).toContainText("85");
    await expect(firstRow).toContainText("Baik");
    await expectScrollableResultsTable(page);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(firstRow.getByText("Baik", { exact: true })).toBeVisible();
      await expect(firstRow.getByRole("rowheader")).toContainText(
        "Kualitas OJK",
      );
    }

    // Artefak visual landing lengkap di desktop dan ponsel, kedua tema.
    for (const width of [1280, 390]) {
      // Layout menggulir kontainer dalam, jadi viewport dibuat setinggi landing.
      await page.setViewportSize({ width, height: 2600 });
      for (const theme of ["light", "dark"] as const) {
        await setDocumentTheme(page, theme);
        await page.screenshot({
          path: test.info().outputPath(`landing-${width}-${theme}.png`),
        });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await setDocumentTheme(page, "light");

    // Saring "Perbaiki dulu" memakai ambang 75; skor 85 lolos, jadi tabel menjelaskan kosongnya.
    const filter = recent.getByRole("group", { name: "Saring hasil" });
    await filter.getByRole("button", { name: "Perbaiki dulu" }).click();
    await expect(
      filter.getByRole("button", { name: "Perbaiki dulu" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(recent).toContainText(
      "Tidak ada balasan dengan skor di bawah 75.",
    );
    await filter.getByRole("button", { name: "Semua" }).click();

    // Membuka email terlama: kotak masuk terbuka dengan email itu terpilih,
    // bukan email pertama yang dipilih otomatis.
    await rows.nth(0).click();
    await enterWorkspace(page);
    await waitForMockedApi(audit, [`/pdkt/mailbox/${OPEN_MAIL.list.id}`]);
    expect(
      audit.mockedApi.some((entry) =>
        entry.endsWith(`/pdkt/mailbox/${NEWER_OPEN_MAIL.list.id}`),
      ),
      "email lain tidak boleh dibuka lebih dulu",
    ).toBe(false);
    expectHermetic(audit);
  });

  test("riwayat dan kotak masuk yang gagal dimuat bisa dicoba lagi per bagian", async ({
    page,
  }) => {
    const failure = {
      status: 500,
      body: {
        success: false,
        error: { code: "DATABASE_ERROR", message: "Gagal." },
      },
    };
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        { method: "GET", path: "/api/v1/pdkt/history", ...failure },
        { method: "GET", path: "/api/v1/pdkt/mailbox", ...failure },
        ...pdktMocks([]).filter(
          (mock) =>
            mock.path !== "/api/v1/pdkt/history" &&
            mock.path !== "/api/v1/pdkt/mailbox",
        ),
      ],
    });
    const recent = page.getByRole("region", { name: "Hasil telaah terbaru" });
    await expect(recent.getByRole("alert")).toContainText(
      "Riwayat belum bisa dimuat",
      { timeout: 20000 },
    );
    const followUp = page.getByRole("region", { name: "Perlu tindak lanjut" });
    await expect(followUp.getByRole("alert")).toContainText(
      "Kotak masuk belum bisa dimuat",
    );
    // Tiap bagian mencoba lagi sumbernya sendiri.
    for (const [region, path] of [
      [followUp, "/pdkt/mailbox"],
      [recent, "/pdkt/history?view=list"],
    ] as const) {
      const calls = () =>
        audit.mockedApi.filter((entry) => entry.endsWith(path)).length;
      const before = calls();
      await region
        .getByRole("alert")
        .getByRole("button", { name: "Coba lagi" })
        .click();
      await expect.poll(calls).toBeGreaterThan(before);
    }
    expectHermetic(audit);
  });

  test("tombol, aksen PDKT, kartu progres, dan contoh telaah memenuhi kontras WCAG di tema terang dan gelap", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks(EVALUATED_HISTORY, [OPEN_MAIL, REPLIED_MAIL]),
    });
    const start = page.getByRole("button", { name: /^Mulai simulasi/ });
    await expect(start).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("pdkt-progress-summary")).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      const buttons = await findLowContrastText(start.locator(".."), {
        selector: "button",
      });
      expect(buttons, `${theme}: ${buttons.join("\n")}`).toEqual([]);
      const main = page.locator("main").first();
      const hero = await findLowContrastText(main, {
        selector: "h1 .text-module-pdkt",
        minRatio: 3,
      });
      expect(hero, `${theme}: ${hero.join("\n")}`).toEqual([]);
      // Kartu progres mengikuti tema: latar surface-elevated tema aktif.
      const card = page.getByRole("region", { name: "Progres latihan" });
      await expect(card).toHaveCSS(
        "background-color",
        theme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 31, 35)",
      );
      const cardText = await findLowContrastText(card, {
        selector: "p, span, h2, h3, button",
      });
      expect(cardText, `${theme}: ${cardText.join("\n")}`).toEqual([]);
      const preview = await findLowContrastText(
        page.getByRole("region", { name: "Contoh telaah" }),
        { selector: "p, span, button, li" },
      );
      expect(preview, `${theme}: ${preview.join("\n")}`).toEqual([]);
    }
    expectHermetic(audit);
  });

  test("Pengaturan memakai menu, daftar skenario, dan penanda perubahan baru", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/pdkt/settings",
          body: { success: true, data: SAVED_SETTINGS },
          headers: { "x-settings-version": "absent" },
        },
        ...pdktMocks([]).filter(
          (mock) => mock.path !== "/api/v1/pdkt/settings",
        ),
      ],
    });
    await waitForMockedApi(audit, ["GET /api/v1/pdkt/settings"]);

    await page
      .getByRole("navigation", { name: "Menu PDKT" })
      .getByRole("button", { name: /^Pengaturan/ })
      .click();
    const dialog = page.getByRole("dialog", { name: "Pengaturan PDKT" });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(
      dialog.getByText(
        "Berlaku untuk sesi berikutnya. Peserta tidak melihat isinya.",
      ),
    ).toBeVisible();
    // Tiap tab menyebut nilai yang sedang dipakai.
    await expect(dialog.getByRole("tab")).toHaveText([
      /^Skenario\s*2 dari 2 aktif$/,
      /^Konsumen\s*Acak, rapi$/,
      /^AI & gambar\s*Gemini 3\.8 Flash$/,
    ]);
    const save = dialog.getByRole("button", { name: "Simpan", exact: true });
    await expect(save).toBeDisabled();

    const companyRow = dialog.getByRole("listitem").filter({
      hasText: COMPANY_SCENARIO.title,
    });
    await expect(companyRow).toContainText("Pembiayaan");
    await expect(companyRow).toContainText("Hanya tembusan ke OJK");
    await expect(companyRow).toContainText("Dibuat AI");
    const ojkRow = dialog.getByRole("listitem").filter({
      hasText: OJK_SCENARIO.title,
    });
    await expect(ojkRow).toContainText("Langsung ke OJK");
    await expect(ojkRow).toContainText("Email tetap");

    // Filter kategori dan pencarian menyaring daftar tanpa mengubah data.
    const category = dialog.getByRole("combobox", { name: "Kategori" });
    await category.click();
    await page.getByRole("option", { name: "Asuransi" }).click();
    await expect(companyRow).toHaveCount(0);
    await expect(ojkRow).toBeVisible();
    await category.click();
    await page.getByRole("option", { name: "Semua kategori" }).click();
    await dialog
      .getByRole("searchbox", { name: "Cari skenario" })
      .fill("lunas");
    await expect(ojkRow).toHaveCount(0);
    await expect(companyRow).toBeVisible();

    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);
    const toggle = companyRow.getByRole("switch", {
      name: `Nonaktifkan ${COMPANY_SCENARIO.title}`,
    });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(
      companyRow.getByRole("switch", {
        name: `Aktifkan ${COMPANY_SCENARIO.title}`,
      }),
    ).toHaveAttribute("aria-checked", "false");
    await expect(dialog.getByText("Belum disimpan")).toBeVisible();
    await expect(save).toBeEnabled();
    await expect(dialog.getByRole("tab", { name: /^Skenario/ })).toContainText(
      "1 dari 2 aktif",
    );

    // Konsumen: karakter, gaya tulisan, dan identitas dalam satu tab.
    const height = (await dialog.boundingBox())?.height;
    await dialog.getByRole("tab", { name: /^Konsumen/ }).click();
    await expect(
      dialog
        .getByRole("radiogroup", { name: "Karakter" })
        .getByRole("radio", { name: /^Acak/ }),
    ).toBeChecked();
    await expect(
      dialog
        .getByRole("radiogroup", { name: "Gaya tulisan" })
        .getByRole("radio", { name: /^Rapi/ }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Karakter baru" }),
    ).toBeVisible();

    await dialog.getByRole("tab", { name: /^AI & gambar/ }).click();
    // Dialog tidak berubah tinggi saat pindah tab.
    expect((await dialog.boundingBox())?.height).toBe(height);
    await expect(
      dialog.getByRole("switch", { name: "Gambar lampiran" }),
    ).toBeVisible();

    // Menutup dengan perubahan belum disimpan meminta konfirmasi lewat dialog
    // aplikasi, bukan `window.confirm`.
    page.on("dialog", () => {
      throw new Error("window.confirm tidak boleh dipakai");
    });
    await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
    const discard = page.getByRole("dialog", {
      name: "Tutup tanpa menyimpan?",
    });
    await expect(discard).toBeVisible();
    await expect(discard).toContainText(
      "Perubahan yang belum disimpan akan hilang.",
    );
    await discard.getByRole("button", { name: "Lanjut mengubah" }).click();
    await expect(discard).toHaveCount(0);
    await expect(dialog.getByText("Belum disimpan")).toBeVisible();

    await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Tutup tanpa menyimpan?" })
      .getByRole("button", { name: "Buang perubahan" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("Pulihkan bawaan meminta konfirmasi sebelum menyimpan", async ({
    page,
  }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    const posts = () =>
      audit.mockedApi.filter((call) =>
        call.startsWith("POST /api/v1/pdkt/settings"),
      ).length;

    await dialog.getByRole("button", { name: "Pulihkan bawaan" }).click();
    const confirm = page.getByRole("dialog", {
      name: "Pulihkan pengaturan bawaan?",
    });
    await expect(confirm).toContainText("langsung disimpan");
    await confirm.getByRole("button", { name: "Batal" }).click();
    await expect(confirm).toHaveCount(0);
    expect(posts()).toBe(0);

    await dialog.getByRole("button", { name: "Pulihkan bawaan" }).click();
    await page
      .getByRole("dialog", { name: "Pulihkan pengaturan bawaan?" })
      .getByRole("button", { name: "Pulihkan bawaan" })
      .click();
    await expect.poll(posts, { timeout: 20000 }).toBe(1);

    expectHermetic(audit);
  });

  test("Riwayat membuka halaman riwayat, bukan modal", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks([]),
    });

    await page
      .getByRole("navigation", { name: "Menu PDKT" })
      .getByRole("button", { name: /^Riwayat/ })
      .click();

    await expect(page).toHaveURL(/\/pdkt\/history$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Riwayat latihan" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Belum ada sesi latihan")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Mulai simulasi" }),
    ).toHaveAttribute("href", "/pdkt");

    expectHermetic(audit);
  });

  test("Pemakaian AI membuka popover rincian bulan ini", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        { ...USAGE_SUMMARY_MOCK, body: { success: true, data: PDKT_USAGE } },
        ...pdktMocks([]).filter((mock) => mock.path !== USAGE_SUMMARY_PATH),
      ],
    });

    const trigger = page
      .getByRole("navigation", { name: "Menu PDKT" })
      .getByRole("button", { name: /^Pemakaian AI/ });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const popover = page.getByRole("dialog", {
      name: "Pemakaian AI · Oktober 2026",
    });
    await expect(popover).toBeVisible({ timeout: 20000 });
    await expect(popover.getByText(/^Rp\s?48\.320$/)).toBeVisible();
    await expect(popover.getByText("74 permintaan AI")).toBeVisible();

    // Rincian per jenis permintaan memakai bahasa peserta, bukan nama action.
    const rows = popover.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Menelaah balasan");
    await expect(rows.nth(0)).toContainText(/Rp\s?26\.920/);
    await expect(rows.nth(1)).toContainText("Membuat email konsumen");
    await expect(rows.nth(1)).toContainText(/Rp\s?21\.400/);
    await expect(
      popover.getByText("Perkiraan biaya dari pemakaian AI."),
    ).toBeVisible();

    // Popover kecil, bukan modal lama dengan kartu token.
    for (const stale of [
      "Total Tokens",
      "Input Tokens",
      "Pemakaian Bulan Ini",
    ]) {
      await expect(page.getByText(stale)).toHaveCount(0);
    }
    const box = await popover.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(380);

    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await waitForMockedApi(audit, [USAGE_SUMMARY_PATH]);
    expectHermetic(audit);
  });

  test("popover Pemakaian AI muat di layar ponsel dan bisa dicoba lagi saat gagal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        {
          ...USAGE_SUMMARY_MOCK,
          status: 500,
          body: {
            success: false,
            error: { code: "DATABASE_ERROR", message: "Server sedang sibuk." },
          },
        },
        ...pdktMocks([]).filter((mock) => mock.path !== USAGE_SUMMARY_PATH),
      ],
    });

    await page
      .getByRole("navigation", { name: "Menu PDKT" })
      .getByRole("button", { name: /^Pemakaian AI/ })
      .click();

    const popover = page.getByRole("dialog", { name: /^Pemakaian AI/ });
    await expect(
      popover.getByText("Data pemakaian belum bisa dimuat."),
    ).toBeVisible({ timeout: 20000 });
    const box = await popover.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(390);

    // Coba lagi meminta ulang ringkasan.
    const before = audit.mockedApi.filter((url) =>
      url.includes(USAGE_SUMMARY_PATH),
    ).length;
    await popover.getByRole("button", { name: "Coba lagi" }).click();
    await expect
      .poll(
        () =>
          audit.mockedApi.filter((url) => url.includes(USAGE_SUMMARY_PATH))
            .length,
      )
      .toBeGreaterThan(before);

    expectHermetic(audit);
  });

  test("Mulai simulasi membuka workspace mailbox", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks([]),
    });

    await page
      .getByRole("button", { name: /^Mulai simulasi/ })
      .first()
      .click();

    // Dua jalur produk yang sah, tergantung apakah profil sudah termuat saat
    // diklik: `canPickParticipant` true → picker peserta muncul dulu, false →
    // view langsung berpindah. Keduanya harus berakhir di workspace mailbox.
    const picker = page
      .getByRole("dialog")
      .filter({ hasText: "Pilih peserta latihan" });
    const mailboxEmpty = page.getByText(/Pilih email dari kotak masuk/);

    await expect
      .poll(
        async () =>
          (await picker.isVisible()) || (await mailboxEmpty.isVisible()),
        { timeout: 20000 },
      )
      .toBe(true);

    if (await picker.isVisible()) {
      // "Diri sendiri" sudah terpilih secara default.
      await picker.getByRole("button", { name: "Mulai" }).click();
    }

    await expect(mailboxEmpty).toBeVisible({ timeout: 20000 });

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("editor skenario satu halaman mengubah kasus, arah balasan, dan kunci jawaban", async ({
    page,
  }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("button", { name: `Ubah ${COMPANY_SCENARIO.title}` })
      .click({ timeout: 20000 });

    // Satu halaman: tiga bagian bernomor tampil bersamaan, tanpa langkah "Lanjut".
    await expect(
      dialog.getByRole("heading", { name: "Ubah skenario" }),
    ).toBeVisible();
    for (const section of ["Kasus", "Arah balasan", "Kunci jawaban"]) {
      await expect(dialog.getByRole("region", { name: section })).toBeVisible();
    }
    await expect(dialog.getByRole("button", { name: "Lanjut" })).toHaveCount(0);

    const title = dialog.getByLabel(/^Judul skenario/);
    await expect(title).toHaveValue(COMPANY_SCENARIO.title);
    await title.fill("Pinjaman lunas tetapi masih ditelepon penagih");

    const direction = dialog.getByRole("radiogroup", { name: "Arah balasan" });
    await expect(
      direction.getByRole("radio", { name: /Hanya tembusan ke OJK/ }),
    ).toBeChecked();
    await direction
      .getByRole("radio", { name: /Tembusan, tetapi meminta bantuan OJK/ })
      .check();
    // Petunjuk kunci jawaban mengikuti arah yang dipilih.
    const answer = dialog.getByRole("region", { name: "Kunci jawaban" });
    await expect(answer).toContainText("bukan sekadar ucapan terima kasih");
    await answer
      .getByRole("textbox", { name: "Kunci jawaban" })
      .fill("Minta bukti pelunasan dan jelaskan tindak lanjut OJK.");

    const saveRequest = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/v1/pdkt/settings",
    );
    // Satu kali simpan: editor langsung mengirim ke server.
    await dialog.getByRole("button", { name: "Simpan skenario" }).click();
    const saved = (await saveRequest).postDataJSON() as {
      settings: { scenarios: Array<Record<string, unknown>> };
    };
    expect(
      saved.settings.scenarios.find((item) => item.id === COMPANY_SCENARIO.id),
    ).toMatchObject({
      title: "Pinjaman lunas tetapi masih ditelepon penagih",
      primaryRecipientType: "reported_company",
      ojkRequestInBody: true,
      expectedAnswer: "Minta bukti pelunasan dan jelaskan tindak lanjut OJK.",
    });
    const row = dialog.getByRole("listitem").filter({
      hasText: "Pinjaman lunas tetapi masih ditelepon penagih",
    });
    await expect(row).toContainText("Tembusan, tetapi meminta bantuan OJK");
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("skenario baru divalidasi dan bisa memakai email tulisan sendiri", async ({
    page,
  }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("button", { name: "Skenario baru" })
      .click({ timeout: 20000 });
    await expect(
      dialog.getByRole("heading", { name: "Skenario baru" }),
    ).toBeVisible();

    // Kosong: tidak tersimpan, pesan muncul, fokus ke isian pertama yang salah.
    await dialog.getByRole("button", { name: "Simpan skenario" }).click();
    await expect(dialog.getByText("Judul skenario wajib diisi.")).toBeVisible();
    await expect(dialog.getByLabel(/^Judul skenario/)).toBeFocused();

    await dialog
      .getByLabel(/^Judul skenario/)
      .fill("Klaim ditolak tanpa alasan");
    // Esc menutup daftar pilihan saja, bukan editornya.
    const category = dialog.getByRole("combobox", { name: "Kategori" });
    await category.click();
    await expect(page.getByRole("option", { name: "Asuransi" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
    await expect(dialog.getByLabel(/^Judul skenario/)).toHaveValue(
      "Klaim ditolak tanpa alasan",
    );
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await category.click();
    await page.getByRole("option", { name: "Asuransi" }).click();
    const mode = dialog.getByRole("radiogroup", {
      name: "Isi email dibuat oleh",
    });
    await mode
      .getByRole("radio", { name: "Ditulis sendiri (email tetap)" })
      .click();
    // Mode tulis sendiri mengganti ringkasan dengan isi email.
    await expect(dialog.getByLabel(/^Ringkasan masalah/)).toHaveCount(0);
    await dialog
      .getByRole("textbox", { name: /^Subjek email/ })
      .fill("Klaim saya ditolak");
    await dialog
      .getByRole("textbox", { name: /^Isi email/ })
      .fill("Selamat siang, klaim mobil saya ditolak tanpa penjelasan.");

    await dialog.getByRole("button", { name: "Simpan skenario" }).click();
    const row = dialog.getByRole("listitem").filter({
      hasText: "Klaim ditolak tanpa alasan",
    });
    await expect(row).toContainText("Asuransi");
    await expect(row).toContainText("Email tetap");
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("skenario dihapus dari editor setelah konfirmasi", async ({ page }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("button", { name: `Ubah ${OJK_SCENARIO.title}` })
      .click({ timeout: 20000 });
    page.on("dialog", () => {
      throw new Error("window.confirm tidak boleh dipakai");
    });
    await dialog.getByRole("button", { name: "Hapus skenario" }).click();
    const confirmDelete = page.getByRole("dialog", {
      name: "Hapus skenario ini?",
    });
    await expect(confirmDelete).toBeVisible();
    await expect(confirmDelete).toContainText(
      "Skenario langsung dihapus dan tidak bisa dikembalikan.",
    );
    const saveRequest = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/v1/pdkt/settings",
    );
    await confirmDelete.getByRole("button", { name: "Hapus skenario" }).click();
    await expect(confirmDelete).toHaveCount(0);
    const saved = (await saveRequest).postDataJSON() as {
      settings: { scenarios: Array<{ id: string }> };
    };
    expect(saved.settings.scenarios.map((item) => item.id)).toEqual([
      COMPANY_SCENARIO.id,
    ]);

    await expect(
      dialog.getByRole("heading", { name: "Skenario", exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("listitem").filter({ hasText: OJK_SCENARIO.title }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("listitem").filter({ hasText: COMPANY_SCENARIO.title }),
    ).toBeVisible();
    expectHermetic(audit);
  });
});

test.describe("PDKT pilihan model AI (hermetic)", () => {
  test.beforeAll(() => assertLocalDevOnlyTarget(APP_ORIGIN));

  test("Model terbaru tampil dulu; Flash Lite lama tetap Flash Lite", { tag: "@hp" }, async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/pdkt/settings",
          body: {
            success: true,
            data: { ...SAVED_SETTINGS, selectedModel: "gemini-3.1-flash-lite" },
          },
          headers: { "x-settings-version": "absent" },
        },
        ...pdktMocks([]).filter(
          (mock) => mock.path !== "/api/v1/pdkt/settings",
        ),
      ],
    });
    await waitForMockedApi(audit, ["GET /api/v1/pdkt/settings"]);
    await page
      .getByRole("navigation", { name: "Menu PDKT" })
      .getByRole("button", { name: /^Pengaturan/ })
      .click();
    const dialog = page.getByRole("dialog", { name: "Pengaturan PDKT" });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await dialog.getByRole("tab", { name: /^AI & gambar/ }).click();
    const model = dialog.getByRole("combobox", { name: "Model AI" });
    await expect(model).toHaveText(/^Gemini 3\.5 Flash Lite/);
    await model.click();
    const options = page.getByRole("option");
    await expect(options).toHaveText([
      /^Gemini Helium/,
      /^GPT 6 Luna \(OpenAI\)/,
      /^GPT 6\.1 Terra/,
      /^Gemini 4 Neon/,
      /^Claude Sonnet 5\.5/,
      /^Claude Opus 5\.5/,
      /^GPT 6 Luna/,
      /^DeepSeek V4\.1 Flash/,
      /^Gemini 3\.8 Flash/,
      /^Gemini 3\.5 Flash Lite/,
    ]);
    await expect(options.filter({ hasText: "(bawaan)" })).toHaveCount(1);
    await expect(
      options.filter({ hasText: "Gemini 3.5 Flash Lite" }),
    ).toHaveAttribute("aria-selected", "true");
    expectHermetic(audit);
  });
});
