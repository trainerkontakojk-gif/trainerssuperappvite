# Ekspor slide laporan agen SIDAK

## Requirement

Lane D karena endpoint membawa data audit yang dibatasi cakupan akun. Pengguna dapat mengunduh PPTX yang bisa diedit dan PDF 16:9 yang bisa dicari dari detail agen, dengan nama panggilan tim opsional. Isi mengikuti deck leader yang disetujui dan tidak memuat narasi temuan konsumen.

## Design

- GET laporan di bawah rute detail agen. Terapkan cakupan agen, layanan, dan pembanding sebelum agregasi. Gunakan fungsi baca SIDAK untuk detail dan peringkat, serta durasi per tiket pada jendela yang sama.
- Backend menyiapkan urutan slide, teks, agregat dan batas tampilan. Dua renderer berbagi koordinat dan tata letak, dengan tabel PPTX asli. Foto diambil sekali di browser.
- Uji unduhan sintetis dengan Playwright loopback. Bandingkan agregat rujukan dan periksa artefak slide secara lokal. Simpan bahan rujukan pribadi di luar worktree.

## Tasklist

- [x] Playwright RED sebelum implementasi.
- [x] Kontrak tipe, endpoint dan penyusunan isi deck.
- [x] Pilihan ekspor dan kedua renderer.
- [x] Playwright GREEN, lint, typecheck, paritas dan inspeksi dokumen.
- [x] Commit lokal untuk review.
