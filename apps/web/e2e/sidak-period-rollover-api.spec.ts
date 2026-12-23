import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import { withShiftedClock } from "./helpers/shiftedClock";
import { tnaApiRequest } from "./helpers/tnaApi";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

/**
 * Pergantian tahun periode QA SIDAK di API. Backend NYATA in-process +
 * Supabase lokal disposable.
 *
 * Periode Januari mulai 16 Desember tahun sebelumnya karena Desember tutup
 * tanggal 15 WIB. Sejak 16 Desember tahun depan adalah tahun periode
 * berjalan, jadi setiap daftar tahun memuatnya, bulan Januari-nya bisa
 * dipilih, dan Laporan Manajemen serta slide agen menerimanya. Sampai 15
 * Desember pukul 23.59 WIB tahun depan belum bisa dipilih.
 *
 * Jam proses dimajukan ke tahun jauh di depan (`withShiftedClock`), jadi tes
 * ini menjaga setiap pergantian tahun, bukan hanya 2026 ke 2027, dan tetap
 * berlaku di tahun berapa pun CI dijalankan. Periode fixture dibuat bila
 * belum ada dan hanya yang dibuat spec ini dihapus di `afterAll`.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const YEARS = [2035, 2040];
/** Tahun salah input yang jauh di depan; tidak boleh ditawarkan. */
const far = (year: number) => year + 4;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const dec16 = (year: number) => `${year}-12-16T03:00:00.000Z`; // 10.00 WIB
const dec15End = (year: number) => `${year}-12-15T16:59:00.000Z`; // 23.59 WIB

let app: Hono;
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
const created = {
  folderName: `e2e-sidak-rollover-${ns}`,
  folderId: null as string | null,
  yearId: null as string | null,
  yearCreated: false,
  pesertaId: null as string | null,
  periodIds: {} as Record<number, string>,
  createdPeriodIds: [] as string[],
};

async function call(path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await tnaApiRequest(app, `http://localhost${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${trainer.token}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function availableYears(path: string): Promise<number[]> {
  const { status, body } = await call(path);
  expect(status, JSON.stringify(body)).toBe(200);
  return body.data.availableYears as number[];
}

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  trainer = await createUserWithJwt(env, "trainer", `sidak-rollover-${ns}`);

  const indicator = sqlOne(
    env,
    `SELECT id FROM qa_indicators WHERE service_type='call' AND is_active ORDER BY sort_order, name LIMIT 1;`,
  );

  for (const year of YEARS.flatMap((y) => [y + 1, far(y)])) {
    const existing = runSql(
      env,
      `SELECT id FROM qa_periods WHERE year=${year} AND month=1;`,
    );
    if (existing) {
      created.periodIds[year] = existing;
    } else {
      const id = sqlOne(
        env,
        `INSERT INTO qa_periods (month, year) VALUES (1, ${year}) RETURNING id;`,
      );
      created.periodIds[year] = id;
      created.createdPeriodIds.push(id);
    }
  }

  const profilerYear = YEARS[0]!;
  const existingYear = runSql(
    env,
    `SELECT id FROM profiler_years WHERE year=${profilerYear};`,
  );
  if (existingYear) {
    created.yearId = existingYear;
  } else {
    created.yearId = sqlOne(
      env,
      `INSERT INTO profiler_years (year, label) VALUES (${profilerYear}, 'E2E ${profilerYear}') RETURNING id;`,
    );
    created.yearCreated = true;
  }
  created.folderId = sqlOne(
    env,
    `INSERT INTO profiler_folders (name, year_id) VALUES (${quoted(created.folderName)}, ${quoted(created.yearId)}) RETURNING id;`,
  );
  created.pesertaId = sqlOne(
    env,
    `INSERT INTO profiler_peserta (batch_name, nama, tim, jabatan, nomor_urut)
     VALUES (${quoted(created.folderName)}, ${quoted(`Agen Rollover ${ns}`)}, 'Tim Uji', 'Agent', 1)
     RETURNING id;`,
  );

  // Satu temuan di Januari tiap tahun depan, seperti temuan 16 Desember.
  const rows = YEARS.map((year) => {
    const next = year + 1;
    return `(${quoted(created.pesertaId!)},${quoted(created.periodIds[next]!)},${quoted(indicator)},'call',${quoted(`E2E-${ns}-${next}`)},false,0,'E2E temuan',${next})`;
  });
  runSql(
    env,
    `INSERT INTO qa_temuan (peserta_id, period_id, indicator_id, service_type, no_tiket, is_phantom_padding, nilai, ketidaksesuaian, tahun) VALUES ${rows.join(",")};`,
  );

  app = (await import("../../api/src/app")).default as unknown as Hono;
  await resetSidakReferenceCache();
});

test.afterAll(async () => {
  if (created.pesertaId)
    runSql(
      env,
      `DELETE FROM qa_temuan WHERE peserta_id=${quoted(created.pesertaId)};
       DELETE FROM profiler_peserta WHERE id=${quoted(created.pesertaId)};`,
    );
  if (created.folderId)
    runSql(
      env,
      `DELETE FROM profiler_folders WHERE id=${quoted(created.folderId)};`,
    );
  if (created.yearCreated && created.yearId)
    runSql(
      env,
      `DELETE FROM profiler_years WHERE id=${quoted(created.yearId)};`,
    );
  if (created.createdPeriodIds.length)
    runSql(
      env,
      `DELETE FROM qa_periods WHERE id IN (${created.createdPeriodIds.map(quoted).join(",")});`,
    );
  if (trainer) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(
      trainer.userId,
    );
    expect(error).toBeNull();
  }
});

for (const year of YEARS) {
  const next = year + 1;

  test(`16 Desember ${year}: setiap daftar tahun memuat ${next}`, async () => {
    await withShiftedClock(dec16(year), async () => {
      for (const selected of [year, next]) {
        const detail = await availableYears(
          `/api/v1/sidak/agents/${created.pesertaId}?year=${selected}&service_type=call`,
        );
        expect(detail[0]).toBe(next);
        expect(detail).toContain(year);
        expect(detail).not.toContain(far(year));

        const search = new URLSearchParams({
          service_type: "call",
          folder_ids: created.folderId!,
          year: String(selected),
        });
        const dashboard = await availableYears(
          `/api/v1/sidak/dashboard?${search}`,
        );
        expect(dashboard[0]).toBe(next);
        expect(dashboard).toContain(year);
        expect(dashboard).not.toContain(far(year));

        // Pemilih Tahun di halaman Agen memakai daftar dari respons ini.
        const agents = await availableYears(
          `/api/v1/sidak/agents?year=${selected}&show_all=false&month=latest`,
        );
        expect(agents[0]).toBe(next);
        expect(agents).toContain(year);
        expect(agents).not.toContain(far(year));

        // Pemilih Tahun di kartu tren Beranda.
        const trend = await availableYears(
          `/api/v1/sidak/dashboard/trend?year=${selected}&startMonth=1&endMonth=1`,
        );
        expect(trend[0]).toBe(next);
        expect(trend).toContain(year);
        expect(trend).not.toContain(far(year));
      }
    });
  });

  test(`16 Desember ${year}: temuan Januari ${next} terbuka di detail agen`, async () => {
    await withShiftedClock(dec16(year), async () => {
      const { status, body } = await call(
        `/api/v1/sidak/agents/${created.pesertaId}?year=${next}&service_type=call`,
      );
      expect(status, JSON.stringify(body)).toBe(200);
      const temuan = body.data.temuan as { no_tiket: string | null }[];
      expect(temuan.map((row) => row.no_tiket)).toContain(`E2E-${ns}-${next}`);
    });
  });

  test(`16 Desember ${year}: Januari ${next} bisa dipilih, Februari belum`, async () => {
    await withShiftedClock(dec16(year), async () => {
      const january = await call(`/api/v1/sidak/agents?year=${next}&month=1`);
      expect(january.status, JSON.stringify(january.body)).toBe(200);
      const february = await call(`/api/v1/sidak/agents?year=${next}&month=2`);
      expect(february.status).toBe(400);

      const report = await call("/api/v1/sidak/reports/management", {
        method: "POST",
        body: { serviceType: "call", year: next, startMonth: 1, endMonth: 1 },
      });
      expect(report.status, JSON.stringify(report.body)).toBe(200);

      const slides = await call(
        `/api/v1/sidak/agents/${created.pesertaId}/slide-report?year=${next}&service=call&startMonth=1&endMonth=1`,
      );
      expect(slides.status, JSON.stringify(slides.body)).toBe(200);
    });
  });

  test(`15 Desember ${year} pukul 23.59 WIB: ${next} belum bisa dipilih`, async () => {
    await withShiftedClock(dec15End(year), async () => {
      const detail = await availableYears(
        `/api/v1/sidak/agents/${created.pesertaId}?year=${year}&service_type=call`,
      );
      expect(detail[0]).toBe(year);
      expect(detail).not.toContain(next);

      const agents = await availableYears(
        `/api/v1/sidak/agents?year=${year}&show_all=false&month=latest`,
      );
      expect(agents[0]).toBe(year);
      expect(agents).not.toContain(next);

      const trend = await availableYears(
        `/api/v1/sidak/dashboard/trend?year=${year}&startMonth=1&endMonth=12`,
      );
      expect(trend[0]).toBe(year);
      expect(trend).not.toContain(next);

      const january = await call(`/api/v1/sidak/agents?year=${next}&month=1`);
      expect(january.status).toBe(400);
      const december = await call(`/api/v1/sidak/agents?year=${year}&month=12`);
      expect(december.status, JSON.stringify(december.body)).toBe(200);

      const report = await call("/api/v1/sidak/reports/management", {
        method: "POST",
        body: { serviceType: "call", year: next, startMonth: 1, endMonth: 1 },
      });
      expect(report.status).toBe(400);
    });
  });
}
