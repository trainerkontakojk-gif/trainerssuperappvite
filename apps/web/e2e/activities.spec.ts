import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { settleFiniteAnimations } from "./helpers/settleAnimations";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Log aktivitas (`/dashboard/activities`) — hermetic.
 *
 * Kontrak: header + tabel log, pencarian menyaring baris, dan empty state saat
 * tidak ada yang cocok. Endpoint `GET /api/v1/admin/activity-logs` membalas
 * `{ success: true, data }` (lihat `apps/api/src/routes/admin.ts`).
 */

const LOGS = [
  {
    id: "log-1",
    created_at: "2026-09-10T03:15:00.000Z",
    user_name: "Fajar Nugroho",
    action: "approve_leader_access",
    type: "APPROVAL",
    module: "sidak",
  },
  {
    id: "log-2",
    created_at: "2026-09-11T04:20:00.000Z",
    user_name: "Rina Wijaya",
    action: "delete_peserta",
    type: "DELETE",
    module: "ktp",
  },
];

const ACTIVITIES_MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/admin/activity-logs",
    body: { success: true, data: LOGS },
  },
];

const LOAD_FAILED = "Gagal memuat log aktivitas. Coba lagi beberapa saat lagi.";
const FAILED_BODY = {
  success: false,
  error: { code: "SERVER_ERROR", message: LOAD_FAILED },
};
const FAILED_MOCKS: readonly ApiMock[] = [
  { ...ACTIVITIES_MOCKS[0], status: 500, body: FAILED_BODY },
];

const SEARCH = "Cari aktor, tipe aksi, atau modul";

test.describe("Log aktivitas (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("header dan tabel log dirender dari data lokal", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: ACTIVITIES_MOCKS,
    });
    console.log("[audit]", formatAudit(audit));

    await expect(
      page.getByRole("heading", { name: "Log aktivitas" }),
    ).toBeVisible({ timeout: 20000 });

    for (const column of ["Waktu", "Aktor", "Aksi"]) {
      await expect(
        page.getByRole("columnheader", { name: column }),
      ).toBeVisible();
    }

    await expect(page.getByText("Fajar Nugroho")).toBeVisible();
    await expect(page.getByText("Rina Wijaya")).toBeVisible();

    await waitForMockedApi(audit, ["/admin/activity-logs"]);
    expectHermetic(audit);
  });

  test("kode aktivitas tampil sebagai tulisan biasa", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: [
        {
          ...ACTIVITIES_MOCKS[0],
          body: {
            success: true,
            data: [
              {
                ...LOGS[0],
                action: "upload_sidak_batch",
                type: "reset_password",
              },
              { ...LOGS[1], action: "Menghapus Temuan", type: "kode_baru" },
            ],
          },
        },
      ],
    });
    await expect(
      page.getByText("Mengunggah temuan SIDAK dari Excel"),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Menghapus Temuan")).toBeVisible();
    await expect(page.getByText(/reset_password|kode_baru/)).toHaveCount(0);
    await page.getByRole("combobox", { name: "Jenis aksi" }).click();
    await expect(
      page.getByRole("option", { name: "Atur ulang kata sandi" }),
    ).toBeVisible();
    await expect(page.getByRole("option", { name: "Kode baru" })).toBeVisible();
    await settleFiniteAnimations(page);
    await page.screenshot({ path: testInfo.outputPath("jenis.png") });
    expectHermetic(audit);
  });

  test("log bersifat append-only: tidak ada kontrol hapus", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: ACTIVITIES_MOCKS,
    });

    await expect(page.getByText("Fajar Nugroho")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByRole("button", { name: /hapus/i })).toHaveCount(0);
    expectHermetic(audit);
  });

  test("Muat ulang terkunci sampai log terbaru tampil", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: ACTIVITIES_MOCKS,
    });
    await expect(page.getByText("Fajar Nugroho")).toBeVisible({
      timeout: 20000,
    });

    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/v1/admin/activity-logs", async (route) => {
      await held;
      await route.fulfill({
        json: {
          success: true,
          data: [{ ...LOGS[0], id: "log-3", user_name: "Sari Lestari" }],
        },
      });
    });
    const reload = page.getByRole("button", { name: "Muat ulang" });
    try {
      await reload.click();
      await expect(reload).toBeDisabled();
      // Log lama tetap terbaca selama menunggu.
      await expect(page.getByText("Fajar Nugroho")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("memuat.png") });
    } finally {
      release();
    }
    await expect(page.getByText("Sari Lestari")).toBeVisible();
    await expect(reload).toBeEnabled();
    expectHermetic(audit);
  });

  test("gagal memuat pertama kali menampilkan pesan gagal, lalu Coba lagi memulihkan", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: FAILED_MOCKS,
    });
    const panel = page.getByRole("alert").filter({
      hasText: "Log aktivitas belum bisa dimuat",
    });
    await expect(panel).toBeVisible({ timeout: 20000 });
    await expect(panel).toContainText(LOAD_FAILED);
    await expect(page.getByText("Belum ada aktivitas")).toHaveCount(0);
    const retry = panel.getByRole("button", { name: "Coba lagi" });
    await settleFiniteAnimations(page);
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath("gagal.png") });

    await page.route("**/api/v1/admin/activity-logs", (route) =>
      route.fulfill({ json: { success: true, data: LOGS } }),
    );
    await retry.click();
    await expect(page.getByText("Fajar Nugroho")).toBeVisible();
    await expect(panel).toHaveCount(0);
    expectHermetic(audit);
  });

  test("muat ulang yang gagal mempertahankan log lama dan memberi tahu", { tag: "@hp" }, async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: ACTIVITIES_MOCKS,
    });
    await expect(page.getByText("Fajar Nugroho")).toBeVisible({
      timeout: 20000,
    });

    let failing = true;
    await page.route("**/api/v1/admin/activity-logs", (route) =>
      failing
        ? route.fulfill({ status: 500, json: FAILED_BODY })
        : route.fulfill({
            json: {
              success: true,
              data: [{ ...LOGS[0], id: "log-3", user_name: "Sari Lestari" }],
            },
          }),
    );
    await page.getByRole("button", { name: "Muat ulang" }).click();
    const alert = page.getByRole("alert").filter({ hasText: LOAD_FAILED });
    await expect(alert).toContainText("Yang tampil masih log sebelumnya.");
    await expect(page.getByText("Fajar Nugroho")).toBeVisible();
    await settleFiniteAnimations(page);
    await page.screenshot({ path: testInfo.outputPath("gagal-ulang.png") });

    failing = false;
    await alert.getByRole("button", { name: "Coba lagi" }).click();
    await expect(page.getByText("Sari Lestari")).toBeVisible();
    await expect(alert).toHaveCount(0);
    expectHermetic(audit);
  });

  test("pencarian menyaring baris, dan yang tidak cocok menampilkan empty state", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: ACTIVITIES_MOCKS,
    });

    const search = page.getByRole("textbox", { name: SEARCH });
    await expect(search).toBeVisible({ timeout: 20000 });

    await search.fill("Fajar");
    await expect(page.getByText("Fajar Nugroho")).toBeVisible();
    await expect(page.getByText("Rina Wijaya")).toHaveCount(0);

    // Tidak ada yang cocok → empty state, bukan tabel kosong tanpa penjelasan.
    await search.fill("tidak-ada-aktor-ini");
    await expect(page.getByText("Tidak ada aktivitas yang cocok")).toBeVisible();
    await expect(
      page.getByText("Ubah kata pencarian atau jenis aksi."),
    ).toBeVisible();

    expectHermetic(audit);
  });
});

test.describe("Log aktivitas — ekspor CSV (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("CSV berisi baris yang tersaring dan meng-escape tanda kutip", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard/activities",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/admin/activity-logs",
          body: {
            success: true,
            data: [
              ...LOGS,
              {
                id: "log-3",
                created_at: "2026-09-12T05:00:00.000Z",
                user_name: 'Andi "QA" Pratama',
                action: "update_role",
                type: "UPDATE",
                module: "admin",
              },
            ],
          },
        },
      ],
    });

    await page.getByRole("textbox", { name: SEARCH }).fill("Andi");
    await expect(page.getByText('Andi "QA" Pratama')).toBeVisible({
      timeout: 20000,
    });

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Unduh CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^log_aktivitas_\d{4}-\d{2}-\d{2}\.csv$/,
    );

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const lines = Buffer.concat(chunks).toString("utf8").trim().split("\n");

    expect(lines[0]).toBe('"Waktu","Aktor","Aksi","Tipe","Modul"');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(
      '"Andi ""QA"" Pratama","Update role","Ubah","admin"',
    );
    expectHermetic(audit);
  });
});
