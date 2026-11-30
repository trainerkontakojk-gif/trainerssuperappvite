# Kunci akses langsung ke `activity_logs`

- **Risk lane:** Lane D — RLS, grant, dan migration.
- **Tanggal rencana:** 2026-11-30. **Baseline:** `85d3e585` (`main`).

## Requirement

Prod (`ruosnjmtywcrghjgqugz`, readback 2026-11-30) punya enam policy `activity_logs` yang tidak dibuat migration repo, ditambah grant `authenticated=arwdDxtm`. Akibatnya setiap user login, termasuk agent, bisa membaca, mengubah, dan menghapus seluruh log aktivitas semua user lewat PostgREST (`anon key` + JWT sendiri). Migration `004_admin_core.sql` hanya memberi `SELECT, INSERT` dan satu policy trainer/admin `FOR ALL`.

Setelah perubahan ini:

- `anon` dan `authenticated` tidak punya privilege apa pun pada `public.activity_logs`, dan tabel tidak punya policy, sehingga PostgREST dengan JWT user ditolak (`42501`) untuk SELECT, INSERT, UPDATE, dan DELETE, termasuk untuk trainer dan admin.
- Jalur yang sah tetap jalan: backend (`logActivity`, `getActivityLogs`, `admin-user-service`, `temuan-service`) memakai `supabaseAdmin` (service_role), dan trigger `log_ketik/pdkt/telefun_activity` adalah SECURITY DEFINER milik `postgres`.
- Migration menghapus semua policy tabel ini secara dinamis, jadi nama policy drift prod ikut terhapus tanpa perlu ditulis satu per satu.

## Design

- Migration `20261130120000_activity_logs_lockdown.sql`: loop `pg_policies` untuk `public.activity_logs` dan `DROP POLICY`; `ENABLE ROW LEVEL SECURITY`; `REVOKE ALL ... FROM PUBLIC, anon, authenticated`; `GRANT ALL ... TO service_role`. Idempoten.
- Rollback mengembalikan keadaan kanonis `004` (grant `SELECT, INSERT` untuk `authenticated` dan policy "Admin and trainers select and insert activity logs"), bukan drift prod yang rentan. Tidak ada data yang hilang ke dua arah.
- Readback prod 2026-11-30: tidak ada fungsi lain, view, atau materialized view yang menyebut `activity_logs` selain tiga trigger di atas. Kode `apps/web`, `apps/telefun`, `packages`, dan `scripts` tidak menyentuh tabel ini.
- Guard E2E `apps/web/e2e/activity-logs-lockdown-api.spec.ts` (project `activity-logs-lockdown-real-backend`). Supabase lokal tidak punya drift prod, jadi RED dibuktikan dengan memasang drift prod di database lokal dulu.

## Tasklist

- [x] Tulis spec dan jalankan RED di Supabase lokal yang diberi drift prod. Hasil: 4 gagal, 2 lulus. Agent, trainer, dan admin membaca baris log milik user lain lewat PostgREST, dan `authenticated` masih punya privilege. `anon` sudah ditolak, dan jalur backend sudah jalan.
- [x] Tulis migration, rollback, dan baris README rollback.
- [x] GREEN di atas drift (6/6; migration dijalankan dua kali tanpa error). Rollback mengembalikan ACL `authenticated=ar` plus policy `004`, dan spec kembali RED (4 gagal). Replay bersih menerapkan migration, lalu spec 6/6, `prod-parity-triggers-real-backend` 9/9, dan `user-controls-real-backend` 10/10.
- [x] Review thermo-nuclear, gate root, changelog, commit, push.
- [x] Fajar menerapkan migration ke prod 2026-11-30 (`supabase db push --linked`; dry-run hanya berisi migration ini). Readback prod sesudahnya: 0 policy, ACL `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`, `authenticated` dan `anon` tanpa SELECT, versi migration terakhir `20261130120000`.
