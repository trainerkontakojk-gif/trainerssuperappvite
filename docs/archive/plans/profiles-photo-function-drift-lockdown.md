# Tutup drift prod: foto Profiler, `profiles`, dan fungsi/tabel prod-only

- **Risk lane:** Lane D — RLS, grant, dan migration.
- **Tanggal rencana:** 2026-12-01. **Baseline:** `b2aeb72d` (`main`).
- **Sumber:** audit read-only prod lawan replay repo 2026-12-01 (temuan P1, P2, P3), dibaca ulang hari yang sama sebelum perubahan ini.

## Requirement

Readback prod (`ruosnjmtywcrghjgqugz`, 2026-12-01):

- **P1 — `storage.objects`, bucket public `profiler-foto` (163 objek):**
  - Ada dua policy SELECT untuk role `public` dengan `bucket_id = 'profiler-foto'`:
    - "Public Read for Profiler" (prod-only);
    - "Public can read profiler photos" (dari `20260604100000_restore_profiler_foto_bucket.sql`).
  - Akibatnya siapa pun yang memegang anon key bisa me-list dan mengunduh semua foto peserta lewat endpoint list/authenticated.
  - "Manage Profiler Foto" (ALL, `public`, `lower(get_auth_role()) IN ('trainer','leader')`) memberi leader dan trainer hak tulis/hapus langsung.
  - Aplikasi mengunggah lewat service role (`apps/api/src/services/profiler-photo-upload.ts`) dan membaca lewat URL public (`/storage/v1/object/public/...`), yang untuk bucket public tidak melewati RLS. Tidak ada kode web yang menyentuh bucket ini.
- **P2 — `public.profiles`:**
  - `authenticated` punya UPDATE di seluruh tabel; efek `016_harden_profiles_rls.sql` (`REVOKE UPDATE`, `GRANT UPDATE (full_name)`) tidak ada. Trigger `guard_profile_sensitive_columns` menjaga `role`/`status`/`is_deleted`/`active_until`, tetapi user bisa mengganti `email` miliknya sendiri. Admin melihat email itu, dan email itu juga dipakai untuk saran tautan peserta.
  - Policy prod-only:
    - "Admins can view all profiles", "Trainers can view all profiles", "Leaders can view all profiles" (via `get_auth_role()`);
    - "Users can view own profile";
    - "Users can update own display name";
    - `profiles_insert_policy` (`id = auth.uid()`, tanpa batas role/status);
    - "Users can insert own pending profile" (status pending, role bukan admin).
  - "Leaders can view all profiles" membuka semua profil ke leader. Leader aktif ada 1, ditambah 1 leader pending.
  - Policy repo (`profiles_select_admin`, `profiles_select_own`, `profiles_update_admin`, `profiles_update_own`) juga ada. `profiles_update_own` di prod tidak punya WITH CHECK; untuk UPDATE efeknya sama dengan USING.
- **P3 — fungsi dan tabel prod-only:**
  - Fungsi prod-only, semuanya bisa di-EXECUTE oleh `PUBLIC`/`anon`/`authenticated`:
    - DEFINER: `get_auth_role()`, `is_approved_trainer()`, `is_super_admin()`, `leader_can_access_peserta(uuid,text)`, `leader_can_access_sidak_temuan(uuid,text)`, `leader_has_scope_value(text,text,text)`, `publish_rule_version` ×2 (mengubah `qa_service_rule_versions`, dengan cek role admin/trainer di dalam);
    - INVOKER: RPC SIDAK lama (`_qa_session_scores`, `get_agent_list_with_scores`, `get_qa_agent_directory_summary`, `get_qa_dashboard_data`, `get_qa_dashboard_range_data`, `get_qa_dashboard_range_trend_data`, `get_qa_trend_data`, `qa_score_agent`) dan `get_upcoming_birthdays`.
  - Tidak ada kode repo yang memanggil fungsi-fungsi ini. Policy yang bergantung padanya hanya: policy profil (dihapus di sini), "Manage Profiler Foto" (dihapus di sini), dan policy prod-only `{authenticated}` di `profiler_peserta`/`qa_temuan` (tetap).
  - Tabel prod-only tanpa policy (deny-all lewat RLS) tetapi dengan grant penuh ke `anon`/`authenticated`: `ketik_personas`, `ketik_scenarios`, `pdkt_scenarios`, `qa_findings`, `qa_indicators_backup`, `qa_temuan_backup`. Tidak ada view yang bergantung padanya.

Pemakaian aplikasi (diperiksa 2026-12-01):

- `profiles` dengan JWT user hanya dipakai untuk:
  - membaca profil sendiri (`authMiddleware`, `fetchAuthProfile`, `waiting-approval`);
  - update `full_name` sendiri (`/account`);
  - insert profil pending saat signup (`AuthModal`). Signup menganggap `23505` (duplikat) sukses, karena `handle_new_user` sudah membuat barisnya.
- Semua pembacaan dan mutasi profil lintas user di backend memakai service role.
- Repo tidak punya policy INSERT untuk `profiles`. Di replay lokal, insert signup itu ditolak `42501` dan memunculkan pesan "Terjadi masalah jaringan saat mendaftar" kepada user. Di prod insert lolos karena ada policy insert prod-only.

Setelah perubahan ini:

- `profiler-foto` tidak punya policy SELECT/ALL. anon, agent, leader, dan trainer mendapat list kosong dan tidak bisa mengunggah atau menghapus langsung. URL public tetap menyajikan foto. Unggahan tetap lewat backend (service role); aplikasi tidak menghapus foto. Policy upload/update trainer dari repo tetap ada.
- `profiles`:
  - policy tepat empat policy repo plus "Users can insert own pending profile" (sekarang dikodifikasi di repo);
  - `authenticated` tidak punya UPDATE tingkat tabel, hanya UPDATE kolom `full_name`. Update email sendiri ditolak `42501`, update `full_name` sendiri tetap jalan;
  - leader dan agent hanya membaca profil sendiri, trainer dan admin membaca semua;
  - insert profil sendiri sebagai pending/agent menghasilkan `23505` (bukan `42501`), sedangkan insert dengan role admin, status aktif, atau id lain ditolak `42501`.
- Fungsi prod-only tidak bisa di-EXECUTE `anon`. `publish_rule_version` hanya untuk service role. Enam tabel prod-only tidak punya grant ke `anon`/`authenticated`. Datanya tetap ada.

## Design

- **Migration** `20261201090000_profiles_photo_function_drift_lockdown.sql`, idempoten, tanpa perubahan data:
  - **P1:**
    - `DROP POLICY IF EXISTS` untuk "Public Read for Profiler", "Public can read profiler photos", dan "Manage Profiler Foto" di `storage.objects`.
    - Role `postgres` bukan owner `storage.objects`, tetapi `supautils.policy_grants` mengizinkannya untuk `storage.objects`. Jalur yang sama dipakai `20260604100000` untuk membuat policy foto. Setelan prod diperiksa ulang lewat readback sebelum apply.
  - **P2:**
    - `REVOKE UPDATE ON public.profiles FROM authenticated` dan `GRANT UPDATE (full_name)`, sama dengan `016`.
    - `DROP POLICY IF EXISTS` untuk enam policy prod-only (lihat Requirement).
    - Buat ulang `profiles_update_own` dengan WITH CHECK seperti repo.
    - Kodifikasi "Users can insert own pending profile":
      - `auth.uid() = id`;
      - `lower(coalesce(status, 'pending')) = 'pending'`;
      - `coalesce(role, 'agent') IN ('agent','leader','trainer')`;
      - `coalesce(is_deleted, false) = false`.
    - Policy insert di atas setara dengan definisi prod, mengingat CHECK empat role dari `20261006120000`. Literal `agents`/`trainers` dan `<> 'admin'` di definisi prod tidak menambah apa pun.
  - **P3:**
    - Blok `DO` dengan `to_regprocedure`: jika fungsi ada, `REVOKE EXECUTE … FROM PUBLIC, anon` dan `GRANT EXECUTE … TO authenticated, service_role`.
    - `publish_rule_version` ×2: revoke juga dari `authenticated`; hanya service role.
    - `to_regclass` untuk enam tabel: jika ada, `REVOKE ALL … FROM anon, authenticated`.
    - Di replay bersih objek-objek ini tidak ada, jadi blok ini no-op.
  - **Sengaja tidak disentuh:**
    - `reports` (policy SELECT trainer + insert/select own; bucket private dengan 0 objek);
    - `security_rate_limits` (hanya service role);
    - `rls_auto_enable()` (dikelola platform);
    - policy storage `reports`;
    - policy prod-only terlingkup di `profiler_peserta`/`qa_temuan`;
    - data tabel backup prod-only (menghapusnya butuh keputusan terpisah).
- **Rollback** `rollback_20261201090000_….sql`:
  - mengembalikan keadaan repo sebelum migration: membuat ulang "Public can read profiler photos" dari `20260604100000` dan menghapus policy insert `profiles`;
  - tidak membuat ulang drift prod-only (policy terbuka, UPDATE seluruh tabel, EXECUTE anon), karena tidak ada migration yang pernah membuatnya.
- **Guard E2E** `apps/web/e2e/profiles-photo-function-lockdown-api.spec.ts`, project `profiles-photo-function-lockdown-real-backend`:
  - Stack lokal (bootstrap dan CI) berjalan tanpa `storage-api`, jadi perilaku storage diuji lewat SQL di `storage.objects` dengan role yang diganti (`SET LOCAL ROLE anon|authenticated` plus `request.jwt.claims`) dalam transaksi yang selalu di-rollback, seperti `prod-parity-triggers-api.spec.ts`.
  - Katalog: bucket `profiler-foto` tetap `public = true` (URL public tetap menyajikan foto tanpa RLS), dan policy `profiler-foto` tepat INSERT dan UPDATE trainer dari repo.
  - Baris `storage.objects` milik run dibuat sebagai superuser:
    - SELECT sebagai anon, agent, leader, dan trainer kosong;
    - INSERT tanpa `RETURNING` (yang juga butuh policy SELECT): trainer berhasil sebagai kontrol positif, leader ditolak RLS;
    - setelah DELETE sebagai leader, hitung ulang sebagai superuser di transaksi yang sama: foto run tetap ada.
  - Katalog `profiles`: nama dan perintah policy tepat lima; UPDATE `authenticated` hanya kolom `full_name`, tanpa UPDATE tingkat tabel.
  - Perilaku `profiles`:
    - update email sendiri `42501`, update `full_name` sendiri berhasil;
    - leader/agent hanya melihat profil sendiri dari empat user milik run, trainer/admin melihat keempatnya;
    - insert sendiri pending dengan role agent, leader, dan trainer (tiga pilihan form signup) `23505`; role admin, status aktif, dan id lain `42501`.
  - Katalog P3: fungsi prod-only yang ada tidak bisa di-EXECUTE `anon` (`publish_rule_version` juga tidak oleh `authenticated`), dan tabel prod-only yang ada tanpa privilege untuk `anon`/`authenticated`.
  - Jalur aplikasi: `GET /profiler/me` untuk agent tetap 200, yang membuktikan `authMiddleware` masih membaca profil sendiri dengan JWT user.
- **Bukti RED:** replay lokal tidak punya drift prod, jadi drift dipasang di DB lokal dengan skrip scratchpad. Skrip itu:
  - membuat policy storage dan profil prod-only serta `get_auth_role()`;
  - memberi UPDATE seluruh tabel ke `authenticated`;
  - membuat stub fungsi dan tabel prod-only dengan grant prod.

  Urutannya: RED di atas drift, migration (berulang) GREEN di atas drift, replay bersih GREEN, lalu round-trip rollback.

## Bukti

- RED di atas drift: 8 gagal, 1 lulus (`/profiler/me`), masing-masing karena drift yang diharapkan.
- GREEN di atas drift setelah migration diterapkan dua kali: 9/9.
- Replay bersih (`bash scripts/integration/supabase-bootstrap.sh`, exit 0): 9/9.
- Round-trip rollback: 4 gagal, tepat yang diharapkan (policy SELECT public kembali sehingga katalog storage dan list anon gagal; policy insert hilang sehingga katalog `profiles` gagal dan signup mendapat `42501` alih-alih `23505`); 5 lulus.
- Setelah review thermo-nuclear, spec diperketat (INSERT storage tanpa `RETURNING` dengan kontrol positif trainer, foto harus tetap ada setelah DELETE leader, signup `23505` untuk agent/leader/trainer). Ulang: RED di atas drift 8 gagal (leader bisa mengunggah; DELETE leader di atas drift menyisakan 0 foto, dicek terpisah di transaksi yang di-rollback), migration dua kali di atas drift 9/9, replay bersih 9/9.

## Tasklist

- [x] Tulis spec, daftarkan project, pasang drift prod di DB lokal, jalankan RED.
- [x] Tulis migration, rollback, dan baris README rollback.
- [x] GREEN di atas drift (migration diterapkan berulang), replay bersih `bash scripts/integration/supabase-bootstrap.sh` lalu GREEN, round-trip rollback (RED yang diharapkan), replay bersih lagi.
- [x] Perbarui `docs/database.md` (matriks RLS `profiles`, catatan proteksi, Storage, catatan drift) dan `docs/auth-rbac.md` (§7 policy SELECT `profiles`).
- [x] Review thermo-nuclear (NEEDS_FIX, temuan spec dan alasan P3 diperbaiki), `pnpm --filter @trainers/web typecheck`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `node scripts/check-migration-rollbacks.mjs`, `git diff --check`, changelog, commit `f4a6345f`, push (CI sukses).
- [x] Sebelum apply, readback prod hanya-baca (2026-12-01): `supautils.policy_grants` memberi `postgres` hak atas policy `storage.objects` (dan tabel `auth`/`realtime`/`storage` lain), walau `postgres` bukan anggota `supabase_storage_admin`. Policy yang memanggil 15 fungsi prod-only masih hanya "Manage Profiler Foto" (`{public}`, dihapus di sini), tiga policy prod-only `profiles` (dihapus di sini), dan policy `{authenticated}` di `profiler_peserta`/`qa_temuan`. "Users can insert own pending profile" sudah ada di prod sebagai policy prod-only (daftar role termasuk `agents`/`trainers`); migration memakai `DROP POLICY IF EXISTS` sebelum membuatnya. Constraint `profiles_role_check` membatasi role ke `admin`/`trainer`/`leader`/`agent`, jadi tidak ada profil `trainers` yang kehilangan akses saat "Trainers can view all profiles" dihapus. Jumlah profil yang `email`-nya berbeda dari `auth.users`: 0.
- [x] Fajar menerapkan migration ke prod 2026-12-01 (`supabase db push --remote`, bersama `20261201110000`; dry-run hanya berisi dua migration itu). Readback prod sesudahnya: `20261201090000` dan `20261201110000` tercatat di `schema_migrations`; policy `profiler-foto` tinggal "Trainers can upload profiler photos" (INSERT) dan "Trainers can update profiler photos" (UPDATE); `profiles` tinggal `profiles_select_admin`, `profiles_select_own`, `profiles_update_admin`, `profiles_update_own` (USING dan WITH CHECK `auth.uid() = id`), tanpa policy INSERT; `authenticated` tidak punya UPDATE tingkat tabel di `profiles`, hanya UPDATE kolom `full_name`, dan ACL tabel `profiles` untuk `anon`/`authenticated` sama dengan replay lokal; ke-15 fungsi hanya bisa di-EXECUTE `authenticated`, `postgres`, `service_role` (tanpa `anon`/`PUBLIC`); `publish_rule_version` (dua overload) hanya `postgres` dan `service_role`; enam tabel prod-only tanpa ACL untuk `anon`/`authenticated`/`PUBLIC`.
