/**
 * Landing KETIK, Telefun, dan PDKT di HP (hermetic). Mockup disetujui Fajar
 * 2026-12-25; rencana: plans/markdown/landing-simulasi-hp.md.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  practiceQuotaMock,
} from "./helpers/hermeticShell";
import {
  FULL_HISTORY as KETIK_HISTORY,
  ketikMocks,
  reviewDetailMock,
  open as openKetik,
} from "./helpers/ketikFlowHarness";
import {
  EVALUATED_HISTORY,
  HISTORY_PAGE_SESSIONS,
  NEWER_OPEN_MAIL,
  OPEN_MAIL,
  REPLIED_MAIL,
  enterWorkspace,
  pdktMocks,
} from "./helpers/pdktFlowHarness";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import {
  FULL_HISTORY as TELEFUN_HISTORY,
  telefunMocks,
} from "./helpers/telefunFixtures";
import { open as openTelefun } from "./helpers/telefunFlowHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";

const PHONE = { width: 390, height: 844 };

/** Aturan yang sama di ketiga landing: isi langsung tampil, aksi terjangkau. */
async function expectPhoneLanding(page: Page, module: string) {
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(`^${module}`) }),
  ).toBeAttached({ timeout: 20000 });

  // Alat latihan bernama terlihat, dan tidak ada yang tersisa di header.
  const menu = page.getByRole("navigation", { name: `Menu ${module}` });
  for (const label of ["Riwayat", "Pemakaian AI", "Pengaturan"]) {
    const tool = menu.getByRole("button", { name: new RegExp(`^${label}`) });
    await expect(tool).toBeVisible();
    await expect(tool).toContainText(label.split(" ")[0]);
    expect((await tool.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(
    page
      .getByRole("banner")
      .getByRole("navigation", { name: `Menu ${module}` }),
  ).toHaveCount(0);

  // "Mulai simulasi" menempel tepat di atas tab bawah, juga setelah digulir.
  const start = page.getByRole("button", { name: /^Mulai simulasi/ });
  const tabs = page.getByRole("navigation", { name: "Navigasi utama" });
  const content = page.locator("#konten-halaman");
  for (const where of ["atas", "bawah"]) {
    if (where === "bawah")
      await content.evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect
      .poll(
        async () => {
          const button = (await start.boundingBox())!;
          return (await tabs.boundingBox())!.y - (button.y + button.height);
        },
        { message: `jarak tombol mulai ke tab bawah (${where})` },
      )
      .toBeLessThanOrEqual(16);
  }
  await content.evaluate((node) => node.scrollTo(0, 0));

  // Tidak ada geser menyamping, juga di layar tersempit.
  for (const width of [320, PHONE.width]) {
    await page.setViewportSize({ ...PHONE, width });
    await expect
      .poll(() =>
        content.evaluate((node) => node.scrollWidth - node.clientWidth),
      )
      .toBeLessThanOrEqual(0);
  }
}

async function expectExampleSheet(
  page: Page,
  tablist: string,
  /** Potongan isi contoh kedua. */
  text: string,
) {
  const trigger = page.getByRole("button", { name: "Lihat contoh telaah" });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Contoh telaah" });
  await expect(sheet).toBeVisible();
  const tabs = sheet.getByRole("tablist", { name: tablist }).getByRole("tab");
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  const body = sheet.getByText(text);
  await expect(body).toBeVisible();
  // Isi contoh memudar masuk; tangkapan layar menunggu animasinya selesai.
  await expect
    .poll(() =>
      body.evaluate((node) => {
        let opacity = 1;
        for (let el: Element | null = node; el; el = el.parentElement)
          opacity *= Number(getComputedStyle(el).opacity);
        return opacity;
      }),
    )
    .toBe(1);
  await page.screenshot({ path: test.info().outputPath("contoh.png") });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

const lowContrast = (page: Page) =>
  findLowContrastText(page.locator("#konten-halaman"), {
    selector: "p, span, strong, h2, button, th, td",
  });

async function capture(page: Page) {
  for (const theme of ["light", "dark"] as const) {
    await setDocumentTheme(page, theme);
    expect(await lowContrast(page), `kontras ${theme}`).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`${theme}.png`) });
  }
  await setDocumentTheme(page, "light");
}

test.describe("Landing simulasi di HP", { tag: "@hp" }, () => {
  test.use({ viewport: PHONE });
  test.beforeAll(() => assertLocalDevOnlyTargetAt(APP_ORIGIN));

  test("KETIK: progres, alat bernama, daftar yang bisa diketuk, dan contoh di lembar bawah", async ({
    page,
  }) => {
    const audit = await openKetik(page, "/ketik", [
      ...ketikMocks(KETIK_HISTORY),
      reviewDetailMock,
    ]);
    await expectPhoneLanding(page, "KETIK");
    await expect(page.getByText("Pahami konsumennya.")).toHaveCount(0);
    const progress = page.getByTestId("ketik-progress-summary");
    await expect(progress).toContainText("79");
    await expect(progress).toContainText("Probing (67)");
    await expect(progress).toBeInViewport();
    await expect(
      page.getByRole("region", { name: "Perlu tindak lanjut" }),
    ).toContainText("Telaah gagal");
    await expect(
      page
        .getByRole("list", { name: "Rata-rata per aspek" })
        .getByRole("listitem"),
    ).toHaveCount(5);
    await capture(page);
    await expectExampleSheet(page, "Contoh skenario", "terpotong dua kali");

    const recent = page.getByRole("region", { name: "Hasil telaah terbaru" });
    await expect(recent.getByRole("table")).toHaveCount(0);
    await recent.getByRole("button", { name: "Perbaiki dulu" }).click();
    await expect(recent).toContainText(
      "Tidak ada sesi dengan skor di bawah 75.",
    );
    await recent.getByRole("button", { name: "Semua" }).click();
    // Seluruh baris bisa diketuk, termasuk sisi skornya.
    const row = recent.getByRole("button", { name: /Tagihan Kartu Kredit/ });
    const box = (await row.boundingBox())!;
    expect(box.width).toBeGreaterThan(330);
    await row.click({ position: { x: box.width - 12, y: box.height / 2 } });
    await expect(page).toHaveURL(/sesi=ketik-reviewed-1/);
    expectHermetic(audit);
  });

  test("Telefun: skor berkoma, durasi di baris, dan contoh di lembar bawah", async ({
    page,
  }) => {
    const audit = await openTelefun(
      page,
      "/telefun",
      telefunMocks(TELEFUN_HISTORY),
    );
    await expectPhoneLanding(page, "Telefun");
    await expect(page.getByTestId("telefun-progress-summary")).toContainText(
      "Filler (5,8)",
    );
    await expect(
      page
        .getByRole("region", { name: "Hasil telaah terbaru" })
        .getByRole("button", { name: /Klaim Asuransi Ditolak/ }),
    ).toContainText(/4 mnt 12 dtk.*7,6/);
    await capture(page);
    await expectExampleSheet(page, "Contoh panggilan", "terpotong dua kali");
    expectHermetic(audit);
  });

  test("PDKT: email belum dibalas tampil lebih dulu", async ({ page }) => {
    const failed = HISTORY_PAGE_SESSIONS.find(
      (session) => session.id === "pdkt-failed-1",
    )!;
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: pdktMocks(
        [EVALUATED_HISTORY[0], failed],
        [NEWER_OPEN_MAIL, OPEN_MAIL, REPLIED_MAIL],
      ),
    });
    await expectPhoneLanding(page, "PDKT");
    await expect(page.getByTestId("pdkt-progress-summary")).toContainText(
      "Kualitas OJK (80)",
    );
    const inbox = page.getByRole("region", { name: /^Belum dibalas/ });
    const recent = page.getByRole("region", { name: "Hasil telaah terbaru" });
    expect((await inbox.boundingBox())!.y).toBeLessThan(
      (await recent.boundingBox())!.y,
    );
    await expect(
      page.getByRole("region", { name: "Perlu tindak lanjut" }),
    ).toContainText("Telaah gagal");
    await capture(page);
    await expectExampleSheet(page, "Contoh email", "premi tiga tahun");
    await inbox
      .getByRole("button", { name: new RegExp(OPEN_MAIL.list.subject) })
      .click();
    // Di HP email yang diketuk langsung terbuka penuh, tanpa daftar.
    await enterWorkspace(
      page,
      page.getByRole("button", { name: "Tulis balasan" }),
    );
    await expect(
      page.getByRole("heading", { name: OPEN_MAIL.list.subject }),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("agen baru: penjelasan singkat, contoh langsung di halaman, dan jatah di dekat tombol", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/telefun",
      auth: { role: "agent" },
      waitForUrl: /\/telefun/,
      apiMocks: [
        practiceQuotaMock({ telefun: { limit: 3, used: 0 } }),
        ...telefunMocks([]),
      ],
    });
    await expectPhoneLanding(page, "Telefun");
    await expect(
      page.getByRole("tab", { name: "Pinjol Ilegal" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Lihat contoh telaah" }),
    ).toHaveCount(0);
    const start = page.getByRole("button", { name: /^Mulai simulasi/ });
    await expect(start).toBeEnabled();
    await expect(start).toHaveAccessibleDescription(/Sisa hari ini 3 dari 3/);
    await expect(
      page.getByRole("region", { name: "Perlu tindak lanjut" }),
    ).toHaveCount(0);
    await capture(page);
    expectHermetic(audit);
  });

  test("riwayat gagal dimuat: satu pesan dengan Coba lagi, tombol mulai tetap ada", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/pdkt/history",
          status: 500,
          body: {
            success: false,
            error: { code: "DATABASE_ERROR", message: "Gagal." },
          },
        },
        ...pdktMocks([]).filter((mock) => mock.path !== "/api/v1/pdkt/history"),
      ],
    });
    await expect(page.getByText("Riwayat belum bisa dimuat.")).toHaveCount(1, {
      timeout: 20000,
    });
    const calls = () =>
      audit.mockedApi.filter((entry) => entry.includes("/pdkt/history")).length;
    const before = calls();
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect.poll(calls).toBeGreaterThan(before);
    await expect(
      page.getByRole("button", { name: /^Mulai simulasi/ }),
    ).toBeInViewport();
  });
});
