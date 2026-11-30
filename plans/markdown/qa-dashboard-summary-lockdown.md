# Kunci akses langsung ke cache ringkasan dashboard SIDAK

- **Risk lane:** Lane D — RLS, grant, fungsi RPC, dan migration.
- **Tanggal rencana:** 2026-11-30. **Baseline:** `61d4dc16` (`main`).

## Requirement

Readback prod (`ruosnjmtywcrghjgqugz`, 2026-11-30) atas tiga tabel cache dashboard SIDAK:

- `qa_dashboard_period_summary` (59 baris) dan `qa_dashboard_agent_period_summary` (572 baris): grant `authenticated=arwdDxtm`, plus policy di luar migration repo: "Authenticated users can delete …" (`DELETE`, `true`), "Authenticated users can read …" (`SELECT`, `true`), dan `read_all` dari `001` yang seharusnya sudah diganti `015_tighten_sidak_rls.sql`. Policy `write_trainer` (trainer/admin) juga ada.
- `qa_dashboard_indicator_period_summary` (25 baris, hanya ada di prod): grant `anon=arwdDxtm` dan `authenticated=arwdDxtm`, plus policy delete dan read `true` untuk `authenticated`.
- `refresh_qa_dashboard_summary_for_period(uuid, text)` adalah SECURITY DEFINER milik `postgres` dan bisa dieksekusi `PUBLIC`, `anon`, dan `authenticated`. Fungsi ini menghapus lalu menulis ulang cache satu periode.

Akibatnya setiap user login, termasuk agent, bisa membaca dan menghapus seluruh cache ringkasan dashboard lewat PostgREST. Siapa pun yang memegang anon key bisa memicu hapus-tulis-ulang cache lewat RPC.

Pemakai sah tabel dan fungsi ini hanya backend (`refreshDashboardSummary` di `apps/api/src/services/sidak/temuan-service.ts`, lewat `supabaseAdmin`/service_role) dan skrip operator dengan koneksi DB langsung (`scripts/database-parity/sidak-post-sync-verify.mjs`). Kode `apps/web`, `apps/telefun`, dan `packages` tidak membaca tabel ini. EFEK sudah berhenti memakainya (`apps/api/src/services/efek/report.ts:148`).

Setelah perubahan ini:

- `anon` dan `authenticated` tidak punya privilege apa pun pada setiap tabel `public.qa_dashboard_*`, RLS aktif, dan tabel tanpa policy. PostgREST dengan JWT user ditolak (`42501`) untuk SELECT, INSERT, UPDATE, dan DELETE, termasuk untuk trainer dan admin.
- `anon` dan `authenticated` tidak bisa mengeksekusi `refresh_qa_dashboard_summary_for_period`. Hanya `service_role` (dan owner) yang bisa.
- `POST /api/v1/sidak/dashboard/refresh-summary` (capability `sidak.summary.refresh`, trainer/admin) tetap menulis cache lewat service_role, dan agent tetap ditolak 403.

## Design

- Migration `20261130130000_qa_dashboard_summary_lockdown.sql`, idempoten:
  - loop ketiga nama tabel dan lewati tabel yang tidak ada (`to_regclass`), karena tabel indikator hanya ada di prod;
  - hapus semua policy tabel lewat `pg_policies`, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT ALL ... TO service_role`;
  - `REVOKE EXECUTE` fungsi refresh dari `PUBLIC, anon, authenticated` dan `GRANT EXECUTE` ke `service_role`.
  - Tidak ada perubahan data.
- Rollback mengembalikan keadaan kanonis hasil replay migration repo untuk dua tabel kanonis: grant penuh `authenticated` (berasal dari default privileges Supabase saat `001` membuat tabel), policy `read_admin_trainer` dari `015` dan `write_trainer` dari `001`, serta EXECUTE fungsi refresh untuk `PUBLIC, anon, authenticated`. Rollback tidak membuat ulang policy drift prod atau grant tabel indikator. Tidak ada data yang hilang ke dua arah.
- Guard E2E `apps/web/e2e/qa-dashboard-summary-lockdown-api.spec.ts` (project `qa-dashboard-summary-lockdown-real-backend`):
  - katalog: setiap tabel `public.qa_dashboard_%` tanpa privilege `anon`/`authenticated`, tanpa policy, RLS aktif; fungsi refresh tanpa EXECUTE untuk keduanya dan dengan EXECUTE untuk service_role;
  - anon, agent, trainer, admin ditolak `42501` untuk SELECT/INSERT/UPDATE/DELETE di kedua tabel kanonis dan untuk RPC refresh pada periode milik test, dan baris seed tidak berubah;
  - trainer dan admin `POST /sidak/dashboard/refresh-summary` berhasil dan cache periode serta agent tertulis; agent 403.
- `apps/web/e2e/exposed-function-guard-api.spec.ts`: tambahkan `public.refresh_qa_dashboard_summary_for_period(uuid,text)` ke `SERVICE_ROLE_ONLY_BY_DESIGN`. D5.1 mewajibkan setiap fungsi yang dicabut dari kedua role klien terdaftar di sana, dan D5.9 membuktikan penolakan `42501` tanpa efek samping.
- Supabase lokal tidak punya drift prod, jadi RED dibuktikan dengan memasang drift prod di database lokal (skrip scratchpad), lalu GREEN di atas drift, rollback kembali RED, dan replay bersih GREEN.

## Tasklist

- [x] Tulis spec dan jalankan RED di Supabase lokal yang diberi drift prod. Hasil: 5 gagal, 1 lulus (jalur backend sudah benar); `authenticated` punya privilege dan 4 policy, RPC anon berhasil, agent/trainer/admin bisa membaca baris.
- [x] Tulis migration, rollback, baris README rollback, dan entri allowlist `exposed-function-guard`.
- [x] GREEN di atas drift (6/6, migration diterapkan dua kali tanpa error); rollback kembali RED (5 gagal); replay bersih `bash scripts/integration/supabase-bootstrap.sh` lalu GREEN 6/6.
- [ ] `db-guard-real-backend` (`exposed-function-guard-api.spec.ts`) belum GREEN karena kegagalan lama di luar perubahan ini: D5.1 menemukan lima fungsi yang dicabut dari kedua role klien tetapi tidak ada di allowlist, yaitu `ai_model_policy_reset(text,text,uuid)`, `ai_model_policy_set(text,text,uuid)`, `ai_thinking_policy_reset(text,text,uuid)`, `ai_thinking_policy_set(text,text,text,uuid)` (`20261113160000`, `20261114121440`, `20261123120000`) dan `get_qa_temuan_year_version(integer)` (`20261123130000`). Fungsi refresh dari perubahan ini tidak muncul sebagai unexpected. Project ini tidak dijalankan CI. Perbaikan allowlist adalah perubahan terpisah.
- [x] Perbarui `docs/database.md` (matriks RLS, deskripsi cache, catatan fungsi refresh).
- [x] Review thermo-nuclear (PASS; tidak ada view yang bergantung pada cache; pemanggil kode hanya `refreshDashboardSummary` via `supabaseAdmin`), `pnpm --filter @trainers/web typecheck`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, changelog, commit, push.
- [x] Fajar menerapkan migration ke prod 2026-11-30 (`supabase db push --linked`; dry-run hanya berisi migration ini). Readback prod sesudahnya: ketiga tabel `qa_dashboard_*` (termasuk `qa_dashboard_indicator_period_summary`) RLS aktif, 0 policy, ACL `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`; fungsi refresh `{postgres=X/postgres,service_role=X/postgres}`; versi `20261130130000` tercatat di `schema_migrations`.
