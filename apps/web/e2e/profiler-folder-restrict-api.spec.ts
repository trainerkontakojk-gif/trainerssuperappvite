import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { readLoopbackEnv, runSql, sqlOne } from "./helpers/sidakRealBackend";

/**
 * Pengaman database untuk "folder berisi peserta tidak bisa dihapus"
 * (keputusan Fajar 2026-12-09; migrasi `profiler_peserta_batch_name_restrict`).
 * Supabase lokal disposable.
 *
 * `profiler_peserta.batch_name` dulu `ON DELETE CASCADE` ke
 * `profiler_folders(name)`, dan `qa_temuan` ber-cascade ke peserta: menghapus
 * folder, tim (lewat `parent_id`), atau tahun (lewat `year_id`) ikut menghapus
 * peserta dan temuan QA mereka. API sudah menolak, tetapi cek-lalu-hapus tidak
 * atomik. Kontrak di database:
 *   - FK `batch_name` = `ON DELETE RESTRICT`, tetap `ON UPDATE CASCADE`;
 *   - hapus folder, tim di atasnya, atau tahunnya gagal `23503` selama masih ada
 *     peserta, dan peserta beserta temuan QA-nya tetap ada;
 *   - ganti nama folder tetap ikut mengubah `batch_name` peserta;
 *   - folder yang sudah kosong tetap bisa dihapus.
 */

const env = readLoopbackEnv();
const ns = `restrict-${randomUUID().slice(0, 8)}`;
const q = (value: string) => `'${value.replace(/'/g, "''")}'`;

const ids = {
  year: randomUUID(),
  team: randomUUID(),
  batch: randomUUID(),
  peserta: randomUUID(),
  period: randomUUID(),
};
const names = { team: `${ns} Tim`, batch: `${ns} Batch` };
let yearValue = 0;

/** Pesan galat psql, atau `null` bila perintah berhasil. */
function sqlError(query: string): string | null {
  try {
    execFileSync(
      "psql",
      [env.dbUrl, "-v", "ON_ERROR_STOP=1", "-q", "-tAc", query],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    return null;
  } catch (error) {
    return String((error as { stderr?: string }).stderr ?? error);
  }
}

const pesertaCount = () =>
  sqlOne(
    env,
    `select count(*) from public.profiler_peserta where id = ${q(ids.peserta)}`,
  );

test.beforeAll(() => {
  yearValue = Number(
    sqlOne(
      env,
      "select min(y) from generate_series(2000, 2100) y where y not in (select year from public.profiler_years)",
    ),
  );
  runSql(
    env,
    `insert into public.profiler_years (id, year, label) values (${q(ids.year)}, ${yearValue}, ${q(ns)});
     insert into public.profiler_folders (id, name, year_id) values (${q(ids.team)}, ${q(names.team)}, ${q(ids.year)});
     insert into public.profiler_folders (id, name, year_id, parent_id) values (${q(ids.batch)}, ${q(names.batch)}, ${q(ids.year)}, ${q(ids.team)});
     insert into public.profiler_peserta (id, batch_name, nama, tim, jabatan) values (${q(ids.peserta)}, ${q(names.batch)}, ${q(`${ns} Agen`)}, 'Telepon', 'agent');`,
  );
});

test.afterAll(() => {
  runSql(
    env,
    `delete from public.profiler_peserta where id = ${q(ids.peserta)};
     delete from public.profiler_years where id = ${q(ids.year)};`,
  );
});

test("FK batch_name: ON DELETE RESTRICT, ON UPDATE CASCADE", () => {
  const rule = sqlOne(
    env,
    `select c.confdeltype::text || c.confupdtype::text
       from pg_constraint c
      where c.conrelid = 'public.profiler_peserta'::regclass
        and c.confrelid = 'public.profiler_folders'::regclass
        and c.contype = 'f'`,
  );
  expect(rule).toBe("rc");
});

test("folder, tim, dan tahun berisi peserta tidak bisa dihapus", () => {
  for (const [label, query] of [
    [
      "folder",
      `delete from public.profiler_folders where id = ${q(ids.batch)}`,
    ],
    ["tim", `delete from public.profiler_folders where id = ${q(ids.team)}`],
    ["tahun", `delete from public.profiler_years where id = ${q(ids.year)}`],
  ] as const) {
    const error = sqlError(query);
    expect(error, label).toContain("violates foreign key constraint");
    expect(pesertaCount(), label).toBe("1");
  }
});

test("ganti nama folder tetap ikut ke peserta", () => {
  const renamed = `${names.batch} Baru`;
  runSql(
    env,
    `update public.profiler_folders set name = ${q(renamed)} where id = ${q(ids.batch)}`,
  );
  expect(
    sqlOne(
      env,
      `select batch_name from public.profiler_peserta where id = ${q(ids.peserta)}`,
    ),
  ).toBe(renamed);
  runSql(
    env,
    `update public.profiler_folders set name = ${q(names.batch)} where id = ${q(ids.batch)}`,
  );
});

test("setelah peserta dipindah, folder kosong bisa dihapus", () => {
  const spare = randomUUID();
  const spareName = `${ns} Cadangan`;
  runSql(
    env,
    `insert into public.profiler_folders (id, name, year_id) values (${q(spare)}, ${q(spareName)}, ${q(ids.year)});
     update public.profiler_peserta set batch_name = ${q(spareName)} where id = ${q(ids.peserta)};`,
  );
  expect(
    sqlError(`delete from public.profiler_folders where id = ${q(ids.team)}`),
  ).toBeNull();
  expect(
    sqlOne(
      env,
      `select count(*) from public.profiler_folders where id in (${q(ids.team)}, ${q(ids.batch)})`,
    ),
  ).toBe("0");
  expect(pesertaCount()).toBe("1");
});
