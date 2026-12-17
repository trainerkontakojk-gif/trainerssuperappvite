import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";

/**
 * Guard akses klien ke tabel data sampling QA `qa_sampling`
 * (plans/markdown/sidak-data-sampling.md). Supabase lokal disposable saja.
 *
 * Tabel ini menyimpan setiap layanan yang diambil sampel QA (dengan atau tanpa
 * temuan), terhubung ke agen di Profiler. Hanya backend (service role) yang
 * membaca dan menulis; data konsumen tidak disimpan, tetapi nomor tiket dan
 * status hadir agen tetap bukan untuk klien.
 *
 * Kontrak:
 * - tanpa privilege `anon` dan `authenticated`, RLS aktif, tanpa policy
 *   permissive; `service_role` punya akses penuh;
 * - anon, agent, trainer, dan admin ditolak `42501` untuk SELECT, INSERT,
 *   UPDATE, DELETE lewat PostgREST, dan baris tidak berubah;
 * - service role bisa menulis, dan impor ulang baris yang sama (kunci alami
 *   periode, kanal, agen, tanggal sampel, tiket) memperbarui, bukan menggandakan.
 */

const env = readLoopbackEnv();
const ns = `qs-lock-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const ROLES = ["agent", "trainer", "admin"] as const;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<(typeof ROLES)[number], Identity>;
const seeded = { pesertaId: randomUUID(), periodId: "", rowId: "" };

function asUser(token: string | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(token
      ? { global: { headers: { Authorization: `Bearer ${token}` } } }
      : {}),
  });
}

function seededState() {
  return runSql(
    env,
    `SELECT coalesce((SELECT status || ':' || coalesce(no_tiket, '-') FROM qa_sampling WHERE id=${quoted(seeded.rowId)}), 'missing')
      || ' rows:' || (SELECT count(*) FROM qa_sampling WHERE peserta_id=${quoted(seeded.pesertaId)});`,
  );
}

const SEEDED_STATE = "diperiksa:L2601000001 rows:1";

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  for (const role of ROLES)
    people[role] = await createUserWithJwt(env, role, ns);
  runSql(
    env,
    `INSERT INTO profiler_folders(name) VALUES ('Batch ${ns}') ON CONFLICT (name) DO NOTHING;
     INSERT INTO profiler_peserta(id,batch_name,nama,tim,jabatan)
     VALUES (${quoted(seeded.pesertaId)},'Batch ${ns}','Agen Sampling ${ns}','Telepon','Agent');
     INSERT INTO qa_periods(year,month) VALUES (2031,3) ON CONFLICT DO NOTHING;`,
  );
  seeded.periodId = runSql(
    env,
    "SELECT id FROM qa_periods WHERE year=2031 AND month=3;",
  ).trim();
  seeded.rowId = runSql(
    env,
    `INSERT INTO qa_sampling(period_id, peserta_id, kanal, service_type, tl_kode, tanggal_sampel, tanggal_layanan, status, no_tiket, durasi_detik, sumber_tab, sumber_baris, import_batch)
     VALUES (${quoted(seeded.periodId)}, ${quoted(seeded.pesertaId)}, 'call', 'call', 'MFN', '2031-02-20', '2031-02-19', 'diperiksa', 'L2601000001', 355, 'DATA SAMPLING CALL', 2, ${quoted(ns)})
     RETURNING id;`,
  ).trim();
});

test.afterAll(async () => {
  runSql(
    env,
    `DELETE FROM profiler_peserta WHERE id=${quoted(seeded.pesertaId)};
     DELETE FROM profiler_folders WHERE name='Batch ${ns}';`,
  );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("qa_sampling tertutup untuk anon dan authenticated", () => {
  const table = JSON.parse(
    runSql(
      env,
      `SELECT json_build_object(
         'anon', has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'authenticated', has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
         'serviceRole', has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE'),
         'permissivePolicies', (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.permissive = 'PERMISSIVE'),
         'rls', c.relrowsecurity)
       FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'qa_sampling';`,
    ),
  );
  expect(table).toEqual({
    anon: false,
    authenticated: false,
    serviceRole: true,
    permissivePolicies: 0,
    rls: true,
  });
});

for (const role of ["anon", ...ROLES] as const) {
  test(`${role} tidak bisa membaca atau mengubah qa_sampling lewat PostgREST`, async () => {
    const who = role === "anon" ? null : people[role];
    const db = asUser(who?.token ?? null);

    const read = await db.from("qa_sampling").select("id").eq("id", seeded.rowId);
    expect(read.data, "select").toBeNull();
    expect(read.error?.code, "select").toBe("42501");
    expect(
      (
        await db.from("qa_sampling").insert({
          period_id: seeded.periodId,
          peserta_id: seeded.pesertaId,
          kanal: "call",
          tanggal_sampel: "2031-02-21",
          status: "diperiksa",
          sumber_tab: "Palsu",
          sumber_baris: 3,
          import_batch: "palsu",
        })
      ).error?.code,
      "insert",
    ).toBe("42501");
    expect(
      (
        await db
          .from("qa_sampling")
          .update({ status: "off" })
          .eq("id", seeded.rowId)
      ).error?.code,
      "update",
    ).toBe("42501");
    expect(
      (await db.from("qa_sampling").delete().eq("id", seeded.rowId)).error
        ?.code,
      "delete",
    ).toBe("42501");

    expect(seededState()).toBe(SEEDED_STATE);
  });
}

test("service role menulis, dan impor ulang baris yang sama memperbarui tanpa menggandakan", async () => {
  const admin = createAdmin(env);
  const row = {
    period_id: seeded.periodId,
    peserta_id: seeded.pesertaId,
    kanal: "call",
    service_type: "call",
    tanggal_sampel: "2031-02-21",
    status: "off",
    keterangan: "OFF",
    sumber_tab: "DATA SAMPLING CALL",
    sumber_baris: 3,
    import_batch: ns,
  };
  const first = await admin.from("qa_sampling").insert(row).select("id").single();
  expect(first.error).toBeNull();

  const again = await admin
    .from("qa_sampling")
    .upsert(
      { ...row, status: "cuti", keterangan: "CUTI" },
      { onConflict: "period_id,kanal,peserta_id,tanggal_sampel,tiket_kunci" },
    )
    .select("id, status")
    .single();
  expect(again.error).toBeNull();
  expect(again.data).toEqual({ id: first.data!.id, status: "cuti" });

  const removed = await admin.from("qa_sampling").delete().eq("id", first.data!.id);
  expect(removed.error).toBeNull();
  expect(seededState()).toBe(SEEDED_STATE);
});

test("kanal dan status di luar daftar ditolak database", () => {
  const result = runSql(
    env,
    `DO $$
     DECLARE errors int := 0;
     BEGIN
       BEGIN
         INSERT INTO qa_sampling(period_id, peserta_id, kanal, tanggal_sampel, status, sumber_tab, sumber_baris, import_batch)
         VALUES (${quoted(seeded.periodId)}, ${quoted(seeded.pesertaId)}, 'telepon', '2031-02-22', 'diperiksa', 'x', 1, 'x');
       EXCEPTION WHEN check_violation THEN errors := errors + 1;
       END;
       BEGIN
         INSERT INTO qa_sampling(period_id, peserta_id, kanal, tanggal_sampel, status, sumber_tab, sumber_baris, import_batch)
         VALUES (${quoted(seeded.periodId)}, ${quoted(seeded.pesertaId)}, 'call', '2031-02-22', 'libur', 'x', 1, 'x');
       EXCEPTION WHEN check_violation THEN errors := errors + 1;
       END;
       IF errors <> 2 THEN RAISE EXCEPTION 'hanya % dari 2 baris salah yang ditolak', errors; END IF;
     END $$;
     SELECT 'rows:' || (SELECT count(*) FROM qa_sampling WHERE peserta_id=${quoted(seeded.pesertaId)});`,
  );
  expect(result.trim()).toBe("rows:1");
});
