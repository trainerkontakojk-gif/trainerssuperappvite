# Telefun TinyASR, Lane D

## Requirement

Pengelola dengan izin `monitoring.models.write` dapat mengaktifkan pemeriksaan transkrip agen di Pengaturan Telefun, tab Sesi & AI. Bawaan mati. Sesi yang sudah dibuat tetap memakai pilihan semula. Evaluasi ini tidak mengubah nilai, transkrip, maupun telaah.

## Design

Setiap PUT menambah baris kebijakan dengan aktor dan waktu. Trigger mengambil revisi terbaru saat INSERT sesi. Hanya service_role boleh membaca dan menambah kebijakan. anon dan authenticated tidak mendapat akses. Rollback menghapus kebijakan dan snapshot tanpa mengubah rekaman atau nilai.

API membaca snapshot bersama data sesi dan mengulangi kueri tanpa kolom baru jika migrasi belum terpasang. Pemeriksaan berjalan setelah penilaian berhasil. Satu proses API menjalankan paling banyak satu pembanding, melewatkan sesi saat sibuk, dan menghentikannya setelah 90 detik. FFmpeg menyalurkan audio agen mono 16 kHz langsung ke TinyASR. Log hanya memuat jumlah token, OJK, negasi, eh dan anu per sumber. Angka ini tidak mengukur akurasi. Pengujian terhadap acuan manusia tetap diperlukan.

## Tasklist

1. Jalankan Playwright HP, API Supabase lokal, dan penilaian dengan penyedia tiruan. Periksa akses, snapshot, pemrosesan dan kegagalan.
2. Untuk uji native, jalankan `sh scripts/telefun/tinyasr/build.sh /tmp/tiny-runtime` dengan Git, Rust, gzip dan kompiler C. Atur `TELEFUN_TINYASR_BIN=/tmp/tiny-runtime/run` pada proses API lokal. Image server menyertakan runtime di /opt/tinyasr. Sumber dan model Apache 2.0 dari https://github.com/dkaraush/tinyasr pada revisi yang dikunci di build.sh.
3. Sebelum rilis, periksa sisa RAM VPS dan jumlah replika. Satu utas decoder per proses tidak menjamin batas CPU global. Terapkan migrasi hanya dengan persetujuan Fajar. Periksa status bawaan mati. Aktifkan hanya untuk evaluasi setelah kapasitas dan izin dikonfirmasi.
4. Untuk menghentikan pemeriksaan sesi baru, matikan sakelar. Bila rollback diperlukan, kembalikan aplikasi dahulu dan ekspor riwayat kebijakan sebelum menjalankan rollback SQL.
