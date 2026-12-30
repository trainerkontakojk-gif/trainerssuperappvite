# KLASIK · Riwayat latihan Admin (Lane D)

## Requirement
Setelah konfirmasi, keputusan tersimpan untuk akun pembuat. Muat ulang dan buka kembali dari riwayat harus memulihkan keputusan tanpa membuka pembahasan. Latihan baru terpisah meski paket sama.

## Design
Satu sesi memiliki UUID, pemilik dari token, nama peserta opsional, paket, daftar versi kasus dan keputusan. Mulai mencatat pada keputusan pertama. Server memeriksa keanggotaan dan versi. Penulisan bersamaan tidak boleh menimpa keputusan. Simpan tanpa dokumen atau kunci. Hanya service_role mengakses tabel dengan RLS. Tolak anon dan authenticated. Rollback menghapus riwayat sehingga harus didahului ekspor bila ada data. Uji hanya di Supabase sekali pakai. Migrasi produksi memerlukan izin baru.

## Tasklist
- Buktikan RED di API dan browser.
- Uji batas akun, duplikasi, versi dan privasi pada database lokal.
- Uji refresh, riwayat dan kegagalan simpan di desktop dan HP.
- Catat pemeriksaan dan batas rilis.

## Rekap privat

Admin membuka Rekap dari riwayatnya sendiri. Simpan penilaian pada saat keputusan diterima, dengan kriteria yang sama seperti Bahas jawaban. Daftar riwayat, pengiriman keputusan dan pemulihan sesi tidak membawa nilai. Hanya rute khusus rekap mengirim hasil. Perubahan kasus tidak mengubah rekap lama. Rekap menghitung keputusan yang telah dikirim saja. Jangan memberi nilai nol untuk kasus yang belum dikerjakan.

## Rilis

1. Tinjau PR dan konfirmasi migrasi baru. Jangan menjalankan ulang migrasi kasus 20261229200000.
2. Terapkan hanya migrasi sesi 20261229220000. Periksa RLS, ACL, dan catatan versi.
3. Setelah migrasi terverifikasi, merge melalui PR. Periksa CI dan Coolify.
4. Uji di lingkungan lokal dengan dua akun Admin dan data fiktif. Jangan arahkan Playwright ke produksi.

## Ekspor

Unduhan Excel tersedia di Rekap dan hanya memuat keputusan dari sesi terpilih. Kolom mencakup judul kasus, peserta latihan, waktu keputusan WIB, keputusan, alasan, keterangan, hasil, dan kriteria yang terlewat. Data formulir dan berkas tidak disalin. Keterangan diketik bebas. Gunakan data fiktif dan perlakukan berkas unduhan sebagai data privat.

## Batas

Riwayat adalah milik akun yang masuk. Nama peserta hanya label dan tidak menjadi identitas login. Untuk latihan bersama, identitas peserta mengikuti akun yang bergabung. Sesi dibuat saat bergabung sesuai `klasik-rooms.md`. Akses tetap dibatasi untuk Admin. Walk-in masih membutuhkan alur layanan yang disetujui.

## Verifikasi lokal 29 Desember 2026

- RED awal melalui Playwright. Muat ulang kehilangan keputusan, API sesi serta rekap mengembalikan 404, filter latihan selesai masih menampilkan antrean, dan tombol Excel belum ada.
- `pnpm --dir apps/web exec playwright test klasik-landing.spec.ts klasik-verifikasi.spec.ts klasik-pengaturan.spec.ts --workers=1 --reporter=line` lulus 24 tes termasuk HP dan pembacaan kembali Excel. Tangkapan layar riwayat dan rekap HP diperiksa.
- `bash scripts/integration/supabase-bootstrap.sh` pada salinan sementara dengan ID unik dan port 56322 berhasil memutar ulang migrasi final. Rollback diuji di database sekali pakai.
- Dengan E2E_SUPABASE_WORKDIR menunjuk salinan tersebut, `pnpm --dir apps/web exec playwright test klasik-api.spec.ts exposed-function-guard-api.spec.ts --config=playwright.api.config.ts --project klasik-real-backend --project db-guard-real-backend --workers=1 --reporter=line` lulus 16 tes. Proyek klasik-real-backend bersama gate-stub lulus 40 tes dalam run terpisah. Sepuluh tes KLASIK tumpang tindih.
- `pnpm typecheck --concurrency=1`, `pnpm lint --concurrency=1`, `pnpm build --concurrency=1`, `pnpm --filter @trainers/api test` (1545 lulus, satu dilewati), dan `pnpm --filter @trainers/web test` (812 lulus) berhasil.
- Tidak ada migrasi remote, deploy, atau pengujian produksi.
