import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Animasi Monitoring, Kegiatan dan Riwayat latihan (rencana
 * `plans/markdown/animasi-monitoring-kegiatan-riwayat.md`).
 *
 * Kontrak: garis bawah tab Monitoring bergeser ke tab terpilih, angka
 * ringkasan Biaya AI dan Pemakaian akun menghitung naik, baris tabel muncul
 * berurutan (40 ms, maks. 8), kartu Kegiatan muncul berurutan (50 ms) dan
 * muncul lagi saat filter berganti, foto kartu memudar masuk setelah dimuat,
 * pil cakupan Riwayat latihan bergeser ke pilihan aktif. Dengan
 * `prefers-reduced-motion: reduce` semua itu mati dan angka langsung tampil
 * di nilai akhir. Semua `/api` di-mock.
 */

const DESKTOP = { width: 1280, height: 900 };

/** Nama, jeda, dan durasi transisi animasi CSS sebuah elemen (computed). */
function motionOf(locator: Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      name: style.animationName,
      delay: style.animationDelay,
      transition: style.transitionDuration,
      transitionProperty: style.transitionProperty,
    };
  });
}

/**
 * Catat setiap teks yang pernah tampil di `selector` sejak halaman dibuka,
 * supaya angka antara saat menghitung naik bisa dibuktikan.
 */
async function recordTexts(page: Page, selector: string) {
  await page.addInitScript((sel) => {
    const seen: string[][] = [];
    (window as unknown as { __seenTexts: string[][] }).__seenTexts = seen;
    new MutationObserver(() => {
      const texts = Array.from(document.querySelectorAll(sel), (el) =>
        (el.textContent ?? "").trim(),
      );
      if (texts.length > 0) seen.push(texts);
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, selector);
}

function seenTexts(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __seenTexts: string[][] }).__seenTexts,
  );
}

// ── Monitoring ─────────────────────────────────────────────────────────

function usageRow(id: string, name: string, cost: number, calls: number) {
  return {
    user_id: id,
    user_name: name,
    user_email: `${id.slice(0, 4)}@ojk.test`,
    user_role: "agent",
    total_calls: calls,
    total_input_tokens: calls * 1_000,
    total_output_tokens: calls * 250,
    total_tokens: calls * 1_250,
    total_cost_idr: cost,
    simulation_cost_idr: cost,
    review_cost_idr: 0,
    other_cost_idr: 0,
    models: [
      {
        model_id: "gemini-3.8-flash",
        module: "ketik",
        action: "chat_response",
        action_category: "simulation",
        calls,
        input_tokens: calls * 1_000,
        output_tokens: calls * 250,
        total_tokens: calls * 1_250,
        cost_idr: cost,
      },
    ],
  };
}

/** Sepuluh pengguna, termahal dulu: total Rp 55.000, 550 panggilan. */
const USAGE_ROWS = Array.from({ length: 10 }, (_, index) =>
  usageRow(
    `${String(index + 1).padStart(8, "0")}-1111-4111-8111-111111111111`,
    `Pengguna ${index + 1}`,
    (10 - index) * 1_000,
    (10 - index) * 10,
  ),
);

const ACCOUNT_ITEMS = Array.from({ length: 3 }, (_, index) => ({
  user_id: `${String(index + 1).padStart(8, "0")}-2222-4222-8222-222222222222`,
  full_name: `Akun ${index + 1}`,
  role: "trainer",
  instance: null,
  requests: 400 * (index + 1),
  bytes_read: 5 * 1024 * 1024 * (index + 1),
  top_module: "sidak",
  last_seen_at: "2026-12-13T03:00:00.000Z",
}));

const MONITORING_MOCKS: ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/ai/monitoring/aggregation",
    body: { success: true, data: USAGE_ROWS },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/ai\/monitoring\/account-usage\?/,
    body: { success: true, data: { days: 7, items: ACCOUNT_ITEMS } },
  },
];

const SUMMARY_VALUE = '[aria-label="Ringkasan biaya"] dd';
const ACCOUNT_VALUE = '[aria-label="Ringkasan pemakaian"] dd';

async function openBiaya(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/monitoring/biaya",
    apiMocks: MONITORING_MOCKS,
  });
  await waitForMockedApi(audit, ["/ai/monitoring/aggregation"]);
  await expect(
    page.getByRole("table", { name: "Biaya per pengguna" }).locator("tbody tr"),
  ).toHaveCount(10, { timeout: 20000 });
  return audit;
}

// ── Kegiatan ───────────────────────────────────────────────────────────

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S3sAAAAASUVORK5CYII=";

function kegiatan(id: string, program: string, title: string) {
  return {
    id,
    year: 2026,
    program,
    kind: "poster",
    title,
    event_date: "2026-06-12",
    image_url: PIXEL,
    drive_url: `https://drive.google.com/drive/folders/${id}`,
    sort_order: 0,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-01T00:00:00.000Z",
  };
}

const KEGIATAN_ITEMS = [
  kegiatan("k-sobat-1", "sobat", "Pelatihan Kolaborasi Tim"),
  kegiatan("k-sobat-2", "sobat", "Kelas Empati"),
  kegiatan("k-ketik-1", "ketik", "Kelas Komunikasi"),
];

async function openKegiatan(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/kegiatan?tahun=2026",
    waitForUrl: /\/kegiatan\?tahun=2026$/,
    auth: false,
    apiMocks: [
      {
        method: "GET",
        path: "/api/public/kegiatan?tahun=2026",
        body: {
          success: true,
          data: { years: [2026], year: 2026, items: KEGIATAN_ITEMS },
        },
      },
    ],
  });
  const cards = page.locator(".kegiatan-card");
  await expect(cards).toHaveCount(3, { timeout: 20000 });
  return { audit, cards };
}

// ── Riwayat latihan ────────────────────────────────────────────────────

const STAFF_ITEMS = Array.from({ length: 3 }, (_, index) => ({
  id: `123e4567-e89b-12d3-a456-42661417400${index}`,
  scenario_title: `Latihan bersama ${index + 1}`,
  actor_name: "Rekan",
  actor_role: "trainer",
  subject_name: "Peserta A",
  score: 90,
  review_status: "completed",
}));

async function openStaffHistory(page: Page) {
  const audit = await openHermeticShell(page, {
    path: "/ketik/history?cakupan=staf",
    auth: { role: "admin" },
    apiMocks: [
      {
        method: "GET",
        path: /^\/api\/v1\/practice\/history\/ketik\?/,
        body: {
          success: true,
          data: { items: STAFF_ITEMS, page: 1, pageSize: 25, total: 3 },
        },
      },
    ],
  });
  await expect(
    page.getByRole("heading", { name: "Riwayat Admin & Trainer" }),
  ).toBeVisible({ timeout: 20000 });
  return audit;
}

test.describe("Animasi Monitoring, Kegiatan dan Riwayat latihan (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test.describe("gerak normal", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    });

    test("Monitoring: garis tab bergeser, angka Biaya AI dan Pemakaian akun menghitung naik, baris muncul berurutan", async ({
      page,
    }) => {
      await recordTexts(page, `${SUMMARY_VALUE}, ${ACCOUNT_VALUE}`);
      const audit = await openBiaya(page);

      const summary = page.locator(SUMMARY_VALUE);
      await expect(summary.nth(0)).toHaveText("Rp 55.000");
      await expect(summary.nth(4)).toHaveText("550");
      // Penilaian dan Lainnya nol: tetap "-", tidak menghitung.
      await expect(summary.nth(2)).toHaveText("-");
      const seen = await seenTexts(page);
      expect(seen.at(-1)?.[0]).toBe("Rp 55.000");
      expect(
        seen.some((texts) => texts[0] !== "Rp 55.000" && texts[0] !== ""),
      ).toBe(true);

      const rows = page
        .getByRole("table", { name: "Biaya per pengguna" })
        .locator("tbody tr");
      expect(await motionOf(rows.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      expect(await motionOf(rows.nth(1))).toMatchObject({
        name: "motion-rise",
        delay: "0.04s",
      });
      // Jeda dibatasi 8 baris supaya daftar panjang tidak menunggu.
      expect((await motionOf(rows.nth(9))).delay).toBe("0.32s");

      const tabs = page.getByRole("tablist", { name: "Bagian monitoring" });
      const indicator = tabs.locator(".tabs-indicator");
      await expect(indicator).toHaveCount(1);
      // Chrome melaporkan satu durasi untuk dua properti (sama seperti di CSS).
      expect(await motionOf(indicator)).toMatchObject({
        transition: "0.28s",
        transitionProperty: "transform, width",
      });
      const before = await indicator.boundingBox();

      await page.getByRole("tab", { name: "Pemakaian akun" }).click();
      await expect(page).toHaveURL(/\/monitoring\/pemakaian$/);
      const accounts = page.locator(ACCOUNT_VALUE);
      await expect(accounts.nth(1)).toHaveText("2.400");
      await expect(accounts.nth(2)).toHaveText("3");
      await expect
        .poll(async () => (await indicator.boundingBox())?.x)
        .toBeGreaterThan(before!.x + 40);
      const accountSeen = (await seenTexts(page))
        .filter((texts) => texts.length === 3)
        .map((texts) => texts[1]);
      expect(accountSeen.at(-1)).toBe("2.400");
      expect(accountSeen.some((text) => text !== "2.400")).toBe(true);

      const accountRows = page
        .getByRole("table", { name: "Pemakaian per akun" })
        .locator("tbody tr");
      expect(await motionOf(accountRows.nth(2))).toMatchObject({
        name: "motion-rise",
        delay: "0.08s",
      });
      expectHermetic(audit);
    });

    test("Kegiatan: kartu muncul berurutan dan muncul lagi saat filter berganti, foto memudar masuk", async ({
      page,
    }) => {
      const { audit, cards } = await openKegiatan(page);

      expect(await motionOf(cards.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      // Urutan berlanjut lintas program: kartu KETIK adalah kartu ketiga.
      expect(await motionOf(cards.nth(2))).toMatchObject({
        name: "motion-rise",
        delay: "0.1s",
      });

      const photo = cards.nth(0).locator("img");
      await expect(photo).toHaveAttribute("data-loaded", "true");
      expect((await motionOf(photo)).transition).toBe("0.3s");
      await expect(photo).toHaveCSS("opacity", "1");

      await cards.nth(0).evaluate((el) => {
        (el as HTMLElement).dataset.lama = "ya";
      });
      await page.getByRole("button", { name: "SOBAT" }).click();
      await expect(page).toHaveURL(/program=sobat/);
      await expect(cards).toHaveCount(2);
      // Kartu dipasang ulang, jadi animasinya jalan lagi.
      await expect(cards.nth(0)).not.toHaveAttribute("data-lama", "ya");
      expect(await motionOf(cards.nth(1))).toMatchObject({
        name: "motion-rise",
        delay: "0.05s",
      });
      expectHermetic(audit);
    });

    test("Riwayat latihan: pil cakupan bergeser, baris muncul berurutan", async ({
      page,
    }) => {
      const audit = await openStaffHistory(page);

      const scope = page.getByRole("navigation", { name: "Cakupan riwayat" });
      const pill = scope.locator(".scope-pill");
      await expect(pill).toHaveCount(1);
      // Chrome melaporkan satu durasi untuk dua properti (sama seperti di CSS).
      expect(await motionOf(pill)).toMatchObject({
        transition: "0.28s",
        transitionProperty: "transform, width",
      });
      const staffLink = scope.getByRole("link", { name: "Admin & Trainer" });
      const staffBox = await staffLink.boundingBox();
      await expect
        .poll(async () => Math.round((await pill.boundingBox())?.x ?? 0))
        .toBe(Math.round(staffBox!.x));

      const rows = page
        .getByRole("table")
        .locator("tbody tr", { hasText: "Latihan bersama" });
      await expect(rows).toHaveCount(3);
      expect(await motionOf(rows.nth(0))).toMatchObject({
        name: "motion-rise",
        delay: "0s",
      });
      expect(await motionOf(rows.nth(2))).toMatchObject({
        name: "motion-rise",
        delay: "0.08s",
      });
      expectHermetic(audit);
    });
  });

  test.describe("prefers-reduced-motion: reduce", () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("Monitoring: angka langsung di nilai akhir, tanpa gerak baris dan garis tab", async ({
      page,
    }) => {
      await recordTexts(page, SUMMARY_VALUE);
      const audit = await openBiaya(page);

      await expect(page.locator(SUMMARY_VALUE).nth(0)).toHaveText("Rp 55.000");
      const seen = await seenTexts(page);
      expect(seen.every((texts) => texts[0] === "Rp 55.000")).toBe(true);

      const rows = page
        .getByRole("table", { name: "Biaya per pengguna" })
        .locator("tbody tr");
      expect((await motionOf(rows.nth(1))).name).toBe("none");
      const indicator = page
        .getByRole("tablist", { name: "Bagian monitoring" })
        .locator(".tabs-indicator");
      await expect(indicator).toHaveCount(1);
      expect((await motionOf(indicator)).transition).toBe("0s");
      expectHermetic(audit);
    });

    test("Kegiatan: kartu dan foto tanpa gerak", async ({ page }) => {
      const { audit, cards } = await openKegiatan(page);
      expect((await motionOf(cards.nth(1))).name).toBe("none");
      const photo = cards.nth(0).locator("img");
      expect((await motionOf(photo)).transition).toBe("0s");
      await expect(photo).toHaveCSS("opacity", "1");
      expectHermetic(audit);
    });

    test("Riwayat latihan: pil dan baris tanpa gerak", async ({ page }) => {
      const staffAudit = await openStaffHistory(page);
      const pill = page
        .getByRole("navigation", { name: "Cakupan riwayat" })
        .locator(".scope-pill");
      await expect(pill).toHaveCount(1);
      expect((await motionOf(pill)).transition).toBe("0s");
      const row = page
        .getByRole("table")
        .locator("tbody tr", { hasText: "Latihan bersama 2" });
      expect((await motionOf(row)).name).toBe("none");
      expectHermetic(staffAudit);
    });
  });
});
