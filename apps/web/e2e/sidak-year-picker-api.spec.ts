import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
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
 * Pilihan tahun SIDAK (`availableYears`) di `GET /api/v1/sidak/dashboard` dan
 * `GET /api/v1/sidak/agents/:id`. Backend NYATA in-process + Supabase lokal
 * disposable.
 *
 * Kontrak: daftar tahun berasal dari periode QA, bukan dari baris tahun yang
 * sedang dibuka. Saat tahun terbaru dibuka, tahun lama yang punya periode
 * (mis. impor Rekap QA 2025) tetap bisa dipilih, dan sebaliknya.
 *
 * Fixture memakai tahun lampau 2021 dan 2022 dan folder unik per run, lalu
 * dibersihkan di `afterAll`.
 *
 * Tahun depan: periode QA Januari mulai 16 Desember tahun sebelumnya, jadi
 * di pertengahan Desember temuan tahun depan sudah masuk. Tahun depan yang
 * punya periode harus bisa dipilih. Tahun yang lebih jauh (periode salah
 * input) tidak ditawarkan kecuali sedang dibuka.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const OLD_YEAR = 2021;
const NEW_YEAR = 2022;
const THIS_YEAR = new Date().getFullYear();
const NEXT_YEAR = THIS_YEAR + 1;
const FAR_YEAR = THIS_YEAR + 3;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;

let app: Hono;
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
const created = {
  folderName: `e2e-sidak-years-${ns}`,
  folderId: null as string | null,
  yearId: null as string | null,
  yearCreated: false,
  pesertaId: null as string | null,
  periodIds: [] as string[],
  /** Periode tahun depan dan tahun jauh; hanya yang dibuat spec ini dihapus. */
  futurePeriodIds: {} as Record<number, string>,
  createdFuturePeriodIds: [] as string[],
};

async function getData(path: string) {
  const response = await tnaApiRequest(app, `http://localhost${path}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${trainer.token}` },
  });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.success).toBe(true);
  return body.data as { availableYears: number[] };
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

  trainer = await createUserWithJwt(env, "trainer", `sidak-years-${ns}`);

  const indicator = sqlOne(
    env,
    `SELECT id FROM qa_indicators WHERE service_type='call' AND is_active ORDER BY sort_order, name LIMIT 1;`,
  );

  for (const year of [OLD_YEAR, NEW_YEAR]) {
    const existing = runSql(
      env,
      `SELECT id FROM qa_periods WHERE year=${year} AND month=1;`,
    );
    if (existing) throw new Error(`Periode 1/${year} sudah ada.`);
    created.periodIds.push(
      sqlOne(
        env,
        `INSERT INTO qa_periods (month, year) VALUES (1, ${year}) RETURNING id;`,
      ),
    );
  }

  for (const year of [NEXT_YEAR, FAR_YEAR]) {
    const existing = runSql(
      env,
      `SELECT id FROM qa_periods WHERE year=${year} AND month=1;`,
    );
    if (existing) {
      created.futurePeriodIds[year] = existing;
    } else {
      const id = sqlOne(
        env,
        `INSERT INTO qa_periods (month, year) VALUES (1, ${year}) RETURNING id;`,
      );
      created.futurePeriodIds[year] = id;
      created.createdFuturePeriodIds.push(id);
    }
  }

  const existingYear = runSql(
    env,
    `SELECT id FROM profiler_years WHERE year=${NEW_YEAR};`,
  );
  if (existingYear) {
    created.yearId = existingYear;
  } else {
    created.yearId = sqlOne(
      env,
      `INSERT INTO profiler_years (year, label) VALUES (${NEW_YEAR}, 'E2E ${NEW_YEAR}') RETURNING id;`,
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
     VALUES (${quoted(created.folderName)}, ${quoted(`Agen Tahun ${ns}`)}, 'Tim Uji', 'Agent', 1)
     RETURNING id;`,
  );

  const periodByYear: [number, string][] = [
    [OLD_YEAR, created.periodIds[0]!],
    [NEW_YEAR, created.periodIds[1]!],
    [NEXT_YEAR, created.futurePeriodIds[NEXT_YEAR]!],
  ];
  const rows = periodByYear.map(
    ([year, periodId]) =>
      `(${quoted(created.pesertaId!)},${quoted(periodId)},${quoted(indicator)},'call',${quoted(`E2E-${ns}-${year}`)},false,0,'E2E temuan',${year})`,
  );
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
  const periodIds = [...created.periodIds, ...created.createdFuturePeriodIds];
  if (periodIds.length)
    runSql(
      env,
      `DELETE FROM qa_periods WHERE id IN (${periodIds.map(quoted).join(",")});`,
    );
  if (trainer) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(
      trainer.userId,
    );
    expect(error).toBeNull();
  }
});

for (const year of [NEW_YEAR, OLD_YEAR]) {
  test(`dashboard tahun ${year}: kedua tahun bisa dipilih`, async () => {
    const search = new URLSearchParams({
      service_type: "call",
      folder_ids: created.folderId!,
      year: String(year),
    });
    const data = await getData(`/api/v1/sidak/dashboard?${search}`);
    expect(data.availableYears).toContain(NEW_YEAR);
    expect(data.availableYears).toContain(OLD_YEAR);
    expect(data.availableYears.indexOf(NEW_YEAR)).toBeLessThan(
      data.availableYears.indexOf(OLD_YEAR),
    );
  });

  test(`detail agent tahun ${year}: kedua tahun bisa dipilih`, async () => {
    const data = await getData(
      `/api/v1/sidak/agents/${created.pesertaId}?year=${year}&service_type=call`,
    );
    expect(data.availableYears).toContain(NEW_YEAR);
    expect(data.availableYears).toContain(OLD_YEAR);
  });
}

for (const year of [THIS_YEAR, NEXT_YEAR]) {
  test(`detail agent tahun ${year}: tahun depan yang punya periode bisa dipilih`, async () => {
    const data = await getData(
      `/api/v1/sidak/agents/${created.pesertaId}?year=${year}&service_type=call`,
    );
    expect(data.availableYears).toContain(NEXT_YEAR);
    expect(data.availableYears).toContain(THIS_YEAR);
    expect(data.availableYears).toContain(NEW_YEAR);
    expect(data.availableYears).not.toContain(FAR_YEAR);
    expect(data.availableYears.indexOf(NEXT_YEAR)).toBeLessThan(
      data.availableYears.indexOf(THIS_YEAR),
    );
  });

  test(`dashboard tahun ${year}: tahun depan yang punya periode bisa dipilih`, async () => {
    const search = new URLSearchParams({
      service_type: "call",
      folder_ids: created.folderId!,
      year: String(year),
    });
    const data = await getData(`/api/v1/sidak/dashboard?${search}`);
    expect(data.availableYears).toContain(NEXT_YEAR);
    expect(data.availableYears).not.toContain(FAR_YEAR);
  });
}

test("detail agent tahun depan memuat temuan tahun depan", async () => {
  const data = (await getData(
    `/api/v1/sidak/agents/${created.pesertaId}?year=${NEXT_YEAR}&service_type=call`,
  )) as unknown as { temuan: { no_tiket: string | null }[] };
  expect(data.temuan.map((row) => row.no_tiket)).toContain(
    `E2E-${ns}-${NEXT_YEAR}`,
  );
});
