import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { createResponseGate } from "./helpers/responseGate";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Pindah halaman lebih cepat (`plans/markdown/pindah-halaman-cepat.md`).
 *
 * Kontrak:
 * - Halaman yang datanya sudah dimuat di sesi ini langsung tampil dengan data
 *   terakhir saat dibuka lagi, walau permintaan barunya belum dijawab; data
 *   baru menimpanya begitu tiba.
 * - Mengarahkan kursor ke tautan menu mengunduh kode halaman itu sebelum
 *   diklik, tanpa pindah halaman dan tanpa membaca profil atau API.
 * - Penjaga route memakai profil yang dibaca kurang dari 60 detik lalu, jadi
 *   pindah halaman tidak membaca `profiles` dari Supabase lagi.
 * Semua `/api` di-mock.
 */

const PERIODS = [
  { id: "5e771195-0000-4000-8000-000000000004", month: 3, year: 2026 },
  { id: "5e771195-0000-4000-8000-000000000003", month: 2, year: 2025 },
];
const PERIODS_AFTER = [
  { id: "5e771195-0000-4000-8000-000000000009", month: 4, year: 2026 },
  ...PERIODS,
];

const ok = (data: unknown) => ({ success: true, data });

const MOCKS: ApiMock[] = [
  { method: "GET", path: "/api/v1/sidak/periods", body: ok(PERIODS) },
  {
    method: "GET",
    path: "/api/v1/sidak/periods/usage",
    // Juga untuk periode yang baru tiba, supaya tombol hapusnya tampil.
    body: ok(
      PERIODS_AFTER.map((p) => ({
        period_id: p.id,
        temuan_count: 0,
        rule_version_count: 0,
      })),
    ),
  },
  // Halaman Parameter QA, tujuan pindah halaman: tanpa versi aturan.
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/rule-versions(\?|$)/,
    body: ok([]),
  },
  {
    method: "GET",
    path: "/api/v1/sidak/scoring-policy",
    body: ok({
      sessionSelection: "nilai_terburuk",
      source: "default",
      updatedAt: null,
      updatedByName: null,
    }),
  },
  {
    method: "GET",
    path: /^\/api\/v1\/sidak\/rule-versions\/meta(\?|$)/,
    body: ok({
      service_type: "call",
      indicator_count: 0,
      has_weight: false,
      draft_count: 0,
      published_count: 0,
    }),
  },
];

const deleteMonth = (page: Page, label: string) =>
  page.getByRole("button", { name: `Hapus ${label}`, exact: true });

const menuLink = (page: Page, name: string) =>
  page
    .getByRole("link", { name, exact: true })
    .filter({ visible: true })
    .first();

const profileReads = (audit: ShellAudit) =>
  audit.mockedAuth.filter((entry) => entry === "GET /rest/v1/profiles").length;

async function openPeriods(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/sidak/periods",
    apiMocks: MOCKS,
    auth: { role: "admin" },
  });
  await expect(
    page.getByRole("heading", { level: 1, name: "Periode QA" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(deleteMonth(page, "Maret 2026")).toBeVisible();
  return audit;
}

async function openSettings(page: Page) {
  await menuLink(page, "Parameter QA").click();
  await page.waitForURL((url) => url.pathname === "/sidak/settings");
  // Sampai halaman Parameter QA benar-benar tampil, supaya Periode QA sudah
  // dilepas dan dipasang ulang saat dibuka lagi.
  await expect(
    page.getByRole("heading", { level: 1, name: "Parameter QA" }),
  ).toBeVisible({ timeout: 20000 });
}

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

test.describe("pindah halaman lebih cepat", () => {
  test(
    "periode yang sudah dimuat langsung tampil saat halaman dibuka lagi",
    {
      tag: "@hp",
    },
    async ({ page }) => {
      const audit = await openPeriods(page);

      await openSettings(page);

      // Permintaan periode berikutnya ditahan: yang tampil harus data terakhir.
      const gate = createResponseGate();
      let heldRequests = 0;
      const apiSeen: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.pathname.startsWith("/api/")) apiSeen.push(url.pathname);
      });
      await page.route(
        (url) => url.pathname === "/api/v1/sidak/periods",
        async (route) => {
          heldRequests += 1;
          await gate.promise;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(ok(PERIODS_AFTER)),
          });
        },
      );

      try {
        await menuLink(page, "Periode QA").click();
        await page.waitForURL((url) => url.pathname === "/sidak/periods");
        await expect(deleteMonth(page, "Maret 2026")).toBeVisible({
          timeout: 3000,
        });
        // Data tetap diperbarui di belakang; bila gagal, terlihat /api apa saja.
        await expect
          .poll(() =>
            heldRequests > 0 ? "diperbarui" : `/api: ${apiSeen.join(", ")}`,
          )
          .toBe("diperbarui");
      } finally {
        gate.release();
      }

      // Data baru menimpa data lama begitu tiba.
      await expect(deleteMonth(page, "April 2026")).toBeVisible();
      expectHermetic(audit);
    },
  );

  test("hover tautan menu mengunduh kode halaman tanpa pindah halaman", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openPeriods(page);
    const profilesBefore = profileReads(audit);
    const apiBefore = audit.mockedApi.length;

    const moduleRequest = page.waitForRequest(
      (request) => /\/src\/routes\/sidak\/heatmap\.tsx/.test(request.url()),
      { timeout: 5000 },
    );
    await menuLink(page, "Heatmap").hover();
    await moduleRequest;

    expect(new URL(page.url()).pathname).toBe("/sidak/periods");
    expect(profileReads(audit), "hover tidak membaca profil").toBe(
      profilesBefore,
    );
    expect(audit.mockedApi.length, "hover tidak memanggil API").toBe(apiBefore);
    expectHermetic(audit);
  });

  test("pindah halaman tidak membaca profil lagi dalam 60 detik", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const audit = await openPeriods(page);
    const profilesBefore = profileReads(audit);

    await openSettings(page);
    await menuLink(page, "Periode QA").click();
    await page.waitForURL((url) => url.pathname === "/sidak/periods");
    await expect(deleteMonth(page, "Maret 2026")).toBeVisible();

    expect(profileReads(audit), "profil tidak dibaca ulang").toBe(
      profilesBefore,
    );
    expectHermetic(audit);
  });
});
