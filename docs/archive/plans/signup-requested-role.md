# Peran yang diminta saat signup tersimpan di profil pending

- **Risk lane:** Lane D — auth trigger, RLS, dan migration.
- **Tanggal rencana:** 2026-12-01. **Baseline:** `f4a6345f` (`main`).
- **Sumber:** brief sesi induk (bug signup web selalu `agent`), dikonfirmasi di replay lokal bersih hari yang sama.

## Requirement

Bug (replay lokal, `bash scripts/integration/supabase-bootstrap.sh`):

- Form "Minta Akses Baru" (`AuthModal`) menawarkan peran agent, leader, atau trainer.
- `supabase.auth.signUp` tidak membawa peran itu. Trigger `handle_new_user` (`20261006120000`) membuat profil dengan default kolom `role = 'agent'`, status `pending`.
- Insert profil berikutnya dari client (dengan peran pilihan) selalu kena `23505` karena barisnya sudah ada, dan `AuthModal` menganggap `23505` sukses. Hasilnya setiap signup web tersimpan sebagai `agent`.
- Dialog approval admin (`ApproveDialog.tsx`) mengisi peran dari `profiles.role`, jadi leader/trainer yang mendaftar muncul sebagai agent.
- Repro: signup sebagai leader menghasilkan `profiles.role = agent`, `status = pending`; insert client mendapat `409`/`23505`.

Setelah perubahan ini:

- Peran pilihan form tersimpan di profil pending, dibuat oleh trigger dalam transaksi yang sama dengan user Auth.
- `raw_user_meta_data` dikendalikan user (siapa pun dengan anon key bisa memanggil `/auth/v1/signup`), jadi trigger hanya menerima `agent`, `leader`, `trainer`. Nilai lain (termasuk `admin`) dan nilai kosong menjadi `agent`. Status selalu `pending`; kunci metadata lain (`role`, `status`) diabaikan.
- Client tidak lagi menulis `profiles`. Policy "Users can insert own pending profile" (`20261201090000`) tidak punya pemanggil lagi dan dihapus (least privilege); setiap insert langsung ke `profiles` dengan JWT user menjadi `42501`.
- Peran tetap sebatas permintaan: approval admin yang menentukan peran akhir (tidak berubah).

Role yang tersentuh: `anon` (signup Auth), `supabase_auth_admin` (menjalankan trigger, fungsi SECURITY DEFINER), `authenticated` (kehilangan policy INSERT `profiles`). `service_role` tidak berubah. Risiko kehilangan data: tidak ada (tanpa perubahan data; rollback juga tidak menghapus data).

## Design

- **Migration** `supabase/migrations/20261201110000_signup_requested_role.sql`, idempoten:
  - `CREATE OR REPLACE FUNCTION public.handle_new_user()`: insert `id`, `email`, `full_name`, `role` dari `raw_user_meta_data ->> 'requested_role'` bila ada di allowlist (selain itu `agent`), `status = 'pending'`. `SECURITY DEFINER`, `search_path = ''` (body memakai nama berskema; trigger `profiles` mem-pin `search_path` sendiri). ACL fungsi tidak berubah (`CREATE OR REPLACE` mempertahankannya; fungsi trigger tidak bisa dipanggil lewat RPC dan dikecualikan dari guard fungsi terekspos).
  - `DROP POLICY IF EXISTS "Users can insert own pending profile" ON public.profiles`.
  - Kunci metadata `requested_role`, bukan `role`, supaya tidak tertukar dengan klaim/peran yang sudah disetujui.
- **Web** `apps/web/src/components/AuthModal.tsx`: `signUp` mengirim `options.data.requested_role` dari form; insert `profiles` dan penanganan `23505` dihapus. Respons duplikat (`user_already_exists`) tetap ditampilkan sebagai sukses seperti sebelumnya.
- **Urutan deploy:**
  - Web auto-deploy saat push ke `main`; migration diterapkan Fajar kemudian, setelah `20261201090000`.
  - Web baru + DB lama: `requested_role` diabaikan, signup tetap `agent` (sama dengan perilaku sekarang). Tidak ada error.
  - DB baru + tab browser dengan build lama: insert client mendapat `42501` dan form menampilkan error, walau akun dan profil pending sudah dibuat. Hanya tab yang belum dimuat ulang.
- **Prod:** audit read-only 2026-12-01 membandingkan hash setiap fungsi `public` prod dengan replay dan tidak menandai `handle_new_user`, jadi definisi prod sama dengan `20261006120000`. Belum dibaca ulang untuk perubahan ini; baca ulang sebelum apply.
- **Rollback** `supabase/rollbacks/rollback_20261201110000_signup_requested_role.sql`: kembalikan `handle_new_user` versi `20261006120000` dan policy self-insert dari `20261201090000`. Tanpa kehilangan data; signup baru kembali `agent` dengan build web mana pun.
- **Guard E2E:**
  - `apps/web/e2e/auth-signup-requested-role.spec.ts` (browser, config default): form sebagai leader → profil `leader`/`pending`. Panggilan Supabase browser (port mati di `E2E_WEB_SERVER_ENV`) diteruskan ke stack lokal dengan anon key-nya.
  - `apps/web/e2e/auth-signup-requested-role-api.spec.ts`, project `auth-signup-requested-role-real-backend`: allowlist metadata (trainer, leader, admin → agent, nilai asing → agent, kosong → agent; selalu `pending` walau metadata membawa `role: admin`/`status: active`).
  - Helper bersama `apps/web/e2e/helpers/signupRealBackend.ts`.
- **Kontrak test lama yang ikut berubah (bagian dari tugas ini):**
  - `profiles-photo-function-lockdown-api.spec.ts`: katalog `profiles` tanpa policy INSERT; insert sendiri sebagai agent/leader/trainer sekarang `42501`, bukan `23505`.
  - `lifecycle-ui-recovery.spec.ts`: "closing registration still provisions the account profile" mengunci insert client (`profileWrites === 1`). Diganti "closing registration leaves the profile to the auth trigger without late navigation": setelah modal ditutup dan signup selesai, tidak ada tulis `profiles` dari client, metadata membawa `requested_role` pilihan form, dan tidak ada navigasi terlambat.

## Bukti

- RED (replay lokal sebelum migration): browser leader → `agent`; API `trainer` → `agent`; lockdown: katalog masih punya policy INSERT dan insert agent `23505`; lifecycle: `profileWrites: 1`, metadata `undefined`.
- Run RED pertama browser sempat timeout karena Vite dev server cold start (modul selesai dimuat ±17 detik setelah navigasi); run berikutnya gagal konsisten karena alasan yang benar.
- Replay bersih dengan migration (`bash scripts/integration/supabase-bootstrap.sh`, 137 migration): exit 0.
- GREEN API (`--project auth-signup-requested-role-real-backend --project profiles-photo-function-lockdown-real-backend`): exit 0, 10 lulus. GREEN browser (`auth-signup-requested-role.spec.ts` + `lifecycle-ui-recovery.spec.ts`): exit 0, 7 lulus.
- Round-trip rollback (SQL rollback ke DB lokal, exit 0): API kembali gagal 3 dengan alasan RED yang sama; browser kembali leader → `agent` (pesan sukses tetap muncul). Replay bersih lagi: exit 0, `profiles` tanpa policy INSERT, `handle_new_user` `search_path=""`.
- Gate pertama: `pnpm --filter @trainers/web typecheck` dan `pnpm typecheck` gagal di proxy spec browser (tipe header/body `fetch`); diganti `route.fetch` + `route.fulfill({ response })`, lalu kedua typecheck exit 0 dan spec browser + API lulus lagi (7 dan 10). `pnpm lint`, `pnpm build`, `node scripts/check-migration-rollbacks.mjs`, `git diff --check`: exit 0.
- Review thermo-nuclear: tanpa P0–P2; P3 catatan rollback `20261201090000` (error signup hanya untuk build web lama) diperbarui.

## Tasklist

- [x] Konfirmasi bug di replay bersih.
- [x] Spec browser + API, update kontrak lockdown dan lifecycle, RED.
- [x] Migration, rollback, baris README rollback, perubahan `AuthModal`.
- [x] Replay bersih lalu GREEN (browser, API, lockdown, lifecycle); round-trip rollback (RED yang diharapkan); replay bersih lagi.
- [x] Perbarui `docs/database.md` dan `docs/auth-rbac.md`.
- [x] Review thermo-nuclear, `pnpm --filter @trainers/web typecheck`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `node scripts/check-migration-rollbacks.mjs`, `git diff --check`, `graphify update .`, changelog, commit, push.
- [x] Fajar: baca ulang `handle_new_user` dan policy `profiles` di prod, terapkan `20261201090000` lalu `20261201110000`, readback sesudahnya. Readback sebelum apply (2026-12-01): `auth.users` hanya punya trigger `on_auth_user_created` → `handle_new_user`; isi fungsi prod sama dengan `20261006120000` (tanpa role, `search_path` `public`); trigger `profiles` hanya `BEFORE UPDATE` (`guard_profile_sensitive_columns`, `profiles_set_updated_at`). Diterapkan 2026-12-01 lewat `supabase db push --remote`. Readback sesudahnya: `20261201110000` tercatat, `handle_new_user` membaca `requested_role` dengan `search_path=""`, dan `profiles` tidak punya policy INSERT.
