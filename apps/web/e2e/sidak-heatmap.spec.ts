/**
 * E2E halaman Heatmap Ketidaksesuaian (`/sidak/heatmap`).
 *
 * Backend `/api` di-mock lewat allowlist fail-closed, jadi spec ini tidak
 * menyentuh database mana pun. Yang diuji adalah perilaku HALAMAN: navigasi,
 * filter yang benar-benar terkirim, state loading/error/kosong, keterlihatan
 * informasi tanggal tanpa bergantung pada warna, dan penolakan role.
 */

import { settleFiniteAnimations } from "./helpers/settleAnimations";
import { expect, test, type Page } from "@playwright/test";
import { mockSupabaseAuth } from "./helpers/mockAuth";
import { createResponseGate } from "./helpers/responseGate";
import { pickSelect } from "./helpers/pickSelect";
import { E2E_SUPABASE_URL } from "./helpers/e2eTargets";
import { findTextBelowFloor } from "./helpers/typographyFloor";
import { emptyTimeProfile } from "./helpers/sidakTimeProfileFixture";

const APP_ORIGIN = process.env.E2E_APP_ORIGIN ?? "http://localhost:3005";
const APP_URL = new URL(APP_ORIGIN);
const SUPABASE_ORIGIN = E2E_SUPABASE_URL;

/** Endpoint `/api` yang boleh menyentuh proxy dev. Selain ini → abort. */
const MOCKED_API: RegExp[] = [
  /^\/api\/v1\/me\/access-status$/,
  /^\/api\/v1\/sidak\/heatmap$/,
  /^\/api\/v1\/sidak\/heatmap\/time-profile$/,
];

type Behavior =
  | { kind: "data"; counts?: Record<string, number>; missing?: number }
  | { kind: "empty" }
  | { kind: "error"; status: number }
  /** Respons ditahan sampai `until` resolve, supaya state loading bisa diamati. */
  | { kind: "held"; until: Promise<void> }
  /** Respons `agent` ditahan sampai `agentUntil` resolve; `qa` langsung dijawab. */
  | { kind: "stale"; agentUntil: Promise<void> };

type Captured = {
  mode: string;
  year: string;
  service_type: string | null;
  count_by: string | null;
};

const captured: Captured[] = [];
let behaviour: Behavior = { kind: "data" };
/** Status modul SIDAK untuk leader pada `/me/access-status`. */
let sidakAccess: "none" | "approved" = "none";

/**
 * Kalender penuh satu tahun, dengan hitungan sesuai `counts`.
 *
 * TIDAK boleh berisi assertion: helper ini dipanggil di dalam route handler, dan
 * assertion yang gagal di sana membuat route tidak pernah fulfilled sehingga
 * halaman hang di status loading — gejalanya jauh dari penyebabnya.
 */
function buildYear(year: number, counts: Record<string, number>) {
  const days: Array<{ date: string; count: number }> = [];
  for (let month = 1; month <= 12; month++) {
    const perMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let day = 1; day <= perMonth; day++) {
      const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      days.push({ date: iso, count: counts[iso] ?? 0 });
    }
  }
  return days;
}

function payload() {
  const year = Number(captured[captured.length - 1]?.year ?? "2026");
  const mode = (captured[captured.length - 1]?.mode ?? "agent") as
    | "agent"
    | "qa";
  if (behaviour.kind === "empty") {
    return { days: buildYear(year, {}), totalFindings: 0, missingDateFindingsAllPeriods: 0, mode, year, serviceType: null, dateBasis: mode === "agent" ? "tanggal_layanan" : "tanggal_sampel" };
  }
  const b = behaviour as Extract<Behavior, { kind: "data" }>;
  const days = buildYear(year, b.counts ?? {});
  return {
    days,
    totalFindings: days.reduce((s, d) => s + d.count, 0),
    missingDateFindingsAllPeriods: b.missing ?? 0,
    mode,
    year,
    serviceType: captured[captured.length - 1]?.service_type ?? null,
    dateBasis: mode === "agent" ? "tanggal_layanan" : "tanggal_sampel",
  };
}

function toJson(body: unknown, status = 200) {
  return { status, contentType: "application/json", body: JSON.stringify(body) };
}

async function installMocks(page: Page, role: string) {
  await mockSupabaseAuth(page, { role });

  await page.route(`${APP_ORIGIN}/api/v1/me/access-status*`, (route) =>
    route.fulfill(
      toJson({
        success: true,
        data: {
          sidak: { status: sidakAccess, module: "sidak", created_at: null },
          ktp: { status: "none", module: "ktp", created_at: null },
        },
      }),
    ),
  );

  await page.route(`${APP_ORIGIN}/api/v1/sidak/heatmap?*`, async (route) => {
    const url = new URL(route.request().url());
    captured.push({
      mode: url.searchParams.get("mode") ?? "",
      year: url.searchParams.get("year") ?? "",
      service_type: url.searchParams.get("service_type"),
      count_by: url.searchParams.get("count_by"),
    });

    if (behaviour.kind === "error") {
      await route.fulfill(
        toJson(
          {
            success: false,
            error: { code: "HEATMAP_ERROR", message: "Gagal memuat data heatmap." },
          },
          behaviour.status,
        ),
      );
      return;
    }
    if (behaviour.kind === "stale") {
      // Respons `agent` sengaja lambat; `qa` cepat. Halaman tidak boleh
      // membiarkan respons `agent` yang basi menimpa filter `qa` yang aktif.
      const mode = (url.searchParams.get("mode") ?? "agent") as "agent" | "qa";
      const year = Number(url.searchParams.get("year") ?? "2026");
      if (mode === "agent") await behaviour.agentUntil;
      const counts: Record<string, number> =
        mode === "agent" ? { "2026-03-03": 5 } : { "2026-04-04": 9 };
      const days = buildYear(year, counts);
      await route.fulfill(
        toJson({
          success: true,
          data: {
            days,
            totalFindings: days.reduce((s, d) => s + d.count, 0),
            missingDateFindingsAllPeriods: 0,
            mode,
            year,
            serviceType: null,
            dateBasis: mode === "agent" ? "tanggal_layanan" : "tanggal_sampel",
          },
        }),
      );
      return;
    }
    if (behaviour.kind === "held") await behaviour.until;
    await route.fulfill(toJson({ success: true, data: payload() }));
  });

  await page.route(`${APP_ORIGIN}/api/v1/sidak/heatmap/time-profile?*`, (route) =>
    route.fulfill(toJson({ success: true, data: emptyTimeProfile(new URL(route.request().url()).searchParams) })),
  );

  // Guard fail-closed: hanya host dev + endpoint yang di-mock.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const origin = route.request().url();
    if (origin.startsWith(SUPABASE_ORIGIN)) return route.fallback();
    const isHttp = ["http:", "https:", "ws:", "wss:"].includes(url.protocol);
    if (!isHttp) return route.fallback();
    if (url.hostname === APP_URL.hostname && url.port === APP_URL.port) {
      if (
        url.pathname.startsWith("/api") &&
        !MOCKED_API.some((re) => re.test(url.pathname))
      ) {
        await route.abort("blockedbyclient");
        return;
      }
      return route.fallback();
    }
    if (["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) {
      return route.fallback();
    }
    await route.abort("blockedbyclient");
  });
}

async function open(page: Page, role = "trainer") {
  await installMocks(page, role);
  await page.goto("/sidak/heatmap");
}

test.beforeEach(async ({ page }) => {
  // Data contoh bertahun 2026; tanpa ini halaman membuka tahun hari ini.
  await page.clock.setFixedTime(new Date("2026-12-31T05:00:00Z"));
  captured.length = 0;
  behaviour = { kind: "data", counts: {}, missing: 0 };
  sidakAccess = "none";
});

test.describe("Halaman Heatmap", () => {
  test("trainer melihat kalender penuh untuk tahun default", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3 }, missing: 7 };
    await open(page, "trainer");

    await expect(page.getByRole("heading", { level: 1, name: "Heatmap", exact: true })).toBeVisible();
    // Satu kisi setahun: kolom = minggu (Senin di atas), baris = hari.
    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    await expect(calendar).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kalender 2026" })).toBeVisible();
    await expect(calendar.getByRole("button", { name: "31/12/2026: 0 temuan" })).toBeVisible();
    await settleFiniteAnimations(page);
    const box = async (name: string) => {
      const b = await calendar.getByRole("button", { name }).boundingBox();
      if (!b) throw new Error(`hari ${name} tidak ter-render`);
      return b;
    };
    const mon = await box("05/01/2026: 3 temuan");
    const tue = await box("06/01/2026: 0 temuan");
    const nextMon = await box("12/01/2026: 0 temuan");
    expect(Math.abs(tue.x - mon.x)).toBeLessThan(1);
    expect(tue.y).toBeGreaterThan(mon.y);
    expect(Math.abs(nextMon.y - mon.y)).toBeLessThan(1);
    expect(nextMon.x).toBeGreaterThan(mon.x);
    // Default ringkas: minggu menyambung tanpa jeda bulan dan tanpa angka
    // tanggal, jadi 31 Jan (Sabtu) dan 1 Feb (Minggu) satu kolom.
    const toggle = page.getByRole("switch", { name: "Tampilkan tanggal" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    const jan31 = await box("31/01/2026: 0 temuan");
    const feb1 = await box("01/02/2026: 0 temuan");
    expect(Math.abs(feb1.x - jan31.x)).toBeLessThan(1);
    await expect(calendar.getByRole("button", { name: "05/01/2026: 3 temuan" })).toHaveText("");
    // Tampilan lengkap: tiap bulan dipisah jeda dan kotak menulis tanggalnya.
    // Teks label ikut jadi area klik sakelar.
    await page.getByText("Tampilkan tanggal", { exact: true }).click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(calendar.getByRole("button", { name: "05/01/2026: 3 temuan" })).toHaveText("5");
    const jan31Full = await box("31/01/2026: 0 temuan");
    const feb1Full = await box("01/02/2026: 0 temuan");
    expect(feb1Full.x - (jan31Full.x + jan31Full.width)).toBeGreaterThanOrEqual(12);
    const months = calendar.getByTestId("heatmap-month-labels");
    await expect(months).toContainText("Jan");
    await expect(months).toContainText("Des");

    // Jumlah pada hari terbaca sebagai TEKS, bukan hanya warna.
    await expect(page.getByRole("button", { name: "05/01/2026: 3 temuan" })).toBeVisible();
    await expect(page.getByRole("button", { name: "01/01/2026: 0 temuan" })).toBeVisible();

    // Metadata tanggal belum diisi menyebut lingkupnya. Diskop ke sel strip —
    // `getByText("7")` di seluruh halaman ikut cocok nomor tanggal.
    await expect(page.getByTestId("heatmap-stat-missing")).toHaveText(
      "Tanpa tanggal7semua tahun · di luar kalender",
    );
  });

  test("tampilan tanggal menulis angka di kotak; di HP kisi dibuka di temuan terakhir", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3, "2026-10-06": 14 } };
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    await expect(calendar).toBeVisible();
    const scroller = page.getByTestId("heatmap-calendar-scroller");
    const last = calendar.getByRole("button", { name: "06/10/2026: 14 temuan" });

    // Layar sempit, tampilan ringkas: kisi digeser ke hari bertemuan terakhir.
    await expect
      .poll(() => scroller.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    // Kalender bisa berada di bawah lipatan di HP; gulir vertikal saja ke
    // kisinya (tanpa menyentuh geser horizontal) sebelum memeriksa hari.
    await scroller.evaluate((el) =>
      el.scrollIntoView({ block: "center", inline: "nearest" }),
    );
    await expect(last).toBeInViewport();

    // Angka tanggal tampil di kotak setelah sakelar dinyalakan.
    await page.getByRole("switch", { name: "Tampilkan tanggal" }).click();
    await expect(last).toHaveText("6");
    await expect(calendar.getByRole("button", { name: "31/12/2026: 0 temuan" })).toHaveText("31");
    await settleFiniteAnimations(page);
    const cell = await last.boundingBox();
    expect(cell!.width).toBeGreaterThanOrEqual(21.5);
    // Kisi yang melebar tetap dibuka di hari bertemuan terakhir.
    await expect(last).toBeInViewport();
    // Label hari menempel di kiri, jadi tetap terlihat setelah digeser.
    await expect(calendar.getByText("Sen", { exact: true })).toBeInViewport();
    // Halaman sendiri tidak ikut melebar.
    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(1);
  });

  test("penanda fokus dan pilihan tanpa bayangan tetap kontras di kedua tema", async ({ page }, testInfo) => {
    behaviour = {
      kind: "data",
      counts: { "2026-01-05": 1, "2026-01-06": 2, "2026-01-07": 3, "2026-01-08": 4, "2026-01-09": 12 },
    };
    await open(page, "trainer");

    // WCAG 1.4.11: sedikitnya satu garis terlihat 3:1 terhadap isi kotak.
    // Canvas menormalkan warna terkomputasi, termasuk oklch, ke sRGB.
    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    const day = (name: string) => calendar.getByRole("button", { name });
    const indicator = (name: string) =>
      day(name).evaluate((el) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const rgb = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
        };
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const s = v / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const style = getComputedStyle(el);
        const stroke = getComputedStyle(el, "::after");
        const fill = lum(rgb(style.backgroundColor));
        const contrast = [stroke.borderTopColor, stroke.outlineColor].map((color) => {
          const line = lum(rgb(color));
          return (Math.max(line, fill) + 0.05) / (Math.min(line, fill) + 0.05);
        });
        return {
          boxShadow: style.boxShadow,
          border: `${stroke.borderTopWidth} ${stroke.borderTopStyle}`,
          outline: `${stroke.outlineWidth} ${stroke.outlineStyle}`,
          maxContrast: Math.max(...contrast),
        };
      });

    const checkIndicator = async (name: string, state: string) => {
      const result = await indicator(name);
      expect(result, `${state}: ${name}`).toMatchObject({
        boxShadow: "none",
        border: "2px solid",
        outline: "1px solid",
      });
      expect(result.maxContrast, `${state}: ${name}`).toBeGreaterThanOrEqual(3);
    };

    const busy = "09/01/2026: 12 temuan";
    const empty = "10/01/2026: 0 temuan";
    const showDates = page.getByRole("switch", { name: "Tampilkan tanggal" });
    await expect(calendar).toBeVisible();
    for (const [theme, width] of [["light", 1440], ["dark", 375]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
      for (const [selected, focused, arrow] of [[busy, empty, "ArrowDown"], [empty, busy, "ArrowUp"]]) {
        await day(selected).click();
        await showDates.focus();
        await expect(day(selected)).not.toBeFocused();
        await checkIndicator(selected, `${theme} terpilih`);
        await page.keyboard.press("Tab");
        await expect(day(selected)).toBeFocused();
        await page.keyboard.press(arrow);
        await expect(day(focused)).toBeFocused();
        await checkIndicator(focused, `${theme} fokus keyboard`);
      }
      await page.getByTestId("heatmap-calendar-scroller").screenshot({
        path: testInfo.outputPath(`heatmap-indicator-${theme}.png`),
      });
    }
  });

  test("kotak 0 temuan tetap terlihat di atas kartu pada tema gelap", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3 } };
    await open(page, "trainer");

    const empty = page.getByRole("button", { name: "10/01/2026: 0 temuan" });
    await expect(empty).toBeVisible();
    // Kontras isi kotak kosong terhadap latar kartu (section). Tema gelap minimal
    // sejelas tema terang, yang sudah menjadi acuan tampilan "kotak abu-abu".
    const emptyVsCard = () =>
      empty.evaluate((el) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const lum = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).map((v) => {
            const c = v / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const cell = lum(getComputedStyle(el).backgroundColor);
        const card = lum(getComputedStyle(el.closest("section")!).backgroundColor);
        return (Math.max(cell, card) + 0.05) / (Math.min(cell, card) + 0.05);
      });

    const light = await emptyVsCard();
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const dark = await emptyVsCard();
    expect(light).toBeGreaterThan(1);
    expect(dark).toBeGreaterThanOrEqual(light);
  });

  test("teks kalender tidak di bawah batas 12px di kedua tampilan", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3 } };
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    await expect(calendar).toBeVisible();
    // Label bulan dan hari (tampilan ringkas), lalu angka tanggal (tampilan lengkap).
    const section = calendar.locator("xpath=ancestor::section[1]");
    expect(await findTextBelowFloor(section)).toEqual([]);
    await page.getByRole("switch", { name: "Tampilkan tanggal" }).click();
    await expect(calendar.getByRole("button", { name: "05/01/2026: 3 temuan" })).toHaveText("5");
    expect(await findTextBelowFloor(section)).toEqual([]);
  });

  test("kotak ringkas selebar target 24px juga di desktop", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3, "2026-10-06": 14 } };
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, "trainer");

    const scroller = page.getByTestId("heatmap-calendar-scroller");
    const day = (name: string) => scroller.getByRole("button", { name });
    await expect(page.getByRole("switch", { name: "Tampilkan tanggal" })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    await expect(day("05/01/2026: 3 temuan")).toBeVisible();
    await settleFiniteAnimations(page);
    const mon = await day("05/01/2026: 3 temuan").boundingBox();
    const tue = await day("06/01/2026: 0 temuan").boundingBox();
    const nextMon = await day("12/01/2026: 0 temuan").boundingBox();
    if (!mon || !tue || !nextMon) throw new Error("Kotak tanggal tidak ter-render");

    expect(nextMon.x - mon.x).toBeGreaterThanOrEqual(24);
    expect(tue.y - mon.y).toBeGreaterThanOrEqual(24);
    expect(mon.width).toBeGreaterThanOrEqual(21);
    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(1);
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(day("06/10/2026: 14 temuan")).toBeInViewport({ ratio: 1 });
  });

  test.describe("layar sentuh", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 900 } });

    test("kotak ringkas tetap selebar target sentuh 24px", async ({ page }) => {
      behaviour = { kind: "data", counts: { "2026-01-05": 3 } };
      await open(page, "trainer");

      const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
      await expect(calendar).toBeVisible();
      await expect(page.getByRole("switch", { name: "Tampilkan tanggal" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      // WCAG 2.5.8: jarak antar-pusat kotak (lebar + celah) minimal 24px.
      await settleFiniteAnimations(page);
      const mon = await calendar.getByRole("button", { name: "05/01/2026: 3 temuan" }).boundingBox();
      const tue = await calendar.getByRole("button", { name: "06/01/2026: 0 temuan" }).boundingBox();
      const nextMon = await calendar.getByRole("button", { name: "12/01/2026: 0 temuan" }).boundingBox();
      expect(nextMon!.x - mon!.x).toBeGreaterThanOrEqual(24);
      expect(tue!.y - mon!.y).toBeGreaterThanOrEqual(24);
    });
  });

  test("bar hari di bawah kalender membandingkan Senin sampai Minggu", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3, "2026-10-06": 14, "2026-10-13": 2 } };
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    await expect(calendar).toBeVisible();
    // Grup biasa, bukan landmark region.
    const bars = page.getByRole("group", { name: "Per hari" });
    await expect(page.getByRole("region", { name: "Per hari" })).toHaveCount(0);
    await expect(bars).toBeVisible();
    // Daftar biasa: pembaca layar membaca nama hari, jumlah, dan porsi per baris.
    const list = bars.getByRole("list", { name: "Temuan per hari dalam minggu 2026" });
    const day = (name: string) => list.getByRole("listitem").filter({ hasText: name });
    await expect(list.getByRole("listitem")).toHaveCount(7);
    await expect(day("Senin")).toHaveText("SenSenin3 temuan16%");
    await expect(day("Selasa")).toHaveText("SelSelasa16 temuan84%");
    // Hari tanpa temuan hanya menulis "0", tanpa "0%" yang berulang.
    await expect(day("Minggu")).toHaveText("MinMinggu0 temuan");
    // Angka tiap bar tertulis; tanpa kalimat ringkasan yang mengulang bar.
    await expect(bars).not.toContainText("paling banyak");
    // Hari puncak ditandai, bukan hanya lewat warna; Senin di atas.
    await expect(day("Selasa")).toHaveAttribute("data-peak", "true");
    await expect(bars.locator("[title]")).toHaveCount(0);
    await settleFiniteAnimations(page);
    const sel = await day("Selasa").boundingBox();
    const sen = await day("Senin").boundingBox();
    expect(sen!.y).toBeLessThan(sel!.y);

    // Tepat di bawah kalender.
    const calBox = await calendar.boundingBox();
    const barBox = await bars.boundingBox();
    expect(barBox!.y).toBeGreaterThan(calBox!.y + calBox!.height);
  });

  test("filter mode, tahun, dan layanan benar-benar dikirim", async ({ page }) => {
    await open(page, "trainer");
    await page.getByRole("button", { name: "Tanggal sampel", exact: true }).click();
    await expect.poll(() => captured.at(-1)?.mode).toBe("qa");

    await pickSelect(page, "Tahun", "2025");
    await expect.poll(() => captured.at(-1)?.year).toBe("2025");

    await pickSelect(page, "Layanan", "SLIK");
    await expect.poll(() => captured.at(-1)?.service_type).toBe("slik");
  });

  test("toggle satuan mengirim count_by", async ({ page }) => {
    await open(page, "trainer");
    await expect.poll(() => captured.at(-1)?.count_by).toBe("parameter");

    await page.getByRole("button", { name: "Tiket", exact: true }).click();
    await expect.poll(() => captured.at(-1)?.count_by).toBe("tiket");

    await page.getByRole("button", { name: "Parameter", exact: true }).click();
    await expect.poll(() => captured.at(-1)?.count_by).toBe("parameter");
  });

  test("tahun tanpa temuan menampilkan kondisi kosong, bukan error", async ({ page }) => {
    behaviour = { kind: "empty" };
    await open(page, "trainer");

    await expect(page.getByText("Belum ada temuan bertanggal di 2026 untuk filter ini.")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("error ditampilkan dan ada tombol coba lagi", async ({ page }) => {
    behaviour = { kind: "error", status: 500 };
    await open(page, "trainer");

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/Gagal memuat heatmap/);
    // Kalender TIDAK boleh tampil seolah-olah tidak ada temuan.
    await expect(page.getByLabel(/Kalender temuan/)).toHaveCount(0);

    behaviour = { kind: "data", counts: {} };
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect(page.getByLabel(/Kalender temuan 2026/)).toBeVisible();
  });

  test("loading terlihat sebelum data arrives", async ({ page }) => {
    const gate = createResponseGate();
    behaviour = { kind: "held", until: gate.promise };
    await open(page, "trainer");

    // Respons ditahan, jadi loading pasti terlihat dan kalender belum ada.
    await expect(page.getByTestId("heatmap-loading")).toBeVisible();
    await expect(page.getByLabel(/Kalender temuan 2026/)).toHaveCount(0);

    gate.release();
    await expect(page.getByLabel(/Kalender temuan 2026/)).toBeVisible();
    await expect(page.getByTestId("heatmap-loading")).toHaveCount(0);
  });

  test("tanggal bisa dipilih lewat keyboard dan menampilkan jumlahnya", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-09": 12 } };
    await open(page, "trainer");

    const day = page.getByRole("button", { name: "09/01/2026: 12 temuan" });
    await day.focus();
    await expect(day).toBeFocused();
    await page.keyboard.press("Enter");

    const row = page.getByTestId("heatmap-selected-day");
    await expect(row).toContainText("Jumat, 9 Januari 2026");
    await expect(row).toContainText("12 temuan");
  });

  test("kalender terbaca sebagai grid dengan baris hari", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3 } };
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    const rows = calendar.getByRole("row");
    await expect(rows).toHaveCount(7);
    const weekdays = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
    for (const [index, weekday] of weekdays.entries()) {
      await expect(rows.nth(index).getByRole("rowheader")).toHaveAccessibleName(weekday);
    }

    const day = page.getByRole("button", { name: "05/01/2026: 3 temuan" });
    const cell = rows.first().getByRole("gridcell").filter({ has: day });
    await expect(cell).toHaveAttribute("aria-selected", "false");
    await cell.getByRole("button", { name: "05/01/2026: 3 temuan" }).click();
    await expect(cell).toHaveAttribute("aria-selected", "true");
    await expect(calendar.getByRole("gridcell", { selected: true })).toHaveCount(1);
    await expect(calendar.locator("[aria-current]")).toHaveCount(0);
  });

  test("kalender satu tab stop dan dijelajahi dengan tombol panah", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 3, "2026-03-10": 2 } };
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    const day = (name: string) => calendar.getByRole("button", { name });
    await expect(calendar).toBeVisible();
    await expect(calendar).toHaveAccessibleDescription(/tombol panah/);

    // Satu tab stop untuk 365 hari, dibuka di hari bertemuan terakhir.
    await expect(calendar.locator('button[tabindex="0"]')).toHaveCount(1);
    await page.getByRole("switch", { name: "Tampilkan tanggal" }).focus();
    await page.keyboard.press("Tab");
    await expect(day("10/03/2026: 2 temuan")).toBeFocused();

    // Kanan/kiri = minggu berikutnya/sebelumnya, atas/bawah = hari dalam minggu.
    await page.keyboard.press("ArrowRight");
    await expect(day("17/03/2026: 0 temuan")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(day("18/03/2026: 0 temuan")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(day("16/03/2026: 0 temuan")).toBeFocused();
    // Senin baris teratas: tidak ada kotak di atasnya, fokus tetap.
    await page.keyboard.press("ArrowUp");
    await expect(day("16/03/2026: 0 temuan")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(day("09/03/2026: 0 temuan")).toBeFocused();
    // Panah hanya memindah fokus; Enter yang memilih.
    await expect(page.getByTestId("heatmap-selected-day")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("heatmap-selected-day")).toContainText("9 Maret 2026");

    await page.keyboard.press("Home");
    await expect(day("01/01/2026: 0 temuan")).toBeFocused();
    await page.keyboard.press("End");
    await expect(day("31/12/2026: 0 temuan")).toBeFocused();
    await expect(calendar.locator('button[tabindex="0"]')).toHaveCount(1);

    // Tab berikutnya keluar dari kalender, bukan ke hari sesudahnya.
    await page.keyboard.press("Tab");
    await expect(calendar.locator("button:focus")).toHaveCount(0);
    // Shift+Tab kembali ke hari terakhir yang difokus.
    await page.keyboard.press("Shift+Tab");
    await expect(day("31/12/2026: 0 temuan")).toBeFocused();
  });

  test("mode forced colors tetap menampilkan intensitas, pilihan, dan fokus", async ({ page }) => {
    behaviour = { kind: "data", counts: { "2026-01-05": 1, "2026-01-06": 2, "2026-01-09": 12 } };
    await page.emulateMedia({ forcedColors: "active" });
    await open(page, "trainer");

    const calendar = page.getByRole("grid", { name: "Kalender temuan 2026" });
    const bg = (name: string) =>
      calendar.getByRole("button", { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(calendar).toBeVisible();
    // Warna intensitas tidak dihapus sistem: kotak kosong dan terpadat berbeda.
    expect(await bg("09/01/2026: 12 temuan")).not.toBe(await bg("10/01/2026: 0 temuan"));
    expect(await bg("05/01/2026: 1 temuan")).not.toBe(await bg("09/01/2026: 12 temuan"));

    // Legenda ikut mempertahankan warnanya, satu warna per bucket.
    const swatches = page
      .getByText("Intensitas temuan", { exact: true })
      .locator("..")
      .locator('li > span[aria-hidden="true"]');
    const swatchColors = await swatches.evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).backgroundColor),
    );
    expect(swatchColors.length).toBeGreaterThan(1);
    expect(new Set(swatchColors).size).toBe(swatchColors.length);

    // Hari terpilih bertanda outline warna sistem, juga setelah fokus pergi.
    const outline = (name: string) =>
      calendar.getByRole("button", { name }).evaluate((el) => {
        const s = getComputedStyle(el);
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
      });
    await calendar.getByRole("button", { name: "09/01/2026: 12 temuan" }).click();
    await page.getByRole("heading", { name: "Kalender 2026" }).click();
    expect(await outline("09/01/2026: 12 temuan")).toEqual({ style: "solid", width: 2 });
    expect((await outline("10/01/2026: 0 temuan")).style).toBe("none");

    // Fokus keyboard juga terlihat tanpa bayangan.
    await calendar.getByRole("button", { name: "09/01/2026: 12 temuan" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(calendar.getByRole("button", { name: "16/01/2026: 0 temuan" })).toBeFocused();
    expect(await outline("16/01/2026: 0 temuan")).toEqual({ style: "solid", width: 2 });
  });

  test("legenda intensitas mengikuti sebaran data, bukan ambang tetap", async ({ page }) => {
    // Volume rendah. Ambang lama akan menampilkan bucket "6–10" dan "11+"
    // yang kosong, sehingga warna tidak lagi menjelaskan perbedaan antar hari.
    behaviour = {
      kind: "data",
      counts: {
        "2026-01-01": 1,
        "2026-01-02": 1,
        "2026-01-03": 2,
        "2026-01-04": 3,
        "2026-01-05": 3,
      },
      missing: 0,
    };
    await open(page, "trainer");

    await expect(page.getByText("Intensitas temuan")).toBeVisible();
    const legendList = page
      .getByText("Intensitas temuan")
      .locator("..")
      .getByRole("list");
    await expect(legendList.getByText("0", { exact: true })).toBeVisible();

    // Hari bernilai maksimum (3) harus punya bucket positif, dan label itu ada
    // di legenda — legenda diturunkan dari data, bukan dari ambang tetap.
    const maxDay = page.getByRole("button", { name: "05/01/2026: 3 temuan" });
    await expect(maxDay).toBeVisible();
    const maxBucket = await maxDay.getAttribute("data-intensity");
    expect(maxBucket).not.toBe("0");
    await expect(
      legendList.getByText(maxBucket ?? "", { exact: true }),
    ).toBeVisible();

    // Tidak ada bucket di atas nilai maksimum data (3) — itu bucket mati.
    await expect(legendList.getByText("6–10", { exact: true })).toHaveCount(0);
    await expect(legendList.getByText("11+", { exact: true })).toHaveCount(0);
  });

  test("setiap bucket legenda terisi dan mencakup rentang data", async ({ page }) => {
    // 12 hari aktif berjumlah 1..12: kuantil harus menyebar, bukan menumpuk.
    const counts: Record<string, number> = {};
    for (let i = 1; i <= 12; i++) {
      counts[`2026-01-${String(i).padStart(2, "0")}`] = i;
    }
    behaviour = { kind: "data", counts, missing: 0 };
    await open(page, "trainer");
    // Tunggu data benar-benar ter-render sebelum membaca bucket hari.
    await expect(page.getByLabel(/Kalender temuan 2026/)).toBeVisible();

    const labels = await page
      .locator("[data-intensity]")
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-intensity") ?? ""),
      );
    const positive = labels.filter((label) => label !== "0");
    const distinct = [...new Set(positive)].sort();

    // Variasi 1..12 harus menghasilkan lebih dari satu bucket positif.
    expect(distinct.length).toBeGreaterThanOrEqual(4);
    // Tidak ada bucket positif yang kosong: itu tanda ambang tidak representatif.
    for (const label of distinct) {
      expect(positive.filter((item) => item === label).length).toBeGreaterThan(0);
    }

    // Legenda dan hari memakai bucket yang sama (satu sumber kebenaran).
    const legendList = page
      .getByText("Intensitas temuan")
      .locator("..")
      .getByRole("list");
    await expect(legendList.locator("li")).toHaveCount(distinct.length + 1); // + bucket 0

    // Hari dengan nilai maksimum harus berada di bucket teratas, bukan tengah.
    const maxDay = await page
      .getByRole("button", { name: "12/01/2026: 12 temuan" })
      .getAttribute("data-intensity");
    expect(maxDay).toMatch(/\+$/);
  });

  test("strip angka merangkum volume tanpa kartu insight", async ({ page }) => {
    behaviour = {
      kind: "data",
      counts: {
        "2026-01-05": 3, // Senin
        "2026-01-06": 1, // Selasa
        "2026-01-12": 5, // Senin
        "2026-02-03": 2, // Selasa
      },
      missing: 0,
    };
    await open(page, "trainer");

    const stats = page.getByRole("group", { name: "Ringkasan angka heatmap" });
    await expect(stats.getByTestId("heatmap-stat-total")).toContainText("11");
    await expect(stats.getByTestId("heatmap-stat-days")).toContainText("4");
    await expect(stats.getByTestId("heatmap-stat-days")).toContainText("/ 365");
    await expect(stats.getByTestId("heatmap-stat-average")).toContainText("2,8");
    // Nama tombol memuat teks yang terlihat (label in name).
    const peak = stats.getByRole("button", { name: "12 Jan, 5 temuan: pilih di kalender" });
    await expect(peak).toContainText("12 Jan");
    await expect(peak).toContainText("5 temuan");

    // Narasi dan tujuh kartu insight sudah tidak ada.
    await expect(page.getByTestId("heatmap-insights")).toHaveCount(0);
    await expect(page.getByText("Pola temuan ketidaksesuaian")).toHaveCount(0);
    await expect(page.getByText("Tanggal temuan paling sedikit")).toHaveCount(0);

    // Tombol puncak memilih tanggalnya di kalender.
    await expect(page.getByTestId("heatmap-selected-day")).toHaveCount(0);
    await peak.click();
    await expect(page.getByTestId("heatmap-selected-day")).toContainText("Senin, 12 Januari 2026");
    const cell = page
      .getByRole("grid", { name: "Kalender temuan 2026" })
      .getByRole("gridcell", { selected: true });
    await expect(cell.getByRole("button")).toHaveAccessibleName("12/01/2026: 5 temuan");
  });

  test("penjelasan angka ada di tombol info, peringatan inti tetap terlihat sekali", async ({ page }) => {
    await open(page, "trainer");
    await expect(page.getByText(/bukan tingkat kesalahan/)).toHaveCount(1);
    await expect(page.getByText(/jumlah layanan atau audit/)).toHaveCount(0);
    // Tanpa rentang bulan/tim di cakupan, catatan cakupan tidak perlu tampil.
    await expect(page.getByTestId("heatmap-scope-note")).toHaveCount(0);
    await page.getByRole("button", { name: "Tentang angka heatmap" }).click();
    await expect(page.getByRole("dialog")).toContainText("jumlah layanan atau audit");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("leader dengan modul SIDAK disetujui bisa membuka halaman heatmap", async ({ page }) => {
    sidakAccess = "approved";
    await open(page, "leader");
    await expect(
      page.getByRole("heading", { level: 1, name: "Heatmap", exact: true }),
    ).toBeVisible();
  });

  test("leader tanpa persetujuan modul diarahkan keluar dari heatmap", async ({ page }) => {
    sidakAccess = "none";
    await open(page, "leader");
    await expect(
      page.getByRole("heading", { level: 1, name: "Heatmap", exact: true }),
    ).toHaveCount(0);
  });

  test("admin diizinkan membuka halaman heatmap", async ({ page }) => {
    await open(page, "admin");
    await expect(
      page.getByRole("heading", { level: 1, name: "Heatmap", exact: true }),
    ).toBeVisible();
  });

  test("role agent ditolak membuka halaman heatmap", async ({ page }) => {
    await open(page, "agent");
    await expect(
      page.getByRole("heading", { level: 1, name: "Heatmap", exact: true }),
    ).toHaveCount(0);
  });

  test("navigasi SIDAK membuka halaman heatmap", async ({ page }) => {
    await installMocks(page, "trainer");
    await page.goto("/sidak");
    await expect(page).toHaveURL(/\/sidak\/dashboard/);

    const link = page
      .getByRole("navigation", { name: "Navigasi utama" })
      .getByRole("link", { name: "Heatmap", exact: true });
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/sidak\/heatmap$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Heatmap", exact: true }),
    ).toBeVisible();
  });

  test("respons basi tidak menimpa filter yang aktif", async ({ page }) => {
    const agentGate = createResponseGate();
    behaviour = { kind: "stale", agentUntil: agentGate.promise };
    await open(page, "trainer");

    // Pastikan request `agent` benar-benar sudah dikirim dan sedang ditahan,
    // supaya test tidak lolos tanpa menguji jalur respons basi.
    // (Halaman bisa mengirim lebih dari satu request awal; semuanya ditahan.)
    await expect.poll(() => captured.length).toBeGreaterThan(0);
    expect(captured.every((c) => c.mode === "agent")).toBe(true);

    // Filter `qa` selesai lebih dulu; respons `agent` yang ditahan dilepas setelahnya.
    await page.getByRole("button", { name: "Tanggal sampel", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "04/04/2026: 9 temuan" }),
    ).toBeVisible();

    // Hitung respons `agent` yang benar-benar sampai ke halaman setelah dilepas.
    const heldAgentRequests = captured.filter((c) => c.mode === "agent").length;
    let deliveredAgentResponses = 0;
    page.on("response", (res) => {
      const url = new URL(res.url());
      if (
        url.pathname === "/api/v1/sidak/heatmap" &&
        url.searchParams.get("mode") === "agent"
      ) {
        deliveredAgentResponses += 1;
      }
    });
    agentGate.release();
    await expect
      .poll(() => deliveredAgentResponses)
      .toBe(heldAgentRequests);
    // Beri halaman satu siklus render penuh untuk memproses respons basi.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );

    await expect(
      page.getByRole("button", { name: "03/03/2026: 5 temuan" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "04/04/2026: 9 temuan" }),
    ).toBeVisible();
  });

  test("copy menyatakan volume temuan, bukan tingkat kesalahan", async ({ page }) => {
    await open(page, "trainer");
    await expect(page.getByText(/volume temuan, bukan tingkat kesalahan/)).toBeVisible();
  });
});
