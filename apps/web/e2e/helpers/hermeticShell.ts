/**
 * Harness shell terautentikasi HERMETIC.
 *
 * Dipakai spec yang ingin membuktikan shell + navigasi aplikasi tanpa backend.
 * Tiga hal yang wajib, dan sudah dipenuhi di sini:
 *
 *   1. Sesi mock lengkap, TERMASUK refresh token (`POST /auth/v1/token`). Tanpa
 *      mock itu, supabase-js melakukan SIGNED_OUT saat bootstrap dan aplikasi
 *      redirect ke landing — inilah yang membuat shell tidak pernah muncul.
 *   2. SATU guard jaringan fail-closed yang menangani semua request: hanya
 *      dokumen/aset dev-server lokal, tiga jalur auth yang dimock, dan `/api`
 *      yang PERSIS ada di allowlist yang boleh lewat. Sisanya di-abort.
 *   3. Audit yang bisa di-assert spec, sehingga "hermetic" dibuktikan, bukan
 *      diklaim.
 *
 * Catatan: spec pemanggil wajib menjalankan `assertLocalDevOnlyTarget()` (dari
 * `sidakJadwalShiftingHarness.ts`) di `beforeAll` sebelum memakai harness ini,
 * supaya target terbukti dev-server lokal. Duplikasi tiga salinan preflight itu
 * dicatat sebagai temuan terpisah.
 */

import { expect, type Page, type Route } from "@playwright/test";
import { installMockAuthSession, type MockAuthOptions } from "./mockAuth";
import { E2E_SUPABASE_URL } from "./e2eTargets";

export const APP_ORIGIN = process.env.E2E_APP_ORIGIN ?? "http://localhost:3005";
const APP_URL = new URL(APP_ORIGIN);
const SUPABASE_ORIGIN = E2E_SUPABASE_URL;

/**
 * Host aset pihak ketiga yang memang dirujuk markup index/landing.
 *
 * Tetap DIBLOKIR (tidak ada egress); hanya tidak dihitung sebagai temuan
 * `blockedExternal`, karena aset dekoratif yang sudah diketahui bukan traffic
 * aplikasi. Host di luar daftar ini tetap menggagalkan `expectHermetic`.
 */
const DEFAULT_EXPECTED_ASSET_HOSTS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

export type ApiMock = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** pathname saja, tanpa origin. RegExp diuji terhadap `pathname + search`. */
  path: string | RegExp;
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
};

export type ShellAudit = {
  mockedApi: string[];
  mockedAuth: string[];
  localDev: number;
  blockedApi: string[];
  blockedAuth: string[];
  blockedExternal: string[];
};

export type HermeticShellOptions = {
  /** Route aplikasi yang dibuka, mis. `/dashboard`. */
  path: string;
  /** `/api` yang boleh dijawab. Yang tidak ada di sini akan di-abort. */
  apiMocks?: readonly ApiMock[];
  /**
   * `false` = sengaja TANPA sesi (mode tamu). Saat itu setiap panggilan auth
   * Supabase dicatat sebagai `blockedAuth`, jadi spec tamu yang diam-diam
   * mencoba memakai sesi akan gagal, bukan lulus tanpa bukti.
   */
  auth?: MockAuthOptions | false;
  /**
   * Host aset pihak ketiga tambahan yang dirujuk halaman ini dan boleh diblokir
   * tanpa dihitung sebagai egress tak terduga. Tetap di-abort.
   */
  expectedThirdPartyHosts?: readonly string[];
  /**
   * URL yang ditunggu setelah navigasi. String dicocokkan pada pathname saja
   * (default: pathname `options.path`), karena rute dengan `validateSearch`
   * menormalkan query string saat app mount, mis. `/tna` menjadi
   * `/tna?service=call&...`. Pakai RegExp untuk mencocokkan query.
   */
  waitForUrl?: string | RegExp;
  /**
   * Dipanggil setelah guard terpasang dan sebelum halaman dibuka. Route yang
   * didaftarkan di sini mendahului guard (Playwright memakai route terakhir
   * lebih dulu) dan sudah aktif untuk permintaan pertama halaman.
   */
  beforeNavigate?: (page: Page) => Promise<void>;
};

export function startAudit(): ShellAudit {
  return {
    mockedApi: [],
    mockedAuth: [],
    localDev: 0,
    blockedApi: [],
    blockedAuth: [],
    blockedExternal: [],
  };
}

export function formatAudit(audit: ShellAudit): string {
  return [
    `mockedApi=${JSON.stringify(audit.mockedApi)}`,
    `mockedAuth=${JSON.stringify(audit.mockedAuth)}`,
    `localDev=${audit.localDev}`,
    `blockedApi=${JSON.stringify(audit.blockedApi)}`,
    `blockedAuth=${JSON.stringify(audit.blockedAuth)}`,
    `blockedExternal=${JSON.stringify(audit.blockedExternal)}`,
  ].join(" ");
}

function toJson(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return {
    status,
    contentType: "application/json",
    headers,
    body: JSON.stringify(body),
  };
}

type QuotaModule = "ketik" | "pdkt" | "telefun";

/** GET /me/practice-quota; modules not given are unlimited. */
export function practiceQuotaMock(
  limits: Partial<Record<QuotaModule, { limit: number; used: number }>> = {},
): ApiMock {
  return {
    method: "GET",
    path: "/api/v1/me/practice-quota",
    body: {
      success: true,
      data: (["ketik", "pdkt", "telefun"] as const).map((module) => ({
        module,
        limit: limits[module]?.limit ?? null,
        used: limits[module]?.used ?? 0,
        source: "role",
        ends_on: null,
        resets_at: "2099-01-01T17:00:00.000Z",
      })),
    },
  };
}

const UNLIMITED_PRACTICE_QUOTA = practiceQuotaMock();

/**
 * Daftar tim SIDAK ber-scope yang dibaca halaman SIDAK saat tim belum dipilih
 * (`useSidakDefaultTeam`). Bawaannya "Tim Call", sama dengan daftar tim pada
 * fixture dashboard, jadi tim bawaan halaman tetap sama.
 */
/**
 * TNA phase 6 K42/P-5: the shell asks for the due plan count on every page an
 * admin or trainer opens. Default: zero (no badge). Specs that test the badge
 * pass their own mock first.
 */
export const TNA_DUE_COUNT: ApiMock = {
  method: "GET",
  path: "/api/v1/tna/plans/due-count",
  body: { success: true, data: { count: 0 } },
};

/**
 * For harnesses with their own egress guard: answer the shell's due-count
 * request with zero. Register it AFTER the guard's catch-all route, because
 * Playwright tries the most recently registered route first.
 */
export async function mockTnaDueCount(page: Page, count = 0): Promise<void> {
  await page.route("**/api/v1/tna/plans/due-count", (route) =>
    route.fulfill(toJson({ success: true, data: { count } })),
  );
}

const SIDAK_SCOPED_TEAMS: ApiMock = {
  method: "GET",
  path: "/api/v1/sidak/folders",
  body: {
    success: true,
    data: [{ id: "team-call", name: "Tim Call", parent_id: null }],
  },
};

/**
 * Penugasan ke peserta resmi (plans/markdown/penugasan-peserta-resmi.md):
 * bawaannya belum ada penugasan dan tidak ada email terkunci.
 */
const NO_SIMULATION_ASSIGNMENTS: ApiMock[] = [
  {
    method: "GET",
    path: /^\/api\/v1\/simulation-assignments\/(ketik|telefun)\/status/,
    body: { success: true, data: { assigned: false } },
  },
  {
    method: "GET",
    path: "/api/v1/simulation-assignments/telefun/configuration",
    body: { success: true, data: null },
  },
  {
    method: "GET",
    path: /^\/api\/v1\/simulation-assignments\/(participants|ketik|telefun)$/,
    body: { success: true, data: [] },
  },
  {
    method: "GET",
    path: "/api/v1/pdkt/mailbox/locked",
    body: { success: true, data: [] },
  },
  // Tidak ada ruang nonton yang menampilkan email PDKT yang sedang dibuka.
  {
    method: "POST",
    path: "/api/v1/live-rooms/activity",
    body: { success: true, data: { live: false } },
  },
];

function matchesApiMock(
  mock: ApiMock,
  method: string,
  pathAndSearch: string,
): boolean {
  if (mock.method !== method) return false;
  if (typeof mock.path === "string") {
    return (
      pathAndSearch === mock.path || pathAndSearch.startsWith(`${mock.path}?`)
    );
  }
  return mock.path.test(pathAndSearch);
}

/**
 * Pasang guard + sesi mock, lalu buka `options.path`.
 *
 * Panggil `assertLocalDevOnlyTarget()` di `beforeAll` spec sebelum ini, agar
 * target terbukti dev-server lokal repo ini.
 *
 * @example
 *   test.beforeAll(() => assertLocalDevOnlyTarget());
 *   const audit = await openHermeticShell(page, { path: "/dashboard" });
 */
export async function openHermeticShell(
  page: Page,
  options: HermeticShellOptions,
): Promise<ShellAudit> {
  const authPayload =
    options.auth === false
      ? null
      : await installMockAuthSession(page, options.auth);
  // Spec yang tidak menguji batas latihan melihat akun tanpa batas, dan halaman
  // SIDAK mendapat daftar tim bawaan. Mock milik spec dicocokkan lebih dulu,
  // jadi spec yang menguji keduanya tetap bisa menggantinya.
  const apiMocks = [
    ...(options.apiMocks ?? []),
    UNLIMITED_PRACTICE_QUOTA,
    SIDAK_SCOPED_TEAMS,
    TNA_DUE_COUNT,
    ...NO_SIMULATION_ASSIGNMENTS,
  ];
  const expectedAssetHosts = new Set([
    ...DEFAULT_EXPECTED_ASSET_HOSTS,
    ...(options.expectedThirdPartyHosts ?? []),
  ]);
  const audit = startAudit();

  await page.route("**/*", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const pathAndSearch = url.pathname + url.search;

    // (1) Origin aplikasi: `/api` wajib lewat allowlist, sisanya aset dev-server.
    if (url.origin === APP_URL.origin) {
      if (url.pathname.startsWith("/api/")) {
        const mock = apiMocks.find((candidate) =>
          matchesApiMock(candidate, method, pathAndSearch),
        );
        if (mock) {
          audit.mockedApi.push(`${method} ${pathAndSearch}`);
          await route.fulfill(
            toJson(mock.body, mock.status ?? 200, mock.headers ?? {}),
          );
          return;
        }
        // Tidak ada fallback ke proxy: request tak dikenal tidak boleh keluar.
        audit.blockedApi.push(`${method} ${pathAndSearch}`);
        await route.abort();
        return;
      }
      audit.localDev += 1;
      await route.continue();
      return;
    }

    // (2) Origin Supabase: hanya tiga jalur auth, dan hanya kalau sesi mock dipasang.
    if (url.origin === SUPABASE_ORIGIN) {
      if (authPayload && url.pathname === "/auth/v1/user") {
        audit.mockedAuth.push(`GET /auth/v1/user`);
        await route.fulfill(toJson({ user: authPayload.authUser }));
        return;
      }
      if (authPayload && url.pathname === "/rest/v1/profiles") {
        audit.mockedAuth.push(`GET /rest/v1/profiles`);
        await route.fulfill(
          toJson([authPayload.authProfile], 200, { "content-range": "0-0/1" }),
        );
        return;
      }
      if (authPayload && url.pathname.startsWith("/auth/v1/token")) {
        audit.mockedAuth.push(`${method} /auth/v1/token`);
        await route.fulfill(
          toJson({
            ...authPayload.authSession,
            user: authPayload.authUser,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          }),
        );
        return;
      }
      audit.blockedAuth.push(`${method} ${pathAndSearch}`);
      await route.abort();
      return;
    }

    // (3) Sisanya: tidak boleh keluar dari mesin.
    if (!expectedAssetHosts.has(url.hostname)) {
      audit.blockedExternal.push(`${method} ${url.origin}${url.pathname}`);
    }
    await route.abort();
  });

  await options.beforeNavigate?.(page);
  await page.goto(options.path);
  const waitFor = options.waitForUrl ?? options.path;
  if (typeof waitFor === "string") {
    const pathname = new URL(waitFor, "http://localhost").pathname;
    await page.waitForURL((url) => url.pathname === pathname);
  } else {
    await page.waitForURL(waitFor);
  }
  return audit;
}

/**
 * Assertion standar: tidak ada `/api` yang di-abort, tidak ada host luar yang
 * disentuh. Dipakai setiap spec hermetic supaya klaim "tidak menyentuh backend"
 * dan "tidak ada egress" selalu diuji, bukan hanya ditulis di komentar.
 */
export function expectHermetic(audit: ShellAudit): void {
  expect(
    audit.blockedApi,
    `ada /api yang tidak dimock sehingga di-abort: ${audit.blockedApi.join(" | ")}`,
  ).toEqual([]);
  expect(
    audit.blockedExternal,
    `ada egress non-lokal yang diblokir: ${audit.blockedExternal.join(" | ")}`,
  ).toEqual([]);
  expect(
    audit.blockedAuth,
    `ada jalur auth Supabase yang tidak dimock: ${audit.blockedAuth.join(" | ")}`,
  ).toEqual([]);
}

/**
 * Tunggu sampai halaman benar-benar memanggil endpoint yang diharapkan.
 *
 * `expectHermetic` yang dipanggil terlalu dini bisa lulus secara palsu: fetch
 * awal aplikasi masih berjalan, jadi `blockedApi` masih kosong bukan karena tidak
 * ada yang bocor, tetapi karena belum ada request sama sekali. Polling ini
 * membuktikan request-nya memang terjadi lebih dulu.
 */
export async function waitForMockedApi(
  audit: Pick<ShellAudit, "mockedApi">,
  expected: readonly string[],
  timeoutMs = 15000,
): Promise<void> {
  await expect
    .poll(
      () =>
        expected.filter((needle) =>
          audit.mockedApi.some((entry) => entry.includes(needle)),
        ).length,
      { timeout: timeoutMs },
    )
    .toBe(expected.length);
}
