# Cabut `read_all` di `qa_temuan`, `profiler_peserta`, dan `profiler_folders`

- **Risk lane:** Lane D — RLS dan migration.
- **Tanggal rencana:** 2026-11-30. **Baseline:** `a745bd18` (`main`).

## Requirement

Readback prod (`ruosnjmtywcrghjgqugz`, 2026-11-30) atas policy tiga tabel SIDAK/Profiler:

- `profiler_folders`: `read_all` (SELECT, `auth.role() = 'authenticated'`) dan `write_trainer` (ALL, admin/trainer).
- `profiler_peserta`: `read_all`, `write_trainer`, plus dua policy yang tidak ada di migration repo: "Leaders can view profiler_peserta" (SELECT, `get_auth_role() = 'leader' AND leader_can_access_peserta(id, 'ktp')`) dan "Trainers can manage profiler_peserta" (ALL, `get_auth_role()` trainer/trainers/admin).
- `qa_temuan`: `read_all`, `write_trainer`, plus "Agents can view own qa_temuan" (agent, lewat `profiler_peserta.email_ojk`), "Leaders can view qa_temuan" (`leader_can_access_sidak_temuan`), dan "Trainers can manage qa_temuan".
- Tidak ada satu pun `read_admin_trainer` di ketiga tabel. Artinya `015_tighten_sidak_rls.sql`, yang mengganti `read_all` dengan `read_admin_trainer`, tidak pernah berlaku di prod.
- Grant: `authenticated=arwdDxtm`, `anon` tanpa grant. RLS aktif.

Karena policy permissive digabung dengan OR, `read_all` membuat setiap user login (termasuk agent dan leader) bisa membaca seluruh `qa_temuan` (~8.9k baris) dan seluruh `profiler_peserta` lewat PostgREST, termasuk `no_ktp`, `no_npwp`, `nomor_rekening`, `nama_bank`, `alamat_tinggal`, `tgl_lahir`, dan kontak darurat.

Pemakaian aplikasi (diperiksa 2026-11-30):

- Semua pembacaan ketiga tabel dengan JWT user ada di route yang capability-nya hanya admin/trainer: TNA (`tna.read`/`tna.write`), EFEK, heatmap SIDAK tanpa filter scope, dan `GET /profiler/peserta/options` (`simulation.subject.select`), juga pemilihan subjek PDKT (`resolveRequestSimulationSubject`, admin/trainer).
- Leader memakai `supabaseAdmin` plus scope di backend. Agent membaca KTP sendiri lewat `GET /profiler/me` (`supabaseAdmin`, `akun_id`).
- Jadi tidak ada jalur aplikasi yang bergantung pada `read_all`. Admin dan trainer tetap bisa membaca lewat `write_trainer` dan `read_admin_trainer`.

Setelah perubahan ini:

- Ketiga tabel tidak punya `read_all`, dan masing-masing punya `read_admin_trainer` seperti di `015`.
- Agent dan leader yang memanggil PostgREST langsung tidak melihat baris di luar policy sempit mereka. Di replay lokal, yang tidak punya policy prod-only, hasilnya 0 baris.
- Admin dan trainer tetap membaca ketiga tabel dengan JWT sendiri. `GET /profiler/peserta/options` tetap mengembalikan peserta untuk trainer dan admin, dan `GET /profiler/me` tetap mengembalikan peserta milik agent.

## Design

- Migration `20261130140000_sidak_profiler_read_all_lockdown.sql`, idempoten. Untuk setiap tabel: `DROP POLICY IF EXISTS read_all`, `DROP POLICY IF EXISTS read_admin_trainer`, lalu `CREATE POLICY read_admin_trainer` dengan definisi yang sama persis dengan `015`. Tidak ada perubahan grant atau data.
- Policy prod-only ("Leaders can view …", "Agents can view own …", "Trainers can manage …") sengaja tidak disentuh. Semuanya sempit, tidak dipakai jalur aplikasi, dan di luar lingkup permintaan ini. Selisihnya dilaporkan sebagai drift sisa. Setelah perubahan ini, "Agents can view own qa_temuan" praktis mati karena subquery `profiler_peserta` di dalamnya ikut terkena RLS agent.
- Rollback no-op (`SELECT 1`). Keadaan kanonis hasil replay sebelum migration ini sudah tanpa `read_all` dan dengan `read_admin_trainer` dari `015`, dan migration ini menghasilkan keadaan yang sama. Membuat ulang `read_all` justru akan membuka kebocoran yang tidak pernah ada di replay. Karena rollback trivial, round-trip rollback ke RED tidak dijalankan.
- Guard E2E `apps/web/e2e/sidak-profiler-read-lockdown-api.spec.ts` (project `sidak-profiler-read-lockdown-real-backend`):
  - katalog: policy SELECT/ALL di setiap tabel tepat `read_admin_trainer` dan `write_trainer`;
  - anon ditolak `42501`; agent dan leader mendapat 0 baris untuk folder, dua peserta, dan dua temuan milik test, termasuk peserta yang tertaut ke akun agent itu sendiri;
  - trainer dan admin melihat seluruh baris milik test lewat PostgREST;
  - `GET /profiler/peserta/options` mengembalikan kedua peserta untuk trainer dan admin dan 403 untuk agent; `GET /profiler/me` mengembalikan peserta milik agent.
- Supabase lokal tidak punya drift prod, jadi RED dibuktikan dengan memasang drift prod di database lokal (skrip scratchpad: hapus `read_admin_trainer`, buat `read_all`), lalu GREEN di atas drift, lalu replay bersih GREEN.

## Tasklist

- [x] Tulis spec dan jalankan RED di Supabase lokal yang diberi drift prod. Hasil: 3 gagal (katalog policy berisi `read_all`; agent dan leader membaca baris milik test), 4 lulus (anon ditolak, trainer/admin membaca, jalur aplikasi jalan).
- [x] Tulis migration, rollback no-op, dan baris README rollback.
- [x] GREEN di atas drift 7/7 (migration diterapkan tiga kali tanpa error), lalu replay bersih `bash scripts/integration/supabase-bootstrap.sh` (versi `20261130140000` tercatat) dan GREEN 7/7.
- [x] Perbarui `docs/database.md` (matriks RLS `qa_temuan`, `profiler_peserta`, `profiler_folders`, catatan drift prod, dan nama policy di catatan tanggal bisnis `qa_temuan`).
- [x] Review thermo-nuclear (PASS; satu-satunya view yang bergantung, `monitoring_sessions`, hanya bisa dibaca service_role; tidak ada kode yang memanggil fungsi prod-only), `pnpm --filter @trainers/web typecheck`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, changelog, commit, push.
- [x] Fajar menerapkan migration ke prod 2026-11-30 (`supabase db push --remote`; dry-run hanya berisi migration ini; CI `0cb6bbfd` sukses sebelumnya). Readback prod sesudahnya: tidak ada `read_all` di ketiga tabel; `read_admin_trainer` (SELECT) dan `write_trainer` (ALL) ada di ketiganya; policy prod-only tetap ("Leaders can view profiler_peserta", "Trainers can manage profiler_peserta", "Agents can view own qa_temuan", "Leaders can view qa_temuan", "Trainers can manage qa_temuan"); RLS aktif dan ACL tidak berubah (`postgres`, `authenticated`, `service_role` = `arwdDxtm`); versi `20261130140000` tercatat di `schema_migrations`; jumlah baris 8.943 `qa_temuan` dan 143 `profiler_peserta`.
