import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS } from "./helpers/profilerMocks";
import {
  agentEntry,
  agentForecast,
  forecastMocks,
} from "./helpers/sidakForecastFixture";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Skala foto orang (docs/design.md, "Foto orang"; mockup "Design system v2
 * dan foto" disetujui Fajar 2026-12-11): satu skala ukuran, selalu bulat,
 * dua huruf inisial, posisi foto dari Profiler ikut dipakai di SIDAK, dan
 * foto di daftar dimuat saat terlihat.
 *
 *   md 40  baris Forecast, tabel peserta, kartu agen SIDAK
 *   lg 56  kartu peserta (ringkas)
 *   2xl 120 kepala profil peserta dan KTP saya
 */

// Foto contoh 3:4; data URI supaya tidak ada request jaringan.
const PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><rect width="30" height="40" fill="#cfe3ea"/><circle cx="15" cy="12" r="7" fill="#a8714c"/></svg>',
  );
const FRAME = { x: 40, y: 20, zoom: 1.5 };

async function photo(avatar: Locator) {
  await expect(avatar).toBeVisible({ timeout: 20000 });
  return avatar.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      radius: getComputedStyle(el).borderTopLeftRadius,
    };
  });
}

async function expectRound(avatar: Locator, size: number) {
  const box = await photo(avatar);
  expect({ width: box.width, height: box.height }).toEqual({
    width: size,
    height: size,
  });
  // Bulat: radius minimal setengah sisi (9999px atau 50%).
  expect(
    box.radius.endsWith("%") ? true : parseFloat(box.radius) >= size / 2,
    `radius ${box.radius}`,
  ).toBe(true);
}

async function expectFramedImage(avatar: Locator, lazy: boolean) {
  const img = avatar.locator("img");
  await expect(img).toBeVisible();
  const style = await img.evaluate((el) => {
    const s = getComputedStyle(el);
    return { position: s.objectPosition, loading: el.getAttribute("loading") };
  });
  expect(style.position).toBe(`${FRAME.x}% ${FRAME.y}%`);
  expect(style.loading).toBe(lazy ? "lazy" : null);
}

test.describe("Skala foto orang (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("Forecast: foto agen 40 px bulat, ikut posisi foto Profiler, inisial dua huruf", async ({
    page,
  }) => {
    const base = agentForecast({ declining: 2 });
    const agents = {
      ...base,
      decliningAgents: [
        {
          ...agentEntry("framed", "Rina Kartika", "declining"),
          foto_url: PHOTO,
          photo_frame: FRAME,
        },
        ...base.decliningAgents.slice(1),
      ],
    };
    const audit = await openHermeticShell(page, {
      path: "/sidak/forecast",
      apiMocks: forecastMocks({ agents }),
    });
    const panel = page
      .getByRole("region", { name: "Prioritas agen", exact: true })
      .getByRole("tabpanel");
    const row = (name: string) =>
      panel.getByRole("article").filter({ hasText: name }).locator("[data-slot=avatar]");

    await expectRound(row("Rina Kartika"), 40);
    await expectFramedImage(row("Rina Kartika"), true);
    await expectRound(row("Budi Nama 2"), 40);
    await expect(row("Budi Nama 2")).toHaveText("BN");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("SIDAK daftar agen: foto 40 px bulat dengan posisi foto", async ({ page }) => {
    const entry = {
      id: "a-1",
      nama: "Dewi Anggraini",
      tim: "Tim Andi",
      batch: "batch alpha",
      batch_name: "batch alpha",
      foto_url: PHOTO,
      photo_frame: FRAME,
      jabatan: null,
      avgScore: 90,
      trend: "same",
      trendValue: null,
      atRisk: true,
      periodMonth: 9,
      hasAuditRecord: true,
      hasAuditHistory: true,
      lastAuditMonth: null,
      previousAuditScore: null,
      trendMonth: null,
      findingsCount: 1,
    };
    const audit = await openHermeticShell(page, {
      path: "/sidak/agents",
      apiMocks: [
        { method: "GET", path: "/api/v1/me/access-status", body: { success: true, data: {} } },
        {
          method: "GET",
          path: "/api/v1/sidak/agents",
          body: {
            success: true,
            data: {
              agents: [entry],
              batches: ["batch alpha"],
              period: { year: new Date().getFullYear(), month: 9, latestMonth: 9, recordedAgents: 1 },
            },
          },
        },
      ],
    });
    const avatar = page
      .getByRole("link", { name: "Lihat detail audit Dewi Anggraini" })
      .locator("[data-slot=avatar]");
    await expectRound(avatar, 40);
    await expectFramedImage(avatar, true);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  const RINA_ID = "55555555-5555-5555-5555-555555555551";
  const PESERTA = [
    {
      id: RINA_ID,
      batch_name: "Batch Pagi",
      nomor_urut: 1,
      nama: "Rina Kartika",
      tim: "Tim Call",
      jabatan: "cca",
      foto_url: PHOTO,
      photo_frame: FRAME,
    },
    {
      id: "55555555-5555-5555-5555-555555555552",
      batch_name: "Batch Pagi",
      nomor_urut: 2,
      nama: "Dimas Prasetyo",
      tim: "Tim Call",
      jabatan: "agent",
    },
  ];
  const PROFILER: readonly ApiMock[] = [
    {
      method: "GET",
      path: /^\/api\/v1\/profiler\/peserta\/batch\/Batch(%20|\+)Pagi$/,
      body: { success: true, data: PESERTA },
    },
    {
      method: "GET",
      path: "/api/v1/profiler/teams",
      body: { success: true, data: [] },
    },
    ...PROFILER_MOCKS,
  ];

  async function openProfiler(page: Page, path: string) {
    return openHermeticShell(page, { path, waitForUrl: /\/profiler/, apiMocks: PROFILER });
  }

  test("Profiler: kartu 56 px, tabel 40 px, inisial dua huruf", async ({ page }) => {
    const audit = await openProfiler(page, "/profiler?batch=Batch%20Pagi");
    const workspace = page.getByRole("region", { name: "Batch Pagi" });
    const card = (name: string) =>
      workspace
        .locator("[data-slot=card]")
        .filter({ hasText: name })
        .locator("[data-slot=avatar]");
    await expectRound(card("Rina Kartika"), 56);
    await expectFramedImage(card("Rina Kartika"), true);
    await expect(card("Dimas Prasetyo")).toHaveText("DP");

    await workspace.getByRole("radio", { name: "Tabel" }).click();
    const table = workspace.getByRole("table", { name: "Daftar peserta" });
    const cell = (name: string) =>
      table.getByRole("row", { name: new RegExp(name) }).locator("[data-slot=avatar]");
    await expectRound(cell("Rina Kartika"), 40);
    await expectFramedImage(cell("Rina Kartika"), true);
    await expect(cell("Dimas Prasetyo")).toHaveText("DP");

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("Profiler: kepala profil peserta 120 px", async ({ page }) => {
    const audit = await openProfiler(
      page,
      `/profiler?batch=Batch%20Pagi&participant=${RINA_ID}`,
    );
    const profile = page.getByRole("region", { name: "Profil Rina Kartika" });
    await expect(
      profile.getByRole("heading", { level: 1, name: "Rina Kartika" }),
    ).toBeVisible({ timeout: 20000 });
    const avatar = profile.locator("[data-slot=avatar]").first();
    await expectRound(avatar, 120);
    await expectFramedImage(avatar, false);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("KTP saya: foto 120 px", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler/saya",
      auth: { role: "agent" },
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/profiler/me",
          body: { success: true, data: { linked: true, peserta: PESERTA[0] } },
        },
      ],
    });
    const main = page.getByRole("region", { name: "Konten halaman" });
    await expect(
      main.getByRole("heading", { level: 1, name: "Rina Kartika" }),
    ).toBeVisible({ timeout: 20000 });
    const avatar = main.locator("[data-slot=avatar]").first();
    await expectRound(avatar, 120);
    await expectFramedImage(avatar, false);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
