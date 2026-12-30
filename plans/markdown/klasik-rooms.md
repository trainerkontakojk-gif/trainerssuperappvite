# KLASIK sesi bersama · Lane D

## Requirement
Admin membuat ruang dari paket online. Admin lain masuk dengan kode dan mengerjakan kasus sendiri. Pemandu memantau progres setiap lima detik dan mengakhiri sesi. Peserta tidak melihat progres orang lain. Layar pantau tidak menerima keputusan, dokumen, atau kunci.

## Design
Satu ruang aktif per pemandu, kode UUID acak sebagai undangan. Status active ke ended dengan pembaruan bersyarat. Satu baris klasik_sessions per akun dan ruang, mulai dari revisi nol. Simpan ID dan versi kasus saat ruang dibuat. Trigger memeriksa status di bawah kunci baris saat bergabung dan menulis. Rekap bersama tersedia setelah sesi berakhir. Akses Admin ke Pengaturan dan latihan pribadi tetap ada selama uji coba. Tidak ada jaminan kerahasiaan soal dari pengelola materi.

RLS aktif, hak hanya service_role. anon dan authenticated tidak mendapat akses langsung. Rollback menghapus ruang dan sesi kosong serta melepaskan sesi berisi keputusan menjadi latihan pribadi. Ekspor data sebelum rollback. Migrasi hanya di Supabase sekali pakai. Rilis perlu persetujuan terpisah.

## Tasklist
- RED dua akun, kontrol akses, penutupan dan pemantauan browser.
- Migrasi, rollback, kontrak, API dan UI.
- Cek akses, pemulihan, desktop, HP dan gate repositori.

## Verifikasi lokal 30 Desember 2026

- RED awal pada rute ruang (404), tombol Latihan bersama, penutupan di tab peserta, akses pembahasan saat aktif, dan hilangnya keputusan setelah akun pemandu dihapus. Perbaikan terakhir menutup ruang tanpa menghapus riwayat peserta.
- `bash scripts/integration/supabase-bootstrap.sh` di salinan sekali pakai pada port 57322. Layanan tambahan termasuk analitik dan log dinonaktifkan setelah health check gagal. Migrasi final, rollback dan pemasangan ulang lulus melalui psql. Replay bersih dengan migrasi final lulus.
- `E2E_SUPABASE_WORKDIR=$D pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project klasik-real-backend --project gate-stub --workers=1 --reporter=line` lulus 43 tes. Satu pemandu dan dua peserta diuji melalui API. Replay klasik-api.spec.ts dan exposed-function-guard-api.spec.ts pada proyek klasik-real-backend dan db-guard-real-backend lulus 19 tes termasuk 13 tes KLASIK yang sama.
- `pnpm --dir apps/web exec playwright test klasik-verifikasi.spec.ts klasik-landing.spec.ts klasik-pengaturan.spec.ts --workers=1 --reporter=line` lulus 32 tes hermetik. Monitor HP diperiksa. Browser pemandu dan peserta memakai respons simulasi, belum diuji bersama pada jaringan produksi.
- `pnpm typecheck --concurrency=1`, `pnpm lint --concurrency=1`, `pnpm build --concurrency=1`, `pnpm --filter @trainers/api test` (1545 lulus dan satu dilewati), `pnpm --filter @trainers/web test` (812 lulus) dan `graphify update .` berhasil.

## Rilis
Setelah #296, terapkan hanya 20261230080000_klasik_rooms.sql sebelum merge PR ruang. Jangan ubah paket atau versi kasus selama latihan. Perubahan versi menghentikan pengiriman untuk mencegah penilaian dengan materi yang berbeda.
