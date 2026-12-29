import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { createResponseGate } from "./helpers/responseGate";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import { settleFiniteAnimations } from "./helpers/settleAnimations";
import {
  monthRangeTrigger,
  openMonthRange,
  pickMonthRange,
} from "./helpers/pickMonthRange";
import {
  pickFromTrigger,
  selectOptionLabels,
  selectTrigger,
  selectValue,
} from "./helpers/pickSelect";

/**
 * Beranda staff (admin/trainer/leader) — hermetic.
 *
 * Kontrak (rencana `plans/markdown/shell-beranda-redesign.md`, hasil D):
 * urutan Header → Perlu perhatian → Tren temuan → Aktivitas
 * (hanya baca) + Pintasan; tanpa Workspace Terpadu, Opsi Manajerial, atau
 * tombol hapus log; "Perlu perhatian" dari `GET /home/attention` dengan state
 * kosong, error + coba lagi, dan sebagian, plus pengingat ulang tahun terdekat
 * yang tidak dihitung sebagai hal menunggu; aksi dan pintasan sesuai peran.
 */

// Jam browser dipatok ke Oktober 2026 supaya YTD = Jan–Okt 2026. Waktunya
// sengaja di masa lalu agar sesi mock (kedaluwarsa dari jam nyata) tetap sah.
const NOW = new Date("2026-10-05T05:00:00Z");

// Periode QA ada April–September; label mengikuti format API tren
// (`MONTHS_SHORT` + tahun dua digit). `audited` adalah jumlah agen diaudit per
// periode (dipakai periode terakhir: per agen diaudit dan kalimat tren).
type PeriodRow = {
  month: number;
  label: string;
  call: number;
  chat: number;
  audited: number;
  callAudited: number;
  chatAudited: number;
};

const PERIODS: PeriodRow[] = [
  {
    month: 4,
    label: "Apr 26",
    call: 30,
    chat: 20,
    audited: 30,
    callAudited: 20,
    chatAudited: 10,
  },
  {
    month: 5,
    label: "Mei 26",
    call: 28,
    chat: 19,
    audited: 30,
    callAudited: 20,
    chatAudited: 10,
  },
  {
    month: 6,
    label: "Jun 26",
    call: 26,
    chat: 18,
    audited: 30,
    callAudited: 20,
    chatAudited: 10,
  },
  {
    month: 7,
    label: "Jul 26",
    call: 27,
    chat: 16,
    audited: 30,
    callAudited: 20,
    chatAudited: 10,
  },
  {
    month: 8,
    label: "Agu 26",
    call: 25,
    chat: 15,
    audited: 20,
    callAudited: 18,
    chatAudited: 15,
  },
  {
    month: 9,
    label: "Sep 26",
    call: 18,
    chat: 12,
    audited: 28,
    callAudited: 26,
    chatAudited: 6,
  },
];

/** Bentuk respons `GET /sidak/dashboard/trend` yang dipakai Beranda. */
function seriesFrom(rows: PeriodRow[]) {
  return {
    labels: rows.map((p) => p.label),
    totalData: rows.map((p) => p.call + p.chat),
    serviceData: {
      call: rows.map((p) => p.call),
      chat: rows.map((p) => p.chat),
    },
    activeServices: ["call", "chat"],
    serviceSummary: {
      call: { totalDefects: 18, auditedAgents: 20 },
      chat: { totalDefects: 12, auditedAgents: 12 },
    },
    totalSummary: {
      totalDefects: 30,
      auditedAgents: 32,
      activeServiceCount: 2,
    },
    periodStats: rows.map((p) => ({
      id: `period-${p.month}`,
      label: p.label,
      totalDefects: p.call + p.chat,
      auditedAgents: p.audited,
      serviceStats: {
        call: { totalDefects: p.call, auditedAgents: p.callAudited },
        chat: { totalDefects: p.chat, auditedAgents: p.chatAudited },
      },
    })),
  };
}

const series = (start: number, end: number) =>
  seriesFrom(PERIODS.filter((p) => p.month >= start && p.month <= end));
/** Rentang yang dijawab mock; rentang lain di-abort oleh harness. */
const RANGES: [number, number][] = [
  [1, 10],
  [7, 10],
  [7, 8],
];
const trendQuery = (start: number, end: number, year = 2026) =>
  new RegExp(
    `^/api/v1/sidak/dashboard/trend\\?(?=.*\\byear=${year}\\b)(?=.*\\bstartMonth=${start}\\b)(?=.*\\bendMonth=${end}\\b)`,
  );

const ATTENTION_ITEMS = [
  { kind: "leader_access_pending", count: 3, scope: "all" },
  {
    kind: "agents_below_target",
    count: 12,
    scope: "all",
    period: { year: 2026, month: 9 },
    worstAgents: [
      { agentId: "a-1", nama: "Rina Kusuma", score: 81.4 },
      { agentId: "a-2", nama: "Dimas Prakoso", score: 84 },
      { agentId: "a-3", nama: "Sari Wulandari", score: 85.2 },
    ],
  },
  {
    kind: "qa_period_missing",
    count: 1,
    scope: "all",
    period: { year: 2026, month: 10 },
  },
];

/** Fixture khusus: satu layanan naik tajam di periode terakhir. */
const RISING_PERIODS: PeriodRow[] = [
  {
    month: 8,
    label: "Agu 26",
    call: 10,
    chat: 10,
    audited: 10,
    callAudited: 10,
    chatAudited: 10,
  },
  {
    month: 9,
    label: "Sep 26",
    call: 9,
    chat: 20,
    audited: 10,
    callAudited: 10,
    chatAudited: 10,
  },
];

function mocks(
  attention: ApiMock["body"],
  status = 200,
  /** Pengganti badan respons tren; bawaan memakai `PERIODS`. */
  trendSeries: (start: number, end: number) => unknown = series,
): ApiMock[] {
  return [
    ...RANGES.map(([start, end]): ApiMock => ({
      method: "GET",
      path: trendQuery(start, end),
      body: { success: true, data: trendSeries(start, end) },
    })),
    {
      method: "GET",
      path: "/api/v1/admin/activity-logs",
      body: {
        success: true,
        data: [
          {
            id: 1,
            user_name: "Rina Kusuma",
            action: "Menambah temuan SIDAK",
            type: "add",
            created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
          },
        ],
      },
    },
    { method: "GET", path: "/api/v1/home/attention", status, body: attention },
    {
      method: "POST",
      path: "/api/v1/sidak/dashboard/forecast",
      body: { success: true, data: { status: "missing", snapshot: null } },
    },
  ];
}

/** 10.00 WIB, 16 Desember 2026: periode Januari 2027 sudah berjalan. */
const DEC_16 = new Date("2026-12-16T03:00:00.000Z");
const JANUARY_2027: PeriodRow = {
  month: 1,
  label: "Jan 27",
  call: 80,
  chat: 54,
  audited: 61,
  callAudited: 40,
  chatAudited: 21,
};

/** Beranda sejak 16 Desember: tren 2027 (Januari saja) dan 2026. */
function rolloverMocks(): ApiMock[] {
  const trend = (
    year: number,
    start: number,
    end: number,
    rows: unknown,
  ): ApiMock => ({
    method: "GET",
    path: trendQuery(start, end, year),
    body: {
      success: true,
      data: { ...(rows as object), availableYears: [2027, 2026, 2025] },
    },
  });
  return [
    trend(2027, 1, 1, seriesFrom([JANUARY_2027])),
    trend(2026, 1, 12, series(1, 12)),
    trend(2026, 7, 12, series(7, 12)),
    ...mocks(ok([])),
  ];
}

const ok = (items: unknown[], partial = false) => ({
  success: true,
  data: { items, partial },
});

function content(page: Page) {
  return page.getByRole("region", { name: "Konten halaman" });
}

function attentionSection(page: Page) {
  return page.getByRole("region", { name: "Perlu perhatian" });
}

function trendCard(page: Page) {
  return page.getByRole("region", { name: "Tren temuan" });
}

/** Nilai `<dd>` milik `<dt>` dengan teks persis `label`. */
function stat(list: Locator, label: string) {
  return list
    .locator("div")
    .filter({ has: list.page().getByText(label, { exact: true }) })
    .locator("dd");
}

/** Baris data di tabel alternatif grafik (untuk pembaca layar). */
function chartRows(card: Locator) {
  return card.locator("table tbody tr:not([data-projection])");
}

test.describe("Beranda staff", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("trainer: urutan section dan pintasan tanpa duplikasi", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok(ATTENTION_ITEMS)),
    });
    const main = content(page);
    await expect(
      main.getByRole("heading", { level: 1, name: /Trainer/ }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      main.getByRole("link", { name: "Input temuan", exact: true }),
    ).toHaveAttribute("href", "/sidak/input");

    await expect(
      main.getByRole("heading", { name: "Tren temuan" }),
    ).toBeVisible();
    const order = await main
      .getByRole("heading", { level: 2 })
      .allTextContents();
    const expected = [
      "Perlu perhatian",
      "Tren temuan",
      "Temuan per layanan",
      "Aktivitas terakhir",
      "Pintasan",
    ];
    expect(order.filter((text) => expected.includes(text.trim()))).toEqual(
      expected,
    );

    const shortcuts = main.getByRole("region", { name: "Pintasan" });
    for (const href of ["/sidak/input", "/tna"]) {
      await expect(shortcuts.locator(`a[href="${href}"]`)).toHaveCount(0);
    }
    const performance = shortcuts.getByRole("link", {
      name: "Performa agen",
      exact: true,
    });
    await expect(performance).toHaveAttribute("href", "/sidak/agents");
    await expect(performance.getByText("Performa agen")).toHaveCSS(
      "text-decoration-line",
      "underline",
    );
    await expect(main.locator("svg.lucide-arrow-right")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("beranda-desktop.png") });
    await shortcuts.screenshot({
      path: testInfo.outputPath("beranda-pintasan.png"),
    });

    for (const gone of ["Workspace Terpadu", "Opsi Manajerial"]) {
      await expect(main.getByText(gone)).toHaveCount(0);
    }
    await expect(main.getByRole("button", { name: /hapus log/i })).toHaveCount(
      0,
    );
    await expect(main.getByText("Rina Kusuma", { exact: true })).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Lihat semua aktivitas" }),
    ).toHaveAttribute("href", "/dashboard/activities");
    expectHermetic(audit);
  });

  test("perlu tindakan: item, hitungan, dan tujuan CTA", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok(ATTENTION_ITEMS)),
    });
    const section = attentionSection(page);
    const rows = section.getByRole("listitem");
    await expect(rows).toHaveCount(3, { timeout: 20000 });

    await expect(rows.nth(0)).toContainText("3");
    await expect(rows.nth(0)).toContainText("Permintaan akses leader");
    await expect(
      rows.nth(0).getByRole("link", { name: /Tinjau/ }),
    ).toHaveAttribute("href", "/dashboard/access-approval");

    await expect(rows.nth(1)).toContainText("12");
    await expect(rows.nth(1)).toContainText("Agen di bawah target skor 95");
    // Tahap 3: tiga agen terjauh (satu desimal, koma) plus sisa hitungannya.
    await expect(rows.nth(1)).toContainText(
      "Terjauh: Rina Kusuma (81,4), Dimas Prakoso (84,0), Sari Wulandari (85,2) dan 9 lainnya",
    );
    await expect(
      rows.nth(1).getByRole("link", { name: /Lihat agen/ }),
    ).toHaveAttribute("href", "/sidak/agents?status=below&tahun=2026&bulan=9");
    await expect(rows.nth(1)).toContainText("September 2026");

    await expect(rows.nth(2)).toContainText(
      "Periode QA Oktober 2026 belum dibuat",
    );
    await expect(
      rows.nth(2).getByRole("link", { name: /Buat periode/ }),
    ).toHaveAttribute("href", "/sidak/periods");
    expectHermetic(audit);
  });

  test(
    "perlu perhatian: perubahan daftar coaching menyebut yang masuk dan keluar",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: mocks(
          ok([
            {
              kind: "coaching_changes",
              count: 6,
              scope: "all",
              period: { year: 2026, month: 12 },
              coaching: {
                total: 20,
                previousTotal: 18,
                entered: {
                  count: 4,
                  names: ["Bima Contoh", "Nadia Contoh", "Raka Contoh"],
                },
                left: { count: 2, names: ["Dewi Contoh", "Fikri Contoh"] },
              },
            },
          ]),
        ),
      });
      const row = attentionSection(page).getByRole("listitem");
      await expect(row).toContainText(
        "Daftar coaching berubah: 4 masuk, 2 keluar",
        { timeout: 20000 },
      );
      await expect(row).toContainText(
        "Desember 2026, sekarang 20 agen, bertambah 2",
      );
      await expect(row).toContainText(
        "Masuk: Bima Contoh, Nadia Contoh, Raka Contoh dan 1 lainnya",
      );
      await expect(row).toContainText("Keluar: Dewi Contoh, Fikri Contoh");
      await expect(
        row.getByRole("link", { name: /Lihat perubahan/ }),
      ).toHaveAttribute("href", "/tna?perubahan=true");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("coaching.png") });
      expectHermetic(audit);
    },
  );

  const birthday = (daysUntil: number, tglLahir: string) => ({
    kind: "upcoming_birthday",
    count: 1,
    scope: "all",
    birthday: {
      pesertaId: "p-1",
      nama: "Budi Santoso",
      tglLahir,
      batchName: "Batch-12",
      daysUntil,
      age: 25,
    },
  });

  test("perlu perhatian: ulang tahun terdekat dan tujuan folder", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([...ATTENTION_ITEMS, birthday(3, "2001-10-08")])),
    });
    const section = attentionSection(page);
    const rows = section.getByRole("listitem");
    await expect(rows).toHaveCount(4, { timeout: 20000 });
    const row = rows.nth(3);
    await expect(row).toContainText("Ulang tahun Budi Santoso ke-25");
    await expect(row).toContainText("KTP");
    await expect(row).toContainText("8 Okt, 3 hari lagi, Batch-12");
    await expect(
      row.getByRole("link", { name: /Buka folder/ }),
    ).toHaveAttribute("href", "/profiler?batch=Batch-12");
    // Pengingat, bukan tindakan: tidak ikut dihitung di subjudul.
    await expect(section.getByText("3 hal menunggu Anda")).toBeVisible();
    expectHermetic(audit);
  });

  test("perlu perhatian: ulang tahun hari ini saja", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([birthday(0, "2001-10-05")])),
    });
    const section = attentionSection(page);
    await expect(section.getByRole("listitem")).toHaveCount(1, {
      timeout: 20000,
    });
    await expect(section).toContainText("5 Okt, Hari ini, Batch-12");
    await expect(section.getByText(/hal menunggu Anda/)).toHaveCount(0);
    expectHermetic(audit);
  });

  test("perlu tindakan kosong", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([])),
    });
    await expect(
      attentionSection(page).getByText("Tidak ada yang menunggu"),
    ).toBeVisible({ timeout: 20000 });
    expectHermetic(audit);
  });

  test("perlu tindakan gagal: section lain tetap tampil, coba lagi memuat ulang", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(
        {
          success: false,
          error: {
            code: "HOME_ATTENTION_UNAVAILABLE",
            message: "Daftar tindakan belum dapat dimuat. Silakan coba lagi.",
          },
        },
        503,
      ),
    });
    const section = attentionSection(page);
    await expect(
      section.getByText("Daftar tindakan belum dapat dimuat"),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      content(page).getByRole("heading", { name: "Tren temuan" }),
    ).toBeVisible();

    // Rute yang didaftarkan belakangan didahulukan Playwright.
    await page.route("**/api/v1/home/attention", (route) =>
      route.fulfill({ json: ok(ATTENTION_ITEMS.slice(0, 1)) }),
    );
    await section.getByRole("button", { name: "Coba lagi" }).click();
    await expect(section.getByRole("listitem")).toHaveCount(1);
    expectHermetic(audit);
  });

  test("perlu tindakan sebagian: item tampil dengan catatan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok(ATTENTION_ITEMS.slice(0, 1), true)),
    });
    const section = attentionSection(page);
    await expect(section.getByRole("listitem")).toHaveCount(1, {
      timeout: 20000,
    });
    await expect(
      section.getByText("Sebagian data tidak termuat"),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("tren temuan: default YTD, rentang bulan, layanan, dan ringkasan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([])),
    });
    const card = trendCard(page);
    const range = monthRangeTrigger(card);
    const service = selectTrigger(card, "Layanan");
    await expect(range).toHaveText("Januari – Oktober", { timeout: 20000 });
    await expect(selectValue(service)).toHaveText("Semua layanan");
    await expect(selectValue(selectTrigger(card, "Tahun"))).toHaveText("2026");
    // Label terlihat di atas tiap filter, seperti di Forecast.
    for (const label of ["Layanan", "Tahun", "Bulan"]) {
      await expect(
        card.locator("label").getByText(label, { exact: true }),
      ).toBeVisible();
    }
    // Ketiga kotak filter sejajar.
    const tops = await Promise.all(
      [service, selectTrigger(card, "Tahun"), range].map(
        async (control) => (await control.boundingBox())!.y,
      ),
    );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    // Hanya bulan yang sudah berjalan tahun ini.
    const picker = await openMonthRange(range);
    await expect(
      picker.getByRole("button", { name: "Oktober", exact: true }),
    ).toBeEnabled();
    for (const month of ["November", "Desember"]) {
      await expect(
        picker.getByRole("button", { name: month, exact: true }),
      ).toBeDisabled();
    }
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(card).toContainText("Jan–Okt 2026");
    // Pilihan 3/6/12 bulan, tim, dan prediksi tetap hanya ada di SIDAK.
    await expect(card.getByRole("button", { name: /bln/ })).toHaveCount(0);
    await expect(card.getByRole("button", { name: /Prediksi/ })).toHaveCount(0);
    await expect(card.getByRole("combobox", { name: /Tim/ })).toHaveCount(0);

    const stats = card.locator("dl");
    await expect(stat(stats, "Temuan 6 bulan")).toHaveText("254");
    await expect(stat(stats, "Sep 26 dibanding Agu 26")).toHaveText("Turun 25%");
    // Per agen diaudit ada di kalimat bawah grafik, tidak diulang sebagai angka.
    await expect(stats.locator("dt")).toHaveCount(2);
    await expect(card.locator(".home-chart-line")).toHaveAttribute("d", /^M[^C]+L/);
    await expect(card.locator("linearGradient")).toHaveCount(0);
    await expect(chartRows(card)).toHaveCount(6);

    // Urutan klik bebas: bulan akhir tidak pernah sebelum bulan awal.
    await pickMonthRange(range, "Oktober", "Juli");
    await expect(range).toHaveText("Juli – Oktober");
    await expect(stat(stats, "Temuan 3 bulan")).toHaveText("113");
    await expect(chartRows(card)).toHaveCount(3);
    await expect(card).toContainText("Jul–Okt 2026");

    expect(await selectOptionLabels(service)).toEqual([
      "Semua layanan",
      "Call",
      "Chat",
    ]);
    await pickFromTrigger(service, "Chat");
    await expect(stat(stats, "Temuan 3 bulan")).toHaveText("43");
    await expect(stat(stats, "Sep 26 dibanding Agu 26")).toHaveText("Turun 20%");
    // Volume turun tidak otomatis berarti baik: laju per agen justru naik.
    await expect(
      stat(stats, "Sep 26 dibanding Agu 26").locator(".home-good, .home-bad"),
    ).toHaveCount(0);

    // "Semua bulan" berarti semua bulan yang sudah berjalan, bukan 12 bulan.
    await (await openMonthRange(range))
      .getByRole("button", { name: "Semua bulan" })
      .click();
    await expect(range).toHaveText("Januari – Oktober");
    await expect(chartRows(card)).toHaveCount(6);
    expect(audit.mockedApi).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/startMonth=1&endMonth=10/),
        expect.stringMatching(/startMonth=7&endMonth=10/),
      ]),
    );
    expectHermetic(audit);
  });

  test("tren temuan: kalimat apa yang terjadi dan tautan penyebab membawa filter", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([]), 200),
    });
    const card = trendCard(page);
    const range = monthRangeTrigger(card);
    const link = card.getByRole("link", { name: "Lihat penyebab di SIDAK" });

    // Turun ≥5% dan per agen diaudit juga turun (40/20 → 30/28).
    await expect(
      card.getByText("Sep 26 dibanding Agu 26", { exact: true }),
    ).toBeVisible({ timeout: 20000 });
    await expect(card).not.toContainText("Temuan turun 25%");
    await expect(card).toContainText(
      "Rata-rata temuan per agen diaudit juga turun (dari 2 menjadi 1,1), jadi kualitas membaik.",
    );
    // "Semua layanan" tidak mengirim `layanan`; buka periode terakhir berdata,
    // bukan Januari–Oktober (September adalah periode terakhir pada fixture).
    expect(await link.getAttribute("href")).toMatch(/^\/sidak\?tahun=2026/);
    expect(await link.getAttribute("href")).not.toContain("layanan=");
    expect(await link.getAttribute("href")).toContain("dari=9");
    expect(await link.getAttribute("href")).toContain("sampai=9");

    // Turun 20% tetapi per agen diaudit naik (15/15 → 12/6): ikut jumlah audit.
    await pickFromTrigger(selectTrigger(card, "Layanan"), "Chat");
    await expect(card).toContainText(
      "Rata-rata temuan per agen diaudit tidak turun (dari 1 menjadi 2). Penurunan ini karena lebih sedikit agen diaudit, belum tentu kualitas membaik.",
    );
    expect(await link.getAttribute("href")).toContain("layanan=chat");

    await pickMonthRange(range, "Juli", "Oktober");
    await expect(card).toContainText("Jul–Okt 2026");
    expect(await link.getAttribute("href")).toContain("dari=9");
    await pickMonthRange(range, "Juli", "Agustus");
    await expect(card).toContainText("Jul–Agu 2026");
    // Label rentang langsung berganti, tautan menunggu data tren baru.
    await expect(link).toHaveAttribute("href", /dari=8/);
    await expect(link).toHaveAttribute("href", /sampai=8/);

    // Kalimat dan angka baru tetap terbaca di terang/gelap dan tanpa overflow.
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"] as const) {
        await setDocumentTheme(page, theme);
        await card.scrollIntoViewIfNeeded();
        expect(
          await findLowContrastText(card, {
            selector: "p,span,dd,dt,a",
            leafOnly: true,
          }),
        ).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: testInfo.outputPath(`trend-${width}-${theme}.png`),
        });
      }
    }
    expectHermetic(audit);
  });

  test("16 Desember: tahun lalu bisa dibuka lewat pilihan Tahun", async ({
    page,
  }, testInfo) => {
    await page.clock.setFixedTime(DEC_16);
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: rolloverMocks(),
    });
    const card = trendCard(page);
    const services = page.getByRole("region", { name: "Temuan per layanan" });
    const year = selectTrigger(card, "Tahun");
    const range = monthRangeTrigger(card);
    const link = card.getByRole("link", { name: "Lihat penyebab di SIDAK" });

    // Bawaan: periode berjalan, Januari 2027; bulan sesudahnya belum bisa.
    await expect(selectValue(year)).toHaveText("2027", { timeout: 20000 });
    await expect(range).toHaveText("Januari");
    await expect(card).toContainText("Jan 2027");
    await expect(chartRows(card)).toHaveCount(1);
    await expect(content(page)).toContainText("Periode QA terakhir: Jan 27");
    const picker = await openMonthRange(range);
    await expect(
      picker.getByRole("button", { name: "Februari", exact: true }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    // Daftar tahun dari API, terbaru di atas.
    expect(await selectOptionLabels(year)).toEqual(["2027", "2026", "2025"]);

    // Tahun lalu terbuka penuh; layanan dan tautan ikut tahun itu.
    await pickFromTrigger(year, "2026");
    await expect(range).toHaveText("Semua bulan");
    await expect(card).toContainText("Jan–Des 2026");
    await expect(chartRows(card)).toHaveCount(6);
    await expect(services).toContainText("30 temuan pada Sep 26");
    await expect(link).toHaveAttribute("href", /tahun=2026&dari=9&sampai=9/);
    // Header tetap menyebut periode terakhir yang sebenarnya.
    await expect(content(page)).toContainText("Periode QA terakhir: Jan 27");
    await page.screenshot({
      path: testInfo.outputPath("trend-tahun-lalu-1440.png"),
    });

    // Kembali ke tahun berjalan: rentang kembali ke Januari.
    await pickFromTrigger(year, "2027");
    await expect(range).toHaveText("Januari");
    await expect(chartRows(card)).toHaveCount(1);
    await expect(link).toHaveAttribute("href", /tahun=2027&dari=1&sampai=1/);
    expectHermetic(audit);
  });

  test(
    "HP: filter tren jadi satu tombol yang membuka lembar",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.clock.setFixedTime(DEC_16);
      await page.setViewportSize({ width: 390, height: 844 });
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: rolloverMocks(),
      });
      const card = trendCard(page);
      const trigger = card.getByRole("button", { name: /^Ubah filter:/ });
      await expect(trigger).toContainText("Semua layanan, Jan 2027", {
        timeout: 20000,
      });
      await expect(selectTrigger(card, "Layanan")).toHaveCount(0);
      await expect(card.locator(".home-section-sub")).toHaveText(
        "Jumlah temuan per bulan",
        { useInnerText: true },
      );
      // Subjudul berada di bawah judul, jadi rata kiri seperti judulnya.
      await expect(card.getByText("Jumlah temuan per bulan")).not.toHaveCSS(
        "text-align",
        "right",
      );

      await trigger.click();
      const sheet = page.getByRole("dialog", { name: "Filter" });
      await pickFromTrigger(selectTrigger(sheet, "Tahun"), "2026");
      await pickMonthRange(monthRangeTrigger(sheet), "Juli", "Desember");
      await page.screenshot({ path: testInfo.outputPath("tren-lembar.png") });
      await sheet.getByRole("button", { name: "Selesai" }).click();
      await expect(sheet).toBeHidden();

      await expect(trigger).toContainText("Semua layanan, Jul–Des 2026");
      await expect(chartRows(card)).toHaveCount(3);
      await card.scrollIntoViewIfNeeded();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("tren-hp.png") });
      expectHermetic(audit);
    },
  );

  test(
    "periode berjalan tidak ikut dibandingkan di tren maupun per layanan",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      if (testInfo.project.name === "hp")
        await page.setViewportSize({ width: 412, height: 839 });
      // Oktober masih berjalan: 4 temuan, jauh di bawah September yang penuh.
      const october = {
        ...PERIODS.at(-1)!,
        month: 10,
        label: "Okt 26",
        call: 3,
        chat: 1,
      };
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: mocks(ok([]), 200, (start, end) =>
          seriesFrom(
            [...PERIODS, october].filter(
              (p) => p.month >= start && p.month <= end,
            ),
          ),
        ),
      });
      const card = trendCard(page);
      await expect(
        stat(card.locator("dl"), "Sep 26 dibanding Agu 26"),
      ).toHaveText("Turun 25%", { timeout: 20000 });
      await expect(card).toContainText(
        "Okt 26 masih berjalan, 4 temuan sejauh ini.",
      );
      const services = page.getByRole("region", {
        name: "Temuan per layanan",
      });
      await expect(services).toContainText(
        "30 temuan pada Sep 26, dibanding Agu 26",
      );
      await expect(services.getByRole("listitem").first()).toHaveText(
        /Call\s*18\s*−28%/,
      );
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("berjalan.png") });
      expectHermetic(audit);
    },
  );

  test("temuan per layanan: periode terakhir, perubahan, tautan SIDAK", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([])),
    });
    const card = page.getByRole("region", { name: "Temuan per layanan" });
    // Hanya periode terakhir di rentang, bukan jumlah seluruh rentang.
    await expect(card).toContainText("30 temuan pada Sep 26", {
      timeout: 20000,
    });
    const rows = card.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    // Perubahan vs Agu 26 (25/15).
    await expect(rows.nth(0)).toHaveText(/Call\s*18\s*−28%/);
    await expect(rows.nth(1)).toHaveText(/Chat\s*12\s*−20%/);
    await expect(
      card.getByRole("link", { name: "Buka Dashboard SIDAK" }),
    ).toHaveAttribute("href", "/sidak");
    await expect(content(page)).toContainText("Periode QA terakhir: Sep 26");

    const range = monthRangeTrigger(trendCard(page));
    await pickMonthRange(range, "Juli", "Oktober");
    // Juli–Okt: periode terakhirnya tetap September.
    await expect(card).toContainText("30 temuan pada Sep 26");

    await pickMonthRange(range, "Juli", "Agustus");
    await expect(card).toContainText("40 temuan pada Agu 26");
    await expect(rows.nth(0)).toHaveText(/Call\s*25\s*−7%/);
    await expect(rows.nth(1)).toHaveText(/Chat\s*15\s*−6%/);
    // Periode terakhir di header tidak ikut menyempit bersama filter.
    await expect(content(page)).toContainText("Periode QA terakhir: Sep 26");
    expectHermetic(audit);
  });

  test("temuan per layanan: yang naik paling tajam memimpin kalimat dan tautan", async ({
    page,
  }, testInfo) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([]), 200, () => seriesFrom(RISING_PERIODS)),
    });
    const card = page.getByRole("region", { name: "Temuan per layanan" });
    await expect(card).toContainText("29 temuan pada Sep 26", {
      timeout: 20000,
    });
    const rows = card.getByRole("listitem");
    await expect(rows.nth(0)).toHaveText(/Chat\s*20\s*\+100%/);
    await expect(rows.nth(1)).toHaveText(/Call\s*9\s*−10%/);
    const changeColor = (row: Locator) =>
      row
        .locator(".home-bar-change")
        .evaluate((el) => getComputedStyle(el).color);
    const nameColor = (row: Locator) =>
      row
        .locator(".home-bar-name")
        .evaluate((el) => getComputedStyle(el).color);
    expect(await changeColor(rows.nth(0))).not.toBe(
      await nameColor(rows.nth(0)),
    );
    expect(await changeColor(rows.nth(1))).not.toBe(
      await nameColor(rows.nth(1)),
    );
    await expect(card).toContainText("Chat naik paling tajam.");
    await expect(
      card.getByRole("link", { name: "Buka SIDAK untuk Chat" }),
    ).toHaveAttribute("href", /\/sidak\?layanan=chat$/);
    // Kenaikan nyata (per agen diaudit ikut naik) tetap dilaporkan di tren.
    await expect(trendCard(page)).toContainText(
      "jadi kualitas memang menurun.",
    );
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"] as const) {
        await setDocumentTheme(page, theme);
        await card.scrollIntoViewIfNeeded();
        expect(
          await findLowContrastText(card, {
            selector: "p,span,a,h2",
            leafOnly: true,
          }),
        ).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: testInfo.outputPath(`services-${width}-${theme}.png`),
        });
      }
    }
    expectHermetic(audit);
  });

  test("layanan yang turun menjadi nol tetap menjelaskan penurunan 100%", async ({
    page,
  }) => {
    const zero = [
      { ...RISING_PERIODS[0] },
      { ...RISING_PERIODS[1], call: 0, chat: 0 },
    ];
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([]), 200, () => seriesFrom(zero)),
    });
    const card = page.getByRole("region", { name: "Temuan per layanan" });
    await expect(card).toContainText("0 temuan pada Sep 26", { timeout: 20000 });
    const rows = card.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: "Call" })).toHaveText(
      /Call\s*0\s*−100%/,
    );
    await expect(rows.filter({ hasText: "Chat" })).toHaveText(
      /Chat\s*0\s*−100%/,
    );
    await expect(
      card.getByRole("link", { name: "Buka Dashboard SIDAK" }),
    ).toHaveAttribute("href", "/sidak");
    expectHermetic(audit);
  });

  test("kalimat tren tidak mengarang pembanding atau penyebut audit", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    for (const scenario of [
      {
        rows: [RISING_PERIODS[1]],
        text: "Pilih rentang minimal dua bulan untuk melihat perubahan temuan.",
      },
      {
        rows: [{ ...RISING_PERIODS[0], call: 0, chat: 0 }, RISING_PERIODS[1]],
        text: "Agu 26 tanpa temuan, jadi persentase perubahan tidak dihitung.",
      },
      {
        rows: [RISING_PERIODS[0], { ...RISING_PERIODS[1], audited: 0 }],
        text: "Jumlah agen diaudit belum tersedia",
      },
      {
        rows: [RISING_PERIODS[0], { ...RISING_PERIODS[1], audited: 20 }],
        text: "karena lebih banyak agen diaudit, belum tentu kualitas menurun.",
      },
      {
        rows: [RISING_PERIODS[0], { ...RISING_PERIODS[1], call: 10, chat: 10 }],
        text: "Jumlah temuan Sep 26 hampir sama dengan Agu 26.",
      },
    ]) {
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: mocks(ok([]), 200, () => seriesFrom(scenario.rows)),
      });
      await expect(trendCard(page)).toContainText(scenario.text, {
        timeout: 20000,
      });
      expectHermetic(audit);
    }
  });

  test("aktivitas dan pintasan sejajar di desktop", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      apiMocks: mocks(ok([])),
    });
    const activity = page.getByRole("region", { name: "Aktivitas terakhir" });
    const shortcuts = page.getByRole("region", { name: "Pintasan" });
    await expect(activity.getByText("Rina Kusuma")).toBeVisible({
      timeout: 20000,
    });
    const top = async (locator: Locator) =>
      (await locator.boundingBox())?.y ?? Number.NaN;
    const [actHead, scHead, actList, scList] = await Promise.all([
      top(activity.getByRole("heading", { level: 2 })),
      top(shortcuts.getByRole("heading", { level: 2 })),
      top(activity.getByRole("list")),
      top(shortcuts.getByRole("list")),
    ]);
    expect(Math.abs(actHead - scHead)).toBeLessThanOrEqual(1);
    expect(Math.abs(actList - scList)).toBeLessThanOrEqual(1);
    for (const link of await shortcuts.getByRole("link").all()) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
        44,
      );
    }
    expectHermetic(audit);
  });

  test(
    "mobile: dua aksi sebaris dan baris Perlu perhatian ringkas yang bisa diketuk",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const attention = createResponseGate();
      const audit = await openHermeticShell(page, {
        path: "/dashboard",
        apiMocks: mocks(ok(ATTENTION_ITEMS)),
        beforeNavigate: async (browserPage) => {
          await browserPage.route("**/api/v1/home/attention", async (route) => {
            await attention.promise;
            await route.fallback();
          });
        },
      });
      const section = attentionSection(page);
      const loading = section
        .locator('[aria-busy="true"] .home-attention-row')
        .first();
      let loadingHeight: number;
      try {
        await expect(loading).toBeVisible({ timeout: 20000 });
        loadingHeight = (await loading.boundingBox())!.height;
        await section.screenshot({
          path: testInfo.outputPath("attention-loading.png"),
        });
      } finally {
        attention.release();
      }
      const main = content(page);
      const primary = main.getByRole("link", {
        name: "Input temuan",
        exact: true,
      });
      await expect(primary).toBeVisible({ timeout: 20000 });
      const secondary = main.getByRole("link", {
        name: "Prioritas agen",
        exact: true,
      });
      const heading = main.getByRole("heading", { level: 1 });
      const [primaryBox, secondaryBox, headingBox] = await Promise.all([
        primary.boundingBox(),
        secondary.boundingBox(),
        heading.boundingBox(),
      ]);
      // Dua tombol berbagi satu baris (390 − 2 × 16px gutter − 8px jarak).
      expect(Math.abs(primaryBox!.y - secondaryBox!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(primaryBox!.width - secondaryBox!.width)).toBeLessThanOrEqual(
        1,
      );
      expect(primaryBox!.width + secondaryBox!.width).toBeGreaterThanOrEqual(340);
      expect(primaryBox!.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(primaryBox!.x - headingBox!.x)).toBeLessThanOrEqual(1);

      // Hitungan "menunggu" sebaris dengan judul section.
      await expect(section.getByText("3 hal menunggu Anda")).toBeVisible();
      const [titleBox, subBox] = await Promise.all([
        section.getByRole("heading", { name: "Perlu perhatian" }).boundingBox(),
        section.getByText("3 hal menunggu Anda").boundingBox(),
      ]);
      expect(subBox!.y).toBeLessThan(titleBox!.y + titleBox!.height);
      expect(subBox!.x).toBeGreaterThan(titleBox!.x + titleBox!.width);

      const row = section.getByRole("listitem").first();
      const link = row.getByRole("link", { name: /Tinjau/ });
      const label = link.getByText("Tinjau", { exact: true });
      const title = link.getByText("Permintaan akses leader", { exact: true });
      await expect(label).toHaveCSS("text-decoration-line", "underline");
      await settleFiniteAnimations(page);
      const [rowBox, titleBoxInRow, labelBox, linkBox] = await Promise.all([
        row.boundingBox(),
        title.boundingBox(),
        label.boundingBox(),
        link.boundingBox(),
      ]);
      expect(labelBox!.y).toBeGreaterThan(titleBoxInRow!.y + titleBoxInRow!.height);
      expect(Math.abs(labelBox!.x - titleBoxInRow!.x)).toBeLessThanOrEqual(1);
      expect(linkBox!.height).toBeGreaterThanOrEqual(64);
      expect(Math.abs(linkBox!.height - loadingHeight)).toBeLessThanOrEqual(4);
      // Titik di kiri baris (di atas angka) tetap mengenai tautan tindakan.
      const hitHref = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest("a")?.getAttribute("href") ??
          null,
        [rowBox!.x + 20, rowBox!.y + rowBox!.height / 2],
      );
      expect(hitHref).toBe("/dashboard/access-approval");

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: testInfo.outputPath("attention-mobile.png"),
      });
      expectHermetic(audit);
    },
  );

  test("leader: aksi ranking tim, scope tim, tanpa aktivitas dan input temuan", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/dashboard",
      auth: { role: "leader" },
      apiMocks: mocks(
        ok([
          {
            kind: "agents_below_target",
            count: 4,
            scope: "team",
            worstAgents: [
              { agentId: "t-1", nama: "Yudi Hartono", score: 78 },
              { agentId: "t-2", nama: "Lestari Puspita", score: 88.5 },
              { agentId: "t-3", nama: "Bagas Nugroho", score: 90 },
            ],
          },
        ]),
      ),
    });
    const main = content(page);
    await expect(
      main.getByRole("link", { name: "Ranking tim", exact: true }),
    ).toHaveAttribute("href", "/sidak/ranking", { timeout: 20000 });
    await expect(attentionSection(page)).toContainText("Tim Anda");
    // Sisa hitungan dihitung dari jumlah item, bukan dari panjang daftar.
    await expect(attentionSection(page)).toContainText(
      "Terjauh: Yudi Hartono (78,0), Lestari Puspita (88,5), Bagas Nugroho (90,0) dan 1 lainnya",
    );
    await expect(
      attentionSection(page).getByRole("link", { name: /Lihat agen/ }),
    ).toHaveAttribute("href", "/sidak/agents?status=below");
    await expect(
      main.getByRole("heading", { name: "Aktivitas terakhir" }),
    ).toHaveCount(0);
    const shortcuts = page.getByRole("region", { name: "Pintasan" });
    await expect(shortcuts.locator('a[href="/sidak/ranking"]')).toHaveCount(0);
    await expect(
      shortcuts.getByRole("link", { name: /Input temuan/ }),
    ).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: "Input temuan", exact: true }),
    ).toHaveCount(0);
    expectHermetic(audit);
  });
});
