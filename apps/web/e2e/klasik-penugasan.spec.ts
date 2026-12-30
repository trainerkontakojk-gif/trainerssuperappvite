/**
 * Penugasan paket KLASIK ke peserta resmi (hermetic):
 * plans/markdown/klasik-penugasan.md. Aturan servernya diuji di
 * `klasik-assignments-api.spec.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { createKlasikApi } from "./helpers/klasikApi";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";

const BUDI = {
  id: "11111111-1111-4111-8111-111111111111",
  nama: "Budi Santoso",
  tim: "Tim SLIK",
  batch_name: "Batch 12",
};
const SITI = {
  id: "22222222-2222-4222-8222-222222222222",
  nama: "Siti Aminah",
  tim: "Tim SLIK",
  batch_name: "Batch 13",
};

// Jam di kolom tanggal mengikuti zona waktu browser.
test.use({ timezoneId: "Asia/Jakarta" });

async function openKlasik(page: Page) {
  const api = createKlasikApi();
  const audit = await openHermeticShell(page, {
    path: "/klasik",
    auth: { role: "admin" },
    apiMocks: [
      {
        method: "GET",
        path: "/api/v1/simulation-assignments/participants",
        body: { success: true, data: [BUDI, SITI] },
      },
      {
        method: "GET",
        path: "/api/v1/profiler/peserta/options",
        body: { success: true, data: [BUDI] },
      },
    ],
    beforeNavigate: (target) => api.install(target),
  });
  return { api, audit };
}
async function startAsBudi(page: Page) {
  await page
    .getByRole("button", { name: "Mulai simulasi" })
    .click({ timeout: 20000 });
  const picker = page.getByRole("dialog", { name: "Mulai simulasi" });
  await picker.getByRole("radio", { name: /Peserta resmi/ }).check();
  await picker.getByLabel("Cari peserta (min. 2 huruf)").fill("Budi");
  await picker.getByRole("button", { name: /Budi Santoso/ }).click();
  return {
    picker,
    mode: (name: RegExp) => picker.getByRole("radio", { name }),
    go: picker.getByRole("button", { name: "Mulai", exact: true }),
  };
}

test.describe("Penugasan KLASIK (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTargetAt(APP_ORIGIN);
  });

  test(
    "trainer menugaskan satu paket, menggantinya, lalu melepasnya",
    { tag: "@hp" },
    async ({ page }, info) => {
      const { api, audit } = await openKlasik(page);
      api.assign([BUDI.id], "Dasar verifikasi");
      await page
        .getByRole("button", { name: "Penugasan", exact: true })
        .click({ timeout: 20000 });
      const dialog = page.getByRole("dialog", { name: "Penugasan KLASIK" });
      const people = dialog.getByRole("list", { name: "Peserta" });
      const packs = dialog.getByRole("list", { name: "Paket kasus" });
      await expect(people.getByRole("listitem").first()).toContainText(
        "Dasar verifikasi",
      );
      await expect(people.getByRole("listitem").nth(1)).toContainText(
        "Belum ada",
      );

      // Paket yang sudah ditugaskan langsung terpilih, dan hanya satu.
      await people.getByRole("checkbox", { name: /Budi Santoso/ }).check();
      const basic = packs.getByRole("radio", { name: /Dasar verifikasi/ });
      await expect(basic).toBeChecked();
      await people.getByRole("checkbox", { name: /Siti Aminah/ }).check();
      await packs.getByRole("radio", { name: /Lengkap semua jenis/ }).check();
      await expect(basic).not.toBeChecked();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: info.outputPath("penugasan.png") });

      api.failNext("PUT /assignments", 500, "Penugasan belum tersimpan.");
      const save = dialog.getByRole("button", {
        name: "Tugaskan ke 2 peserta",
      });
      await save.click();
      await expect(dialog.getByRole("alert")).toHaveText(
        "Penugasan belum tersimpan.",
      );
      await save.click();
      await expect(dialog.getByRole("status")).toHaveText(
        "Penugasan tersimpan.",
      );
      for (const row of [0, 1])
        await expect(people.getByRole("listitem").nth(row)).toContainText(
          "Lengkap semua jenis",
        );

      await dialog.getByRole("button", { name: "Lepas penugasan" }).click();
      await page
        .getByRole("dialog", { name: "Lepas penugasan 2 peserta?" })
        .getByRole("button", { name: "Lepas penugasan" })
        .click();
      await expect(dialog.getByRole("status")).toHaveText("Penugasan dilepas.");
      await expect(people.getByRole("listitem").first()).toContainText(
        "Belum ada",
      );
      expectHermetic(audit);
    },
  );

  test(
    "tanpa penugasan hanya Verifikasi saja yang menunggu",
    { tag: "@hp" },
    async ({ page }, info) => {
      const { audit } = await openKlasik(page);
      const { picker, mode, go } = await startAsBudi(page);
      await expect(picker.getByRole("status")).toContainText(
        "Belum ada paket untuk peserta ini",
      );
      await expect(go).toBeEnabled();
      await mode(/Verifikasi saja/).check();
      await expect(go).toBeDisabled();
      await page.screenshot({ path: info.outputPath("belum.png") });
      // Diri sendiri tetap bisa mencoba paket pertama.
      await mode(/Diri sendiri/).check();
      await expect(picker).toContainText("Dasar verifikasi, 3 kasus");
      await expect(go).toBeEnabled();
      await mode(/Peserta resmi/).check();
      await picker.getByLabel("Cari peserta (min. 2 huruf)").fill("Budi");
      await picker.getByRole("button", { name: /Budi Santoso/ }).click();
      await mode(/Walk-in saja/).check();
      await go.click();
      await expect(page).toHaveURL(/tahap=walk-in/);
      expectHermetic(audit);
    },
  );

  test("peserta yang ditugaskan memakai paketnya, dan alur lengkap tetap bisa", async ({
    page,
  }, info) => {
    const { api, audit } = await openKlasik(page);
    api.assign([BUDI.id], "Lengkap semua jenis");
    const { picker, mode, go } = await startAsBudi(page);
    await expect(picker.getByRole("status")).toContainText(
      "Paket sudah disiapkan trainer",
    );
    // Nama paket tidak dibocorkan ke peserta.
    await expect(picker).not.toContainText("Lengkap semua jenis");
    await expect(mode(/Walk-in lalu verifikasi/)).toBeChecked();
    await expect(go).toBeEnabled();
    await page.screenshot({ path: info.outputPath("siap.png") });
    await mode(/Verifikasi saja/).check();
    await go.click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Layanan Online" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pilih / })).toHaveCount(6);

    await page.getByRole("button", { name: "Selesai latihan" }).click();
    const again = await startAsBudi(page);
    await expect(again.go).toBeEnabled();
    await again.go.click();
    await expect(page).toHaveURL(/tahap=alur&paket=/);
    expectHermetic(audit);
  });

  test("petugas dan tanggal verifikasi mengikuti saat simulasi dimulai", async ({
    page,
  }, info) => {
    await page.clock.setFixedTime(new Date("2026-12-30T09:00:00+07:00"));
    const { api, audit } = await openKlasik(page);
    api.assign([BUDI.id], "Lengkap semua jenis");
    const { mode, go } = await startAsBudi(page);
    await mode(/Verifikasi saja/).check();
    await go.click();
    const row = page.getByRole("row").filter({ hasText: "Bagas Nugroho" });
    const expectStarted = async () => {
      await expect(row.getByRole("cell").nth(8)).toHaveText("Budi Santoso");
      await expect(row.getByRole("cell").nth(9)).toContainText("30 Des 2026");
      await expect(row.getByRole("cell").nth(9)).toContainText("09.00.00");
    };
    await expectStarted();
    await page.screenshot({ path: info.outputPath("mulai.png") });

    // Muat ulang dan keputusan di hari lain tidak menggeser waktu mulai.
    await page.clock.setFixedTime(new Date("2026-12-31T10:30:00+07:00"));
    await page.reload();
    await expectStarted();
    await page.getByRole("button", { name: /^Pilih .*Bagas Nugroho/ }).click();
    await page.getByRole("button", { name: "Proses", exact: true }).click();
    await page.getByRole("button", { name: "Setuju", exact: true }).click();
    await page.getByRole("button", { name: "Ya, setujui" }).click();
    await page.getByRole("button", { name: "Kembali Ke Daftar" }).click();
    const showDone = async () => {
      await page
        .getByRole("combobox", { name: "Status Pendaftaran" })
        .selectOption("Selesai Latihan");
      await page.getByRole("button", { name: "Tampilkan" }).click();
    };
    await showDone();
    await expectStarted();
    await page.reload();
    await showDone();
    await expectStarted();
    expectHermetic(audit);
  });

  test("penugasan yang gagal diperiksa bisa dicoba lagi", async ({ page }) => {
    const { api, audit } = await openKlasik(page);
    api.assign([BUDI.id], "Dasar verifikasi");
    api.failUntilRecovered("GET /practice-package", 500, "Belum bisa dimuat.");
    const { picker, mode, go } = await startAsBudi(page);
    await mode(/Verifikasi saja/).check();
    await expect(picker.getByRole("alert")).toContainText("Belum bisa dimuat.");
    await expect(go).toBeDisabled();
    api.recover();
    await picker.getByRole("button", { name: "Coba lagi" }).click();
    await expect(go).toBeEnabled();
    expectHermetic(audit);
  });
});
