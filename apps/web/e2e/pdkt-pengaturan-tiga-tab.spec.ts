/**
 * PDKT Pengaturan tiga tab (hermetic): simpan sekali dari editor, identitas
 * yang hanya tampil bila ditentukan sendiri, dropdown design system, dan HP.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { APP_ORIGIN, expectHermetic } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  COMPANY_SCENARIO,
  OJK_SCENARIO,
  SAVED_SETTINGS,
  openScenarioSettings,
  openWorkspace,
  pdktMocks,
} from "./helpers/pdktFlowHarness";
import { settleFiniteAnimations } from "./helpers/settleAnimations";

interface SavedSettings {
  scenarios: Array<Record<string, unknown> & { id: string }>;
  consumerTypes: Array<Record<string, unknown> & { name: string }>;
  writingStyleMode: string;
  enableImageGeneration: boolean;
  customIdentity: Record<string, string>;
}

/** Jalankan aksi dan kembalikan pengaturan yang dikirim ke server. */
async function savedBy(page: Page, action: () => Promise<void>) {
  const request = page.waitForRequest(
    (item) =>
      item.method() === "POST" &&
      new URL(item.url()).pathname === "/api/v1/pdkt/settings",
  );
  await action();
  return ((await request).postDataJSON() as { settings: SavedSettings })
    .settings;
}

const saveButton = (dialog: Locator) =>
  dialog.getByRole("button", { name: "Simpan", exact: true });

test.describe("PDKT Pengaturan tiga tab (hermetic)", () => {
  test.beforeAll(() => assertLocalDevOnlyTarget(APP_ORIGIN));

  test("simpan skenario tidak mengirim atau menghapus perubahan lain yang belum disimpan", async ({
    page,
  }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("switch", { name: `Nonaktifkan ${OJK_SCENARIO.title}` })
      .click({ timeout: 20000 });
    await dialog.getByRole("tab", { name: /^Konsumen/ }).click();
    await dialog.getByRole("radio", { name: /^Realistis/ }).check();
    await dialog.getByRole("tab", { name: /^Skenario/ }).click();

    await dialog
      .getByRole("button", { name: `Ubah ${COMPANY_SCENARIO.title}` })
      .click();
    await dialog.getByLabel(/^Judul skenario/).fill("Judul baru");
    const first = await savedBy(page, () =>
      dialog.getByRole("button", { name: "Simpan skenario" }).click(),
    );
    expect(first.scenarios.map((item) => [item.title, item.isActive])).toEqual([
      ["Judul baru", true],
      [OJK_SCENARIO.title, true],
    ]);
    expect(first.writingStyleMode).toBe(SAVED_SETTINGS.writingStyleMode);

    // Kembali ke daftar; dua perubahan tadi masih menunggu tombol Simpan.
    await expect(page.getByText("Skenario tersimpan.")).toBeVisible();
    await expect(
      dialog.getByRole("switch", { name: `Aktifkan ${OJK_SCENARIO.title}` }),
    ).toBeVisible();
    await expect(dialog.getByText("Belum disimpan")).toBeVisible();
    const second = await savedBy(page, () => saveButton(dialog).click());
    expect(second.scenarios.map((item) => [item.title, item.isActive])).toEqual(
      [
        ["Judul baru", true],
        [OJK_SCENARIO.title, false],
      ],
    );
    expect(second.writingStyleMode).toBe("realistic");
    await expect(dialog).toHaveCount(0);
    expectHermetic(audit);
  });

  test("gagal menyimpan skenario membiarkan isian tetap terbuka", async ({
    page,
  }) => {
    const { dialog } = await openScenarioSettings(page);
    await page.route("**/api/v1/pdkt/settings", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: { code: "DATABASE_ERROR", message: "Gagal menyimpan." },
            }),
          })
        : route.fallback(),
    );
    await dialog
      .getByRole("button", { name: `Ubah ${COMPANY_SCENARIO.title}` })
      .click({ timeout: 20000 });
    await dialog.getByLabel(/^Judul skenario/).fill("Judul baru");
    await dialog.getByRole("button", { name: "Simpan skenario" }).click();
    await expect(page.locator("[data-sonner-toast]")).toBeVisible();
    await expect(dialog.getByLabel(/^Judul skenario/)).toHaveValue(
      "Judul baru",
    );
    await expect(
      dialog.getByRole("button", { name: "Simpan skenario" }),
    ).toBeEnabled();
  });

  test("karakter disimpan dan dihapus langsung dari editornya", async ({
    page,
  }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("tab", { name: /^Konsumen/ })
      .click({ timeout: 20000 });
    await dialog.getByRole("button", { name: "Karakter baru" }).click();
    await dialog.getByLabel(/^Nama karakter/).fill("Penuntut");
    await dialog.getByLabel(/^Deskripsi karakter/).fill("Tidak sabar.");
    await dialog.getByRole("combobox", { name: "Tingkat kesulitan" }).click();
    await page.getByRole("option", { name: /^Sulit/ }).click();
    const added = await savedBy(page, () =>
      dialog.getByRole("button", { name: "Simpan karakter" }).click(),
    );
    expect(added.consumerTypes).toEqual([
      expect.objectContaining({ name: "Penuntut", difficulty: "Hard" }),
    ]);

    const choice = dialog.getByRole("radio", { name: /^Penuntut/ });
    await choice.check();
    await expect(dialog.getByRole("tab", { name: /^Konsumen/ })).toContainText(
      "Penuntut, rapi",
    );

    await dialog.getByRole("button", { name: "Ubah Penuntut" }).click();
    await dialog.getByRole("button", { name: "Hapus karakter" }).click();
    const removed = await savedBy(page, () =>
      page
        .getByRole("dialog", { name: "Hapus karakter ini?" })
        .getByRole("button", { name: "Hapus karakter" })
        .click(),
    );
    expect(removed.consumerTypes).toEqual([]);
    // Pilihan yang dihapus kembali ke Acak.
    await expect(dialog.getByRole("radio", { name: /^Acak/ })).toBeChecked();
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);
    expectHermetic(audit);
  });

  test("kunci jawaban yang dikosongkan ikut terhapus", async ({ page }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    const answer = dialog.getByRole("textbox", { name: "Kunci jawaban" });
    for (const value of ["Minta bukti pelunasan.", ""]) {
      await dialog
        .getByRole("button", { name: `Ubah ${COMPANY_SCENARIO.title}` })
        .click({ timeout: 20000 });
      await answer.fill(value);
      const saved = await savedBy(page, () =>
        dialog.getByRole("button", { name: "Simpan skenario" }).click(),
      );
      expect(saved.scenarios[0].expectedAnswer ?? "").toBe(value);
    }
    expectHermetic(audit);
  });

  test("identitas hanya tampil bila ditentukan sendiri", async ({ page }) => {
    const { audit, dialog } = await openScenarioSettings(page);
    await dialog
      .getByRole("tab", { name: /^Konsumen/ })
      .click({ timeout: 20000 });
    const mode = dialog.getByRole("combobox", { name: "Identitas pengirim" });
    await expect(mode).toContainText("Acak tiap sesi");
    await expect(dialog.getByLabel(/^Nama lengkap/)).toHaveCount(0);

    await mode.click();
    await page.getByRole("option", { name: "Tentukan sendiri" }).click();
    await dialog.getByLabel(/^Nama lengkap/).fill("Ahmad Fauzi");
    await mode.click();
    await page.getByRole("option", { name: "Acak tiap sesi" }).click();
    await expect(dialog.getByText("Belum disimpan")).toHaveCount(0);

    // Kembali ke "Tentukan sendiri" memulihkan isian tadi.
    await mode.click();
    await page.getByRole("option", { name: "Tentukan sendiri" }).click();
    await expect(dialog.getByLabel(/^Nama lengkap/)).toHaveValue("Ahmad Fauzi");
    const saved = await savedBy(page, () => saveButton(dialog).click());
    expect(saved.customIdentity).toMatchObject({ senderName: "Ahmad Fauzi" });
    expectHermetic(audit);
  });

  test("di ruang kerja, daftar dropdown tidak tertutup lapisan mailbox", async ({
    page,
  }) => {
    const audit = await openWorkspace(page, pdktMocks([]));
    await page.getByRole("button", { name: "Menu lainnya" }).click();
    await page.getByRole("menuitem", { name: "Pengaturan" }).click();
    const dialog = page.getByRole("dialog", { name: "Pengaturan PDKT" });
    await dialog.getByRole("tab", { name: /^AI & gambar/ }).click();
    const model = dialog.getByRole("combobox", { name: "Model AI" });
    await model.click();
    // Klik gagal bila daftar berada di belakang ruang kerja.
    await page.getByRole("option", { name: "Gemini 4 Neon" }).click();
    await expect(model).toContainText("Gemini 4 Neon");
    expectHermetic(audit);
  });

  test(
    "HP: tiga tab muat, dropdown menempel di kolomnya, tanpa geser samping",
    { tag: "@hp" },
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const { audit, dialog } = await openScenarioSettings(page);
      await expect(dialog.getByRole("tab")).toHaveCount(3, { timeout: 20000 });
      // Dialog membesar saat dibuka; ukur setelah animasinya selesai.
      await settleFiniteAnimations(page);
      const frame = (await dialog.boundingBox())!;

      for (const name of [/^Skenario/, /^Konsumen/, /^AI & gambar/]) {
        const tab = dialog.getByRole("tab", { name });
        const box = (await tab.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(frame.x);
        expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
        await tab.click();
        const panel = dialog.getByRole("tabpanel");
        // Panel lama masih ada sampai animasi pindah tab selesai.
        await expect(panel).toHaveCount(1);
        expect(
          await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);

        const dropdown = panel.getByRole("combobox").first();
        await dropdown.scrollIntoViewIfNeeded();
        const trigger = (await dropdown.boundingBox())!;
        const arrow = (await dropdown.locator("svg").boundingBox())!;
        expect(
          trigger.x + trigger.width - (arrow.x + arrow.width),
        ).toBeGreaterThanOrEqual(10);
        await dropdown.click();
        const list = page.locator('[data-slot="select-content"]:visible');
        await expect(list).toBeVisible();
        await expect
          .poll(async () => {
            const box = (await list.boundingBox())!;
            return (
              box.x >= 0 &&
              box.x + box.width <= 390 &&
              Math.abs(box.x - trigger.x) <= 1
            );
          })
          .toBe(true);
        await page.keyboard.press("Escape");
        await expect(list).toHaveCount(0);
      }
      expectHermetic(audit);
    },
  );
});
