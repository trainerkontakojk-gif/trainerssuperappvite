# Perbaikan RLS akun dan foto Profiler

Lane D. Temuan S2 dan S1 dari `docs/security-audit-2026-12-10.md` dibahas ulang terhadap migration akhir dan kode API.

## Requirement

- Hak khusus atas data SIDAK, Profiler, TNA, EFEK, dan Kegiatan mengikuti status akun, soft delete, dan hari terakhir masa aktif WIB. Akses sendiri ke profil dan publikasi Kegiatan tetap tersedia sesuai kontrak yang ada. Scope peran dan peserta tetap berlaku.
- Objek foto Profiler hanya disajikan melalui URL singkat yang diterbitkan backend setelah otorisasi. Foto yang sudah ada tetap tersedia, termasuk path lama dan foto di root bucket. Alur tambah, edit, lihat, dan ekspor foto tetap berfungsi.

## Design

- S2 memakai satu pemeriksaan masa aktif di schema privat. Helper peran dan policy restriktif mencegah policy permisif lain meloloskan akun yang belum layak. RPC pengurutan peserta memeriksa helper yang sama karena fungsi `SECURITY DEFINER` melewati RLS tabel. `authenticated` tetap memerlukan policy peran atau scope yang sudah ada. `service_role` menjalankan operasi backend seperti sebelumnya. Akses `anon` ke Kegiatan terpublikasi tetap berlaku.
- S1 menutup baca dan tulis langsung oleh `anon` dan `authenticated` pada bucket foto kanonis. Backend mengeluarkan URL signed lima menit dan mengikat pemasangan foto baru ke akun yang mengunggah. Referensi lama yang sudah terpasang tetap bisa disimpan atau disalin dari baris berizin. Backend mempertahankan referensi objek stabil. Buka ulang folder dan mulai ekspor mengambil URL baru. Objek dan baris lama tidak dipindah atau dihapus.
- PDKT Mailbox memakai policy tersendiri untuk kolom skalar, bukan helper RLS di temuan S2. Jalur itu berada di luar perubahan ini.
- Migration versi baru dengan rollback terpisah. Rollback S1 mengembalikan akses publik sehingga harus dijalankan secara sadar. Rollout S1 memerlukan koordinasi deploy API dan perubahan bucket. Rollback S2 mengembalikan aturan RLS lama tanpa mengubah data.

## Tasklist

- [x] RED pada katalog stack integrasi loopback. Policy akun aktif belum tersedia dan bucket foto masih public.
- [x] Perkuat S2 dan review scope policy termasuk variasi yang tercatat di production.
- [x] Privatekan bucket dan perbarui alur S1, termasuk perikatan unggahan, data lama, dan eksportir.
- [x] Replay bersih, rollback dan reapply lokal, review kode, dan Playwright terfokus.
- [x] Lint, typecheck, build, dan pemeriksaan Git final.

## Verifikasi lokal

- `supabase db reset --local --workdir <disposable>` berhasil. Rollback dua migration dalam urutan terbalik, cek katalog, dan reapply berhasil. Enam baris seed peserta tetap ada sepanjang round trip.
- `E2E_SUPABASE_WORKDIR=<disposable> pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project=account-lifecycle-policy-real-backend --project=profiler-photo-real-backend --project=sidak-profiler-read-lockdown-real-backend --project=profiles-photo-function-lockdown-real-backend --workers=1 --reporter=line` menghasilkan 27 lulus. Cakupannya meliputi lifecycle dengan JWT yang sama, akses profil sendiri, role dan scope, upload serta baca signed, URL publik lama, dan foto yang sudah tersimpan di root bucket.
- `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project=kegiatan-real-backend --workers=1 --reporter=line` dengan workdir disposable menghasilkan 8 lulus. Run gabungan sebelumnya dihentikan dengan exit 130 setelah harness lama memilih stack lokal tanpa Storage. Harness sekarang menghormati workdir disposable. Fixture dari run yang dihentikan diperiksa dan sudah bersih.
- `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project=db-guard-real-backend -g 'D5.1|D5.2' --workers=1 --reporter=line` dengan workdir disposable menghasilkan 2 lulus.
- `pnpm --dir apps/web exec playwright test profiler-workspace.spec.ts -g 'memilih batch|tab Statistik' --project=chromium --workers=1 --reporter=line` menghasilkan 3 lulus dengan browser hermetic.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan `git diff --check` berhasil. Typecheck pertama setelah perikatan unggahan menemukan tiga pemanggil fixture yang masih memakai signature lama. Setelah fixture mengikuti signature baru, typecheck lulus. Lint melaporkan warning dengan nol error.

## Rollout

Push ke `main` memicu build dan redeploy Coolify setelah CI. Persetujuan rollout dan penerapan migration production terpisah. Saat rollout S1, API yang mendukung URL signed perlu tersedia sebelum perubahan bucket, lalu cache publik lama perlu diperiksa.
