/**
 * Pengaturan KETIK dan Telefun memakai susunan yang sama dengan PDKT
 * (hermetic): simpan sekali dari editor, karakter dan identitas dalam satu
 * tab, dropdown design system, dan tampilan HP.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { KetikAppSettings } from "@trainers/types";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  INACTIVE_SCENARIO,
  SCRIPTED_SCENARIO,
  SETTINGS_FOR_DIALOG,
  openKetikSettings,
} from "./helpers/ketikFlowHarness";
import { settleFiniteAnimations } from "./helpers/settleAnimations";
import { telefunMocks } from "./helpers/telefunFixtures";

async function openTelefunSettings(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/telefun",
    waitForUrl: /\/telefun/,
    apiMocks: [
      ...telefunMocks([]),
      {
        method: "PUT",
        path: "/api/v1/telefun/settings",
        body: { success: true, data: null },
      },
    ],
  });
  await page
    .getByRole("navigation", { name: "Menu Telefun" })
    .getByRole("button", { name: /^Pengaturan/ })
    .click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Pengaturan Telefun" });
  await expect(dialog).toBeVisible();
  return { audit, dialog };
}

/** Jalankan aksi dan kembalikan isi PUT ke alamat itu. */
async function putBy<T>(page: Page, path: string, action: () => Promise<void>) {
  const request = page.waitForRequest(
    (item) =>
      item.method() === "PUT" &&
      new URL(item.url()).pathname === `/api/v1/${path}`,
  );
  await action();
  return (await request).postDataJSON() as T;
}

const button = (scope: Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

async function pick(page: Page, dropdown: Locator, option: string | RegExp) {
  await dropdown.click();
  await page.getByRole("option", { name: option }).click();
}

test.describe("Pengaturan KETIK dan Telefun seragam dengan PDKT", () => {
  test.beforeAll(() => assertLocalDevOnlyTarget(APP_ORIGIN));

  test("KETIK: simpan skenario tidak mengirim perubahan lain yang belum disimpan", async ({
    page,
  }) => {
    const { audit, dialog } = await openKetikSettings(page);
    await dialog
      .getByRole("switch", { name: `Aktifkan ${INACTIVE_SCENARIO.title}` })
      .click();
    await button(dialog, `Ubah ${SCRIPTED_SCENARIO.title}`).click();
    // Editor memakai seluruh dialog dan punya nama sendiri.
    const editor = page.getByRole("dialog", { name: "Ubah skenario" });
    await editor.getByLabel(/^Judul skenario/).fill("Judul baru");
    const first = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      button(editor, "Simpan skenario").click(),
    );
    expect(first.scenarios[0].title).toBe("Judul baru");
    expect(first.scenarios[1].isActive).toBe(false);

    await expect(page.getByText("Skenario tersimpan.")).toBeVisible();
    await expect(dialog.getByText("Belum disimpan")).toBeVisible();
    const second = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      button(dialog, "Simpan").click(),
    );
    expect(second.scenarios[0].title).toBe("Judul baru");
    expect(second.scenarios[1].isActive).toBe(true);
    await expect(dialog).toHaveCount(0);
    expectHermetic(audit);
  });

  test("KETIK: karakter dan identitas ada di satu tab, identitas acak menampilkan contoh", async ({
    page,
  }) => {
    const { audit, dialog } = await openKetikSettings(page);
    await dialog.getByRole("tab", { name: /^Konsumen/ }).click();
    const example = dialog.getByRole("region", {
      name: "Contoh identitas acak",
    });
    await expect(example).toBeVisible();
    await expect(dialog.getByLabel(/^Nama konsumen/)).toHaveCount(0);

    const mode = dialog.getByRole("combobox", { name: "Identitas konsumen" });
    await pick(page, mode, "Tentukan sendiri");
    await expect(example).toHaveCount(0);
    await dialog.getByLabel(/^Nama konsumen/).fill("Agus");
    await dialog.getByLabel(/^Nama agen/).fill("Rina");
    await pick(page, mode, "Acak tiap sesi");
    const saved = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      button(dialog, "Simpan").click(),
    );
    // Nama agen bukan identitas konsumen, jadi tidak ikut dikosongkan.
    expect(saved.identitySettings).toMatchObject({
      displayName: "",
      signatureName: "Rina",
    });
    expectHermetic(audit);
  });

  test("KETIK: template pribadi disimpan dan dihapus langsung, kata kunci standar ditolak", async ({
    page,
  }) => {
    const { audit, dialog } = await openKetikSettings(page);
    await dialog.getByRole("tab", { name: /^Template/ }).click();
    await button(dialog, "Template pribadi baru").click();
    const editor = page.getByRole("dialog", { name: "Template pribadi baru" });
    const keyword = editor.getByLabel(/^Kata kunci/);
    await keyword.fill("selesai");
    await editor.getByLabel(/^Isi template/).fill("Halo Kak.");
    await button(editor, "Simpan template").click();
    await expect(
      page.getByText(/sudah dipakai template standar/),
    ).toBeVisible();

    await keyword.fill("Salam Pagi");
    const added = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      button(editor, "Simpan template").click(),
    );
    expect(added.personalQuickTemplates).toEqual([
      expect.objectContaining({ keyword: "salam-pagi", content: "Halo Kak." }),
    ]);
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);

    await button(dialog, "Ubah template salam-pagi").click();
    await page.getByRole("button", { name: "Hapus template" }).click();
    const removed = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      page
        .getByRole("dialog", { name: "Hapus template ini?" })
        .getByRole("button", { name: "Hapus template" })
        .click(),
    );
    expect(removed.personalQuickTemplates).toEqual([]);
    expect(removed.globalQuickTemplates).toEqual(
      SETTINGS_FOR_DIALOG.quickTemplates,
    );
    expectHermetic(audit);
  });

  test("KETIK: durasi kustom dan tempo tersimpan", async ({ page }) => {
    const { audit, dialog } = await openKetikSettings(page);
    await dialog.getByRole("tab", { name: /^Sesi & AI/ }).click();
    await dialog.getByRole("radio", { name: "Kustom" }).check();
    const minutes = dialog.getByLabel(/^Durasi kustom/);
    await expect(minutes).toHaveValue("5");
    await minutes.fill("90");
    await expect(
      dialog.getByText("Durasi maksimal adalah 60 menit"),
    ).toBeVisible();
    await minutes.fill("25");
    await dialog.getByRole("radio", { name: /^Cepat/ }).check();
    await expect(dialog.getByRole("tab", { name: /^Sesi & AI/ })).toContainText(
      "25 menit",
    );
    const saved = await putBy<KetikAppSettings>(page, "ketik/settings", () =>
      button(dialog, "Simpan").click(),
    );
    expect(saved).toMatchObject({
      simulationDuration: 25,
      responsePacingMode: "training_fast",
    });
    expectHermetic(audit);
  });

  test("Telefun: durasi kustom paling lama 15 menit", async ({ page }) => {
    const { audit, dialog } = await openTelefunSettings(page);
    await dialog.getByRole("tab", { name: /^Sesi & AI/ }).click();
    await dialog.getByRole("radio", { name: "Kustom" }).check();
    const minutes = dialog.getByLabel("Durasi kustom (1–15 menit)");
    await minutes.fill("16");
    await expect(
      dialog.getByText("Durasi maksimal adalah 15 menit"),
    ).toBeVisible();
    await minutes.fill("12");
    const saved = await putBy<{ maxCallDuration: number }>(
      page,
      "telefun/settings",
      () => button(dialog, "Simpan").click(),
    );
    expect(saved.maxCallDuration).toBe(12);
    expectHermetic(audit);
  });

  test("Telefun: skenario dan karakter disimpan langsung dari editornya", async ({
    page,
  }) => {
    type Saved = {
      scenarios: Array<{ title: string; category: string; script: string }>;
      consumerTypes: Array<{ name: string; difficulty: string }>;
    };
    const { audit, dialog } = await openTelefunSettings(page);
    await button(dialog, "Skenario baru").click();
    const editor = page.getByRole("dialog", { name: "Skenario baru" });
    await editor.getByLabel(/^Judul skenario/).fill("Tagihan ganda");
    await editor.getByLabel(/^Deskripsi skenario/).fill("Ditagih dua kali.");
    await expect(button(editor, "Simpan skenario")).toBeDisabled();
    await pick(
      page,
      editor.getByRole("combobox", { name: "Kategori" }),
      "+ Kategori baru",
    );
    await editor.getByLabel(/^Kategori/).fill("Tagihan");
    await editor.getByRole("switch", { name: "Ikuti skrip" }).click();
    await editor.getByLabel(/^Alur panggilan/).fill("Awal: marah.");
    const withScenario = await putBy<Saved>(page, "telefun/settings", () =>
      button(editor, "Simpan skenario").click(),
    );
    await expect(
      dialog.getByRole("status").filter({ hasText: "Skenario tersimpan." }),
    ).toBeVisible();
    await button(dialog, "Tutup pengaturan").click({ trial: true });
    expect(withScenario.scenarios.at(-1)).toMatchObject({
      title: "Tagihan ganda",
      category: "Tagihan",
      script: "Awal: marah.",
    });

    await dialog.getByRole("tab", { name: /^Konsumen/ }).click();
    await button(dialog, "Karakter baru").click();
    const character = page.getByRole("dialog", { name: "Karakter baru" });
    await character.getByLabel(/^Nama karakter/).fill("Penuntut");
    await character.getByLabel(/^Deskripsi karakter/).fill("Tidak sabar.");
    await pick(
      page,
      character.getByRole("combobox", { name: "Tingkat kesulitan" }),
      /^Sulit/,
    );
    const withCharacter = await putBy<Saved>(page, "telefun/settings", () =>
      button(character, "Simpan karakter").click(),
    );
    expect(withCharacter.consumerTypes.at(-1)).toMatchObject({
      name: "Penuntut",
      difficulty: "Hard",
    });
    await expect(
      dialog.getByRole("radio", { name: /^Penuntut/ }),
    ).toBeVisible();
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("Telefun: suara mengikuti jenis kelamin, identitas acak tidak mengubahnya", async ({
    page,
  }) => {
    const { audit, dialog } = await openTelefunSettings(page);
    await dialog.getByRole("tab", { name: /^Konsumen/ }).click();
    const gender = dialog.getByRole("combobox", { name: "Jenis kelamin" });
    const voice = dialog.getByRole("combobox", { name: "Suara", exact: true });
    await pick(page, gender, "Perempuan");
    await pick(page, voice, "Kore");
    await pick(page, gender, "Laki-laki");
    await expect(voice).toContainText("Acak sesuai jenis kelamin");
    await voice.click();
    await expect(page.getByRole("option", { name: "Kore" })).toHaveCount(0);
    await page.getByRole("option", { name: "Fenrir" }).click();

    const mode = dialog.getByRole("combobox", { name: "Identitas konsumen" });
    await pick(page, mode, "Tentukan sendiri");
    await dialog.getByLabel(/^Kota asal/).fill("Bandung");
    const saved = await putBy<{ identitySettings: object }>(
      page,
      "telefun/settings",
      () => button(dialog, "Simpan").click(),
    );
    expect(saved.identitySettings).toMatchObject({
      gender: "male",
      voiceName: "Fenrir",
      city: "Bandung",
      displayName: "",
    });
    expectHermetic(audit);
  });

  for (const [module, open, tabCount] of [
    ["KETIK", openKetikSettings, 4],
    ["Telefun", openTelefunSettings, 3],
  ] as const) {
    test(
      `HP: ukuran kontrol dan isian ${module}`,
      { tag: "@hp" },
      async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const { dialog, audit } = await open(page);
        const touch = await page.evaluate(
          () => matchMedia("(any-pointer: coarse)").matches,
        );
        const checkFont = async (field: Locator) => {
          await expect(field).toBeVisible();
          if (touch) {
            expect
              .soft(await field.evaluate((el) => getComputedStyle(el).fontSize))
              .toBe("16px");
          }
        };
        await checkFont(
          dialog.getByRole("searchbox", { name: "Cari skenario" }),
        );
        await dialog.getByRole("tab", { name: /^Sesi & AI/ }).click();
        await dialog.getByRole("radio", { name: "Kustom" }).check();
        await checkFont(dialog.getByLabel(/^Durasi kustom/));
        await dialog.getByRole("tab", { name: /^Skenario/ }).click();
        const more = button(dialog, "Tindakan lainnya");
        await more.click();
        const reset = page.getByRole("menuitem", { name: "Pulihkan bawaan" });
        await expect(reset).toBeVisible();
        // Menu membesar saat dibuka; ukur setelah animasinya selesai.
        await settleFiniteAnimations(page);
        for (const control of [more, reset]) {
          const box = await control.boundingBox();
          expect.soft(box!.width).toBeGreaterThanOrEqual(44);
          expect.soft(box!.height).toBeGreaterThanOrEqual(44);
        }
        await page.keyboard.press("Escape");
        await button(dialog, "Skenario baru").click();
        const editor = page.getByRole("dialog", { name: "Skenario baru" });
        await expect(editor).toBeVisible();
        await settleFiniteAnimations(page);
        for (const field of [
          editor.locator("input").first(),
          editor.locator("textarea").first(),
        ]) {
          await checkFont(field);
          expect
            .soft(
              await field.evaluate((el) => el.getBoundingClientRect().height),
            )
            .toBeGreaterThanOrEqual(44);
        }
        expectHermetic(audit);
      },
    );

    test(
      `HP: semua tab ${module} muat dan dropdown tampil di dalam layar`,
      { tag: "@hp" },
      async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const { audit, dialog } = await open(page);
        const tabs = dialog.getByRole("tab");
        await expect(tabs).toHaveCount(tabCount);
        const height = () =>
          dialog.evaluate((node) => (node as HTMLElement).offsetHeight);
        const fullHeight = await height();
        // Tunggu animasi buka selesai sebelum mengukur.
        await expect
          .poll(async () => (await dialog.boundingBox())!.height)
          .toBe(fullHeight);
        const frame = (await dialog.boundingBox())!;
        for (const tab of await tabs.all()) {
          const box = (await tab.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(frame.x);
          expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
          // Nama tab tidak terpotong.
          expect(
            await tab
              .locator("span")
              .first()
              .evaluate((node) => node.scrollWidth - node.clientWidth),
          ).toBeLessThanOrEqual(0);
          await tab.click();
          const panel = dialog.getByRole("tabpanel");
          // Panel lama masih ada sampai animasi pindah tab selesai.
          await expect(panel).toHaveCount(1);
          expect(
            await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
          ).toBeLessThanOrEqual(0);
          // Tinggi dialog tetap saat berpindah tab.
          expect(await height()).toBe(fullHeight);

          const dropdown = panel.getByRole("combobox").first();
          if ((await dropdown.count()) === 0) continue;
          await dropdown.scrollIntoViewIfNeeded();
          await dropdown.click();
          const list = page.locator('[data-slot="select-content"]:visible');
          await expect(list).toBeVisible();
          await expect
            .poll(async () => {
              const listBox = (await list.boundingBox())!;
              return listBox.x >= 0 && listBox.x + listBox.width <= 390;
            })
            .toBe(true);
          await page.keyboard.press("Escape");
          await expect(list).toHaveCount(0);
        }
        expectHermetic(audit);
      },
    );
  }
});

test(
  "KETIK 320 px: empat tab utuh, keyboard dan aksi sekunder",
  { tag: "@hp" },
  async ({ page }) => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
    await page.setViewportSize({ width: 320, height: 640 });
    const { dialog, audit } = await openKetikSettings(page);
    const tabs = dialog.getByRole("tab");
    const list = dialog.getByRole("tablist");
    await expect
      .poll(() => list.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBe(0);
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await dialog.getByRole("button", { name: "Tindakan lainnya" }).click();
    await page.getByText("Pulihkan bawaan", { exact: true }).click();
    await expect(page.getByText("Pulihkan pengaturan bawaan?")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 850 });
    await expect(list).toHaveAttribute("aria-orientation", "vertical");
    await tabs.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(tabs.nth(1)).toBeFocused();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(list).not.toHaveAttribute("aria-orientation", "vertical");
    expectHermetic(audit);
  },
);

test("KETIK: unggah gambar skenario bisa difokus dengan keyboard", async ({
  page,
}, info) => {
  await assertLocalDevOnlyTarget(APP_ORIGIN);
  const { audit, dialog } = await openKetikSettings(page);
  await button(dialog, "Skenario baru").click();
  const editor = page.getByRole("dialog", { name: "Skenario baru" });
  await editor.getByRole("switch", { name: /Ikuti skrip/ }).focus();
  await page.keyboard.press("Tab");
  const upload = editor.getByLabel(/Pilih gambar untuk dilampirkan/);
  await expect(upload).toBeFocused();
  await expect(
    editor.locator("label").filter({ hasText: "Pilih gambar untuk dilampirkan" }),
  ).toHaveCSS("outline-style", "solid");
  await page.screenshot({ path: info.outputPath("unggah-fokus.png") });
  expectHermetic(audit);
});
