import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type {
  TnaAgentPriority,
  TnaAgentPriorityDetail,
  TnaAgentPriorityList,
  TnaCoachingChanges,
} from "@trainers/types";
import { expectHermetic, waitForMockedApi } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { openTna } from "./helpers/tnaHarness";

// TNA "Prioritas agen" (plans/markdown/tna-prioritas-agen.md). Hermetic: every
// API call is mocked and every name is made up.
test.beforeAll(() => assertLocalDevOnlyTarget());

const ok = (data: unknown) => ({ success: true, data });
const id = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OKT = { year: 2026, month: 10 };
const NOV = { year: 2026, month: 11 };
const DES = { year: 2026, month: 12 };
const agent = (
  n: number,
  nama: string,
  scores: [number, number, number] | null,
  extra: Partial<TnaAgentPriority>,
): TnaAgentPriority => ({
  peserta_id: id(n),
  nama,
  tim: "Tim Contoh",
  foto_url: null,
  photo_frame: null,
  service_type: "chat",
  category: "pertahankan",
  months: [OKT, NOV, DES].map((m, i) => ({ ...m, score: scores?.[i] ?? null })),
  mean: scores ? scores.reduce((a, b) => a + b, 0) / 3 : null,
  history_mean: 96,
  history_months: 12,
  history_low_months: 2,
  pattern: null,
  proper_input_driven: false,
  recently_improved: false,
  focus: null,
  ...extra,
});
const nanda = agent(1, "Nanda Contoh", [92.9, 92.4, 93.1], {
  category: "coaching",
  pattern: "berulang",
  history_mean: 94.5,
  history_low_months: 8,
  focus: { name: "Ketepatan Solusi", months: 3, findings: 4 },
});
const list: TnaAgentPriorityList = {
  period: DES,
  target: 95,
  agents: [
    nanda,
    agent(2, "Oki Contoh", [94, 94.5, 94.96], {
      category: "coaching",
      pattern: "baru_turun",
      proper_input_driven: true,
      service_type: "email",
    }),
    agent(3, "Putri Contoh", [97, 94, 97], {
      category: "pantau",
      recently_improved: true,
    }),
    agent(4, "Raka Contoh", [98, 98, 97], {
      category: "perbaiki",
      focus: { name: "Ketelitian Menulis", months: 3, findings: 3 },
    }),
    agent(5, "Sinta Contoh", [99, 99, 98], { service_type: "call" }),
    agent(6, "Tegar Contoh", null, { category: "data_kurang" }),
  ],
};
const ticket = (
  n: number,
  month: { year: number; month: number },
  parameter: string,
  extra = {},
) => ({
  id: id(100 + n),
  ...month,
  no_tiket: `C-${n}`,
  tanggal_layanan: `2026-${month.month}-0${n}`,
  jam_layanan: null,
  parameter,
  cluster_id: "salah_jawaban" as const,
  ketidaksesuaian: "Syarat pengajuan iDeb kurang tepat.",
  sebaiknya: "Bedakan syarat perorangan dan badan usaha.",
  ...extra,
});
const detail: TnaAgentPriorityDetail = {
  period: DES,
  target: 95,
  agent: nanda,
  history: Array.from({ length: 24 }, (_, i) => ({
    year: 2025 + Math.floor(i / 12),
    month: (i % 12) + 1,
    score: i === 5 ? null : i > 20 ? [92.9, 92.4, 93.1][i - 21]! : 94 + (i % 4),
  })),
  coaching_since: { year: 2026, month: 3 },
  parameters: [
    { name: "Ketepatan Solusi", proper_input: false, findings: [1, 2, 1] },
    { name: "Proper Input: Kategori", proper_input: true, findings: [1, 0, 1] },
  ],
  patterns: [
    {
      cluster_id: "salah_jawaban",
      label: "Jawaban salah/tidak akurat",
      recommendation: "Fokuskan coaching pada akurasi informasi.",
      findings: 5,
    },
    {
      cluster_id: "lainnya",
      label: "Lainnya",
      recommendation: "Review manual.",
      findings: 1,
    },
  ],
  tickets: [
    ticket(9, DES, "Ketepatan Solusi", { jam_layanan: "10:42:00" }),
    ticket(8, DES, "Proper Input: Kategori", {
      cluster_id: "lainnya",
      ketidaksesuaian: null,
      sebaiknya: null,
    }),
    ticket(7, NOV, "Ketepatan Solusi"),
    ticket(6, NOV, "Ketepatan Solusi"),
    ticket(5, OKT, "Ketepatan Solusi"),
    ticket(4, OKT, "Proper Input: Kategori"),
  ],
  trainings: [
    {
      session_id: id(200),
      program_name: "KETIK",
      title: "Level Up Contoh",
      start_date: "2026-07-14",
      end_date: "2026-07-14",
      score_before: 93.9,
      score_after: 93.4,
    },
  ],
  account_linked: false,
};
const changes: TnaCoachingChanges = {
  period: DES,
  previous: NOV,
  history: [7, 8, 9, 10, 11, 12].map((month, i) => ({
    year: 2026,
    month,
    count: [4, 3, 4, 3, 2, 2][i]!,
  })),
  entered: [
    {
      peserta_id: nanda.peserta_id,
      nama: nanda.nama,
      service_type: "chat",
      mean: 92.8,
      low_months: 3,
    },
  ],
  left: [
    {
      peserta_id: id(3),
      nama: "Putri Contoh",
      service_type: "chat",
      mean: 96,
      reason: "membaik",
      category: "pantau",
    },
    {
      peserta_id: id(9),
      nama: "Wulan Contoh",
      service_type: "email",
      mean: null,
      reason: "tidak_diaudit",
      category: null,
    },
  ],
};
const mocks = [
  {
    method: "GET" as const,
    path: "/api/v1/tna/agents/coaching-changes",
    body: ok(changes),
  },
  { method: "GET" as const, path: "/api/v1/tna/agents", body: ok(list) },
  {
    method: "GET" as const,
    path: `/api/v1/tna/agents/${nanda.peserta_id}`,
    body: ok(detail),
  },
];
const pinClock = (page: Page) =>
  page.clock.setFixedTime(new Date("2026-12-25T05:00:00Z"));
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("TNA terbuka di daftar agen yang perlu coaching", async ({ page }) => {
  await pinClock(page);
  const audit = await openTna(page, "/tna", mocks);
  await expect(
    page.getByRole("heading", { name: "Prioritas agen", level: 1 }),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Oktober–Desember 2026")).toBeVisible();

  const tabs = page.getByRole("navigation", { name: "Bagian TNA" });
  await expect(tabs.getByRole("link").first()).toHaveText("Prioritas agen");

  const filter = page.getByRole("group", { name: "Kategori" });
  await expect(filter.getByRole("button")).toHaveText([
    "Coaching2",
    "Pantau1",
    "Perbaiki satu hal1",
    "Pertahankan1",
    "Data belum cukup1",
  ]);
  const rows = page.getByRole("table", { name: "Daftar agen" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Nanda Contoh");
  await expect(rows.nth(0)).toContainText("Berulang");
  await expect(rows.nth(0)).toContainText("Ketepatan Solusi");
  await expect(rows.nth(1)).toContainText("Karena Proper Input");
  // 94,96 tetap di bawah target, jadi tidak ditulis 95,0.
  await expect(rows.nth(1)).toContainText("94,9");

  await filter.getByRole("button", { name: /^Pantau/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Baru membaik");
  await expect(page).toHaveURL(/kategori=pantau/);

  await page.getByLabel("Layanan").selectOption("email");
  await expect(page.getByText("Tidak ada agen untuk pilihan ini")).toBeVisible();
  await filter.getByRole("button", { name: /^Coaching/ }).click();
  await expect(rows).toHaveCount(1);
  await page.getByLabel("Layanan").selectOption("");
  await page.getByLabel("Cari nama agen").fill("nanda");
  await expect(rows).toHaveCount(1);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh Excel" }).click();
  expect((await download).suggestedFilename()).toBe(
    "TNA-prioritas-agen-2026-12.xlsx",
  );

  await rows.first().getByRole("link", { name: "Nanda Contoh" }).click();
  await expect(page).toHaveURL(new RegExp(`/tna/agen/${nanda.peserta_id}$`));
  await waitForMockedApi(audit, ["/tna/agents", `/tna/agents/${nanda.peserta_id}`]);
  expectHermetic(audit);
});

test("detail agen: fokus, tanda perubahan, dan tiket yang bisa disaring", async ({
  page,
}) => {
  await pinClock(page);
  const audit = await openTna(page, `/tna/agen/${nanda.peserta_id}`, mocks);
  await expect(
    page.getByRole("heading", { name: "Nanda Contoh", level: 1 }),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByRole("region", { name: "Fokus coaching: Ketepatan Solusi" }),
  ).toContainText("4 dari 6 temuan");
  // Rata-rata ditulis sekali, di bawah nama agen.
  await expect(page.getByText(/sebelumnya 94,5/)).toHaveCount(1);
  await expect(page.locator("[data-slot=page-header]")).toContainText(
    "Rata-rata 92,8 pada Oktober–Desember 2026, sebelumnya 94,5. Target 95.",
  );
  await expect(
    page.getByRole("img", { name: /Skor QA Januari 2025 sampai Desember 2026/ }),
  ).toBeVisible();
  const change = page.getByRole("region", { name: "Tanda perubahan" });
  await expect(change).toContainText("sejak Maret 2026");
  await expect(change).toContainText("Belum berubah");
  await expect(change).toContainText("0 dari 3");
  await expect(change).toContainText("1, 2, 1");

  const tickets = page.getByRole("region", { name: "Tiket dan catatan QA" });
  await expect(tickets.getByRole("article")).toHaveCount(3);
  await expect(tickets.getByRole("article").first()).toContainText("10.42 WIB");
  await expect(tickets).toContainText("Catatan tidak diisi");
  await tickets.getByRole("button", { name: "Tampilkan 3 lainnya" }).click();
  await expect(tickets.getByRole("article")).toHaveCount(6);

  const proper = page.getByRole("button", { name: /^Proper Input: Kategori/ });
  await proper.click();
  await expect(proper).toHaveAttribute("aria-pressed", "true");
  await expect(tickets.getByRole("article")).toHaveCount(2);
  await tickets.getByRole("button", { name: "Tampilkan semua temuan" }).click();
  await expect(proper).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: /^Lainnya/ }).click();
  await expect(tickets.getByRole("article")).toHaveCount(1);

  await expect(
    page.getByRole("region", { name: "Riwayat pelatihan" }),
  ).toContainText("93,9");
  await expect(
    page.getByRole("region", { name: "Latihan simulasi" }),
  ).toContainText("belum terhubung");
  await expect(
    page.getByRole("link", { name: "Buka di SIDAK" }),
  ).toHaveAttribute("href", `/sidak/agents/${nanda.peserta_id}`);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh bahan coaching" }).click();
  const sheet = await download;
  expect(sheet.suggestedFilename()).toBe(
    "bahan-coaching-Nanda-Contoh-2026-12.html",
  );
  // Lembar unduhan berdiri sendiri, jadi rata-ratanya tetap ditulis lengkap.
  expect(readFileSync((await sheet.path())!, "utf8")).toContain(
    "Rata-rata 92,8, sebelumnya 94,5.",
  );
  expectHermetic(audit);
});

test("perubahan daftar coaching terbuka dari notifikasi dan menyebut alasan", async ({
  page,
}) => {
  await pinClock(page);
  const audit = await openTna(page, "/tna?perubahan=true", mocks);
  const panel = page.getByRole("group", { name: /Perubahan daftar coaching/ });
  await expect(panel).toContainText("1 masuk, 2 keluar", { timeout: 20000 });
  await expect(panel).toContainText("Desember 2026 dibanding November 2026");
  await expect(panel.getByRole("listitem").filter({ hasText: "Putri" })).toContainText(
    "membaik, sekarang Pantau",
  );
  await expect(panel.getByRole("listitem").filter({ hasText: "Wulan" })).toContainText(
    "belum ada audit yang masuk untuk periode ini",
  );
  await expect(panel.getByRole("link", { name: "Wulan Contoh" })).toHaveCount(0);
  await panel.getByText(/Perubahan daftar coaching/).click();
  await expect(panel.getByText("Putri Contoh")).toBeHidden();
  expectHermetic(audit);
});

test("gagal memuat dan belum ada periode punya keadaan sendiri", async ({
  page,
}) => {
  await pinClock(page);
  await openTna(page, "/tna", [
    {
      method: "GET",
      path: "/api/v1/tna/agents",
      status: 503,
      body: {
        success: false,
        error: { code: "TNA_UNAVAILABLE", message: "Data TNA belum dapat diproses." },
      },
    },
  ]);
  await expect(page.getByText("Data TNA belum bisa dimuat")).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByRole("button", { name: "Coba lagi" })).toBeVisible();

  await page.unrouteAll();
  await openTna(page, "/tna", [
    {
      method: "GET",
      path: "/api/v1/tna/agents",
      body: ok({ period: null, target: 95, agents: [] }),
    },
  ]);
  await expect(
    page.getByText("Belum ada periode SIDAK yang ditutup"),
  ).toBeVisible({ timeout: 20000 });
});

for (const theme of ["light", "dark"]) {
  test(
    `HP ${theme}: daftar dan detail muat di layar dan lolos kontras`,
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await pinClock(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await openTna(page, "/tna?perubahan=true", mocks);
      const link = page
        .getByRole("table", { name: "Daftar agen" })
        .getByRole("link", { name: "Nanda Contoh" });
      await expect(link).toBeVisible({ timeout: 20000 });
      expect(await fits(page)).toBe(true);
      await expectAccessible(page);
      await page.screenshot({
        path: testInfo.outputPath(`daftar-${theme}.png`),
        fullPage: true,
      });
      await link.click();
      await expect(
        page.getByRole("region", { name: "Tanda perubahan" }),
      ).toBeVisible({ timeout: 20000 });
      const back = page
        .getByRole("region", { name: "Konten halaman" })
        .getByRole("link", { name: "Prioritas agen" })
        .first();
      await expect(back).toHaveAttribute("href", "/tna");
      await expect(page.getByRole("navigation", { name: "Lokasi" })).toHaveCount(0);
      expect(await fits(page)).toBe(true);
      await expectAccessible(page);
      await page.screenshot({
        path: testInfo.outputPath(`detail-${theme}.png`),
        fullPage: true,
      });
    },
  );
}

for (const width of [390, 820]) {
  test(
    `HP ${width}px: tabel agen bertumpuk dan seluruh baris membuka detail`,
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await pinClock(page);
      await openTna(page, "/tna", mocks);
      const row = page
        .getByRole("table", { name: "Daftar agen" })
        .getByRole("row")
        .filter({ hasText: "Nanda Contoh" });
      await expect(row).toBeVisible({ timeout: 20000 });
      await expect(row).toHaveCSS("display", "flex");
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`agen-${width}.png`) });
      const box = (await row.boundingBox())!;
      // Pojok kanan bawah: baris "Rata-rata", jauh dari nama agen.
      await row.click({ position: { x: box.width - 12, y: box.height - 16 } });
      await expect(
        page.getByRole("region", { name: "Tanda perubahan" }),
      ).toBeVisible({ timeout: 20000 });
    },
  );
}
