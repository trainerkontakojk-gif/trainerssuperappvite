# Pengaturan latihan di layar sentuh

## Requirement

Pengaturan KETIK dan Telefun mengikuti batas sentuh 44 px dan ukuran teks isian 16 px pada perangkat sentuh. Konfirmasi penyimpanan item tetap terbaca tanpa menutup tombol keluar.

## Design

Gunakan komponen Pengaturan bersama dan status simpan yang sudah ada. Tampilkan konfirmasi item di kepala dialog selama empat detik. Batalkan pengatur waktu saat penyimpanan berikutnya dimulai. Pertahankan alur simpan seluruh pengaturan, pemulihan, dan galat. PDKT memakai komponen yang sama sehingga perlu diperiksa juga. Tidak ada perubahan kontrak API atau skema dalam PR ini.

## Tasklist

- Reproduksi masalah melalui Playwright dan periksa ukuran hasil render.
- Terapkan ukuran eksplisit pada tombol, item menu, pencarian, durasi dan editor.
- Verifikasi notifikasi, navigasi dan penyimpanan di Chromium dan profil HP.
- Tinjau diff, lalu jalankan pemeriksaan tipe, lint dan build.
