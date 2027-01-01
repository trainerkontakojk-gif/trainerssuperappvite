import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  BATCH_ID,
  BATCH_PAGI_PESERTA,
  PROFILER_MOCKS,
  SOLO_TEAM_ID,
  TEAM_ID,
  YEAR_ID as YEAR_2026,
} from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * KTP per tahun dan pindah tim mulai periode tertentu (plan
 * `sidak-riwayat-tim.md`, tahap 2). Jam dikunci di 20 Januari 2027: 2027 tahun
 * berjalan, 2026 arsip. "Batch Lama" hanya dipakai di 2026.
 */

const YEAR_2027 = "77777777-7777-4777-8777-777777777777";
const OLD_BATCH = "88888888-8888-4888-8888-888888888888";
const BOTH = [YEAR_2026, YEAR_2027];
const RINA = BATCH_PAGI_PESERTA[0]!;
const OLD_MEMBER = {
  ...BATCH_PAGI_PESERTA[1]!,
  id: "55555555-5555-4555-8555-555555555559",
  nama: "Sari Arsip",
  batch_name: "Batch Lama",
};

const ok = (data: unknown) => ({ success: true, data });
const folder = (
  id: string,
  name: string,
  parent_id: string | null,
  year_ids: string[],
  tim: string,
) => ({ id, name, parent_id, year_id: YEAR_2026, year_ids, tim });

const MOCKS: readonly ApiMock[] = [
  {
    method: "GET",
    path: "/api/v1/profiler/years",
    body: ok([
      { id: YEAR_2027, year: 2027, label: "Tahun 2027" },
      { id: YEAR_2026, year: 2026, label: "Tahun 2026" },
    ]),
  },
  {
    method: "GET",
    path: "/api/v1/profiler/folders",
    body: ok([
      folder(TEAM_ID, "Tim Call", null, BOTH, "Telepon"),
      folder(BATCH_ID, "Batch Pagi", TEAM_ID, BOTH, "Telepon"),
      folder(OLD_BATCH, "Batch Lama", TEAM_ID, [YEAR_2026], "Telepon"),
      folder(SOLO_TEAM_ID, "Tim Email", null, BOTH, "Email"),
    ]),
  },
  {
    method: "GET",
    path: new RegExp(`^/api/v1/profiler/counts\\?year_id=${YEAR_2026}$`),
    body: ok({ "Batch Pagi": 2, "Batch Lama": 1 }),
  },
  {
    method: "GET",
    path: /^\/api\/v1\/profiler\/counts$/,
    body: ok({ "Batch Pagi": 2, "Tim Email": 0 }),
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/batch/Batch%20Lama\\?year_id=${YEAR_2026}$`,
    ),
    body: ok([OLD_MEMBER]),
  },
  {
    method: "GET",
    path: new RegExp(
      `^/api/v1/profiler/peserta/batch/Batch%20Pagi\\?year_id=${YEAR_2026}$`,
    ),
    body: ok(BATCH_PAGI_PESERTA),
  },
  {
    method: "POST",
    path: "/api/v1/profiler/peserta/move",
    body: ok({ moved: 1 }),
  },
  ...PROFILER_MOCKS.filter(
    (mock) =>
      typeof mock.path !== "string" ||
      !/\/(years|folders|counts)$/.test(mock.path),
  ),
];

const open = async (page: Page, path: string) =>
  openHermeticShell(page, {
    path,
    waitForUrl: /\/profiler/,
    apiMocks: MOCKS,
    beforeNavigate: (target) =>
      target.clock.setFixedTime(new Date("2027-01-20T03:00:00Z")),
  });

const years = (page: Page) =>
  page.getByRole("navigation", { name: "Tahun data" });
const teams = (page: Page) =>
  page.getByRole("navigation", { name: "Daftar tim dan folder" });
const archiveNote = (page: Page) =>
  page.getByRole("note").filter({ hasText: "Arsip 2026." });

async function openMoveDialog(page: Page) {
  await page
    .getByRole("button", { name: "Pilih banyak" })
    .click({ timeout: 20000 });
  await page.getByRole("button", { name: `Pilih ${RINA.nama}` }).click();
  await page.getByRole("button", { name: "Pindah folder" }).click();
  return page.getByRole("dialog", { name: "Pindah folder" });
}

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

test("tahun berjalan terbuka dulu; arsip 2026 hanya bisa dilihat dan tetap terpilih", async ({
  page,
}) => {
  const audit = await open(page, "/profiler");
  await expect(
    page.getByRole("heading", { level: 1, name: "Peserta 2027" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(teams(page)).toContainText("Batch Pagi");
  await expect(teams(page)).not.toContainText("Batch Lama");
  await expect(archiveNote(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tim baru" })).toBeVisible();

  await years(page).getByRole("button", { name: "2026" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Peserta 2026" }),
  ).toBeVisible();
  await expect(archiveNote(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Tim baru" })).toHaveCount(0);

  await teams(page).getByRole("button", { name: /Batch Lama/ }).click();
  await expect(
    page.getByRole("button", { name: "Buka profil Sari Arsip" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tambah peserta" }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(/tahun_ktp=2026/);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Buka profil Sari Arsip" }),
  ).toBeVisible({ timeout: 20000 });

  await archiveNote(page).getByRole("button", { name: "Buka 2027" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Peserta 2027" }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/tahun_ktp/);
  expectHermetic(audit);
});

test("tautan ke folder yang hanya ada di 2026 membuka arsipnya", async ({
  page,
}) => {
  const audit = await open(page, "/profiler?batch=Batch%20Lama");
  await expect(
    page.getByRole("button", { name: "Buka profil Sari Arsip" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(archiveNote(page)).toBeVisible();
  await expect(page).toHaveURL(/tahun_ktp=2026/);
  expectHermetic(audit);
});

test("pindah ke tim lain mengirim periode mulai dan tim tujuan", async ({
  page,
}) => {
  const moves: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/peserta/move"))
      moves.push(request.postDataJSON());
  });
  const audit = await open(page, "/profiler?batch=Batch%20Pagi");
  const dialog = await openMoveDialog(page);
  const start = dialog.getByRole("combobox", {
    name: "Berlaku mulai",
  });
  await expect(start).toHaveValue("2027-1");
  await expect(dialog.getByRole("combobox", { name: "Tim" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Batch Lama" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Tim Email" }).click();
  await expect(dialog.getByRole("combobox", { name: "Tim" })).toHaveValue(
    "Email",
  );
  await start.selectOption({ label: "Februari 2027" });
  await expect(dialog).toContainText(
    "Temuan sebelum Februari 2027 tetap dihitung ke tim lama.",
  );
  await expect(dialog).toContainText("akses leader berubah sekarang juga");
  await dialog.getByRole("button", { name: "Konfirmasi pemindahan" }).click();

  await expect(
    page.getByRole("button", { name: `Buka profil ${RINA.nama}` }),
  ).toHaveCount(0);
  expect(moves).toEqual([
    {
      peserta_ids: [RINA.id],
      target_batch_name: "Tim Email",
      effective_from: { year: 2027, month: 2 },
      tim: "Email",
    },
  ]);
  expectHermetic(audit);
});

test("salah folder: semua periode dibetulkan", async ({ page }) => {
  const moves: { effective_from: unknown }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/peserta/move"))
      moves.push(request.postDataJSON());
  });
  const audit = await open(page, "/profiler?batch=Batch%20Pagi");
  const dialog = await openMoveDialog(page);
  await dialog.getByRole("button", { name: "Tim Email" }).click();
  await dialog
    .getByRole("combobox", { name: "Berlaku mulai" })
    .selectOption({ label: "Salah folder, betulkan semua periode" });
  await expect(dialog).toContainText(
    "Temuan dan KTP periode lama ikut pindah ke folder ini.",
  );
  await dialog.getByRole("button", { name: "Konfirmasi pemindahan" }).click();
  await expect.poll(() => moves.length).toBe(1);
  expect(moves[0]!.effective_from).toBeNull();
  expectHermetic(audit);
});

test(
  "HP: arsip dan dialog pindah muat di layar",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    const audit = await open(page, "/profiler?tahun_ktp=2026");
    await expect(archiveNote(page)).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: testInfo.outputPath("arsip-2026.png") });
    await archiveNote(page).getByRole("button", { name: "Buka 2027" }).click();

    await teams(page).getByRole("button", { name: /Batch Pagi/ }).click();
    const dialog = await openMoveDialog(page);
    await dialog.getByRole("button", { name: "Tim Email" }).click();
    for (const control of [
      dialog.getByRole("combobox", { name: "Berlaku mulai" }),
      dialog.getByRole("combobox", { name: "Tim" }),
      dialog.getByRole("button", { name: "Konfirmasi pemindahan" }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: testInfo.outputPath("pindah-folder.png") });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expectHermetic(audit);
  },
);
