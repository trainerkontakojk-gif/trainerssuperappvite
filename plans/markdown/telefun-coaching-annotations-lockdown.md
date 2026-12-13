# Kunci akses klien ke coaching dan anotasi replay Telefun

- **Risk lane:** Lane D — RLS, grant, dan migration.
- **Tanggal rencana:** 2026-12-13. **Baseline:** `b5880814` (`main`).
- **Keputusan:** Fajar memilih "Ikuti produksi" (13 Des 2026, 06:28 UTC) setelah laporan `plans/evidence/duet-tindak-lanjut-pr186.md` menemukan beda antara repo dan prod.

## Requirement

Readback prod (`ruosnjmtywcrghjgqugz`, 13 Des 2026, hanya SELECT katalog):

- `telefun_coaching_summary` dan `telefun_replay_annotations` tidak punya policy apa pun, RLS aktif.
- Grant tabel masih memberi `anon` dan `authenticated` semua privilege. Karena RLS aktif tanpa policy, klien tetap ditolak, tetapi grant itu tidak berguna dan berbahaya bila suatu saat ada policy longgar.

Replay migration repo (`005`, `20260523000000`) justru membuat empat policy klien: SELECT coaching (pemilik atau admin/trainer/qa), dan SELECT/INSERT/DELETE anotasi. Jadi database lokal dan CI menguji keadaan yang tidak ada di prod.

Semua pembaca dan penulis sah ada di backend dengan service role: `apps/api/src/routes/telefun/annotations.ts`, layanan monitoring, dan RPC SECURITY DEFINER `upsert_telefun_coaching_summary`. Tidak ada view yang bergantung pada kedua tabel, dan `apps/web` tidak membacanya langsung.

Setelah perubahan ini, di repo maupun prod:

- kedua tabel tanpa policy, RLS aktif, `anon` dan `authenticated` tanpa privilege, `service_role` punya semua privilege;
- PostgREST dengan JWT user (anon, agent, trainer, admin) ditolak `42501` untuk SELECT, INSERT, UPDATE, dan DELETE, dan data tidak berubah;
- backend dengan service role tetap membaca dan menulis kedua tabel.

## Design

- Migration `20261213064947_telefun_coaching_annotations_lockdown.sql`, idempoten: untuk kedua tabel, hapus semua policy lewat `pg_policies`, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT ALL ... TO service_role`. Tidak ada perubahan data.
- Rollback `rollback_20261213064947_telefun_coaching_annotations_lockdown.sql` mengembalikan keadaan replay repo: grant `authenticated` dan empat policy klien dengan definisi yang sama persis. Grant `anon` yang ada di prod sebelumnya tidak dikembalikan. Tidak ada data yang hilang ke dua arah.
- Guard E2E `apps/web/e2e/telefun-coaching-annotations-lockdown-api.spec.ts` (project `telefun-coaching-annotations-lockdown-real-backend`): cek katalog, penolakan per peran tanpa efek samping, dan jalur service role tetap jalan.
- Data uji RLS `apps/api/src/__tests__/fixtures/rls-owner-only-config.ts`: entri kedua tabel menjadi `serviceRoleOnly()`, sesuai pilihan Fajar untuk menyamakan data uji.

## Bukti (Supabase lokal sekali pakai, 13 Des 2026)

- RED di `main` + spec baru: 4 gagal (cek katalog; agent, trainer, admin bisa membaca), 2 lulus.
- GREEN setelah migration: 6 lulus.
- Regresi Telefun (`telefun-annotations`, `telefun-scoring`, lockdown baru) dengan `GEMINI_API_KEY`/`OPENAI_API_KEY` palsu karena provider di-stub: 38 lulus. Tanpa kunci itu worker API keluar saat start dan `afterAll` tidak jalan, sehingga baris `ai_model_policy` sisa membuat tes berikutnya gagal; itu masalah lingkungan sandbox, bukan migration ini.
- Rollback: policy dan definisinya sama persis dengan sebelum migration (diff kosong), spec lockdown kembali RED (4 gagal), lalu migration dipasang ulang (0 policy).
- `pnpm exec tsc --noEmit -p .` di `apps/api`: lulus. Tes vitest RLS tidak dijalankan di sini.

## Tasklist

- [x] Migration, rollback, README rollback
- [x] Spec E2E dan project Playwright
- [x] Data uji RLS
- [x] Terapkan ke prod setelah OK Fajar, lalu baca ulang katalog prod

## Penerapan prod (13 Des 2026)

- Fajar menjawab "Pasang sekarang" (06:41 UTC) lalu "Coba lagi" (06:49 UTC); percobaan pertama tertahan konfirmasi Supabase dan tidak mengubah apa pun (dicek ulang).
- Diterapkan lewat Supabase `apply_migration`; prod mencatat versi `20261213064947`, jadi file migration dan rollback di repo memakai versi itu.
- Readback katalog sesudahnya: kedua tabel tanpa policy, RLS aktif, grant hanya `postgres` dan `service_role`; `upsert_telefun_coaching_summary` tetap SECURITY DEFINER dan bisa dieksekusi `service_role`.
