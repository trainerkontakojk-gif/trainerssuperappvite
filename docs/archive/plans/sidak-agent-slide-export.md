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

## Lanjutan 2026-12-04: periode setahun

### Requirement

Lane C (perubahan perilaku lintas API dan web pada fitur yang belum dirilis). Fajar meminta skor audit per bulan dan tren temuan menampilkan semua bulan dalam periode laporan, sampai 12 bulan, bukan hanya 6 atau 4 bulan terakhir. Kalender temuan menjadi satu kisi setahun tanpa jeda dan tanpa angka tanggal, seperti tampilan bawaan heatmap SIDAK.

### Design

- Model API tidak lagi memotong bulan skor dan tren. Renderer skor memakai mode padat mulai 7 bulan: huruf lebih kecil, status diganti legenda warna.
- Tren sampai 4 bulan tetap satu slide sesuai rujukan. Lebih dari 4 bulan, grafik memakai lebar penuh dan tabel parameter per bulan pindah ke slide "Parameter per bulan".
- Kalender: satu slide, kolom = minggu Senin–Minggu yang menyambung sepanjang periode, label bulan di minggu penuh pertama, seperti `buildCompactYearGrid`. Bucket warna memakai kuartil heatmap SIDAK; `buildIntensityBuckets` dipindah ke `packages/types` supaya halaman SIDAK dan deck memakai fungsi yang sama.
- Kartu "Temuan per hari" tetap di bawah kisi, hanya sekali.

### Tasklist

- [x] Playwright RED dengan payload 12 bulan.
- [x] Model API, kontrak tipe, dan renderer.
- [x] Playwright GREEN, lint, typecheck, paritas Raul, render sintetis 12 bulan.
- [x] Commit lokal.

## Lanjutan 2026-12-04: durasi setahun

Lane C. Fajar meminta slide durasi juga menampilkan periode setahun. Sampai 4 bulan slide durasi tidak berubah. Lebih dari 4 bulan, slide durasi memuat rata-rata periode, tim, dan layanan, lalu slide baru "Durasi per bulan" menampilkan semua bulan sebagai kolom dengan garis pembanding tim dan layanan. Bulan dengan kurang dari 3 tiket tetap tampil, tanpa batang.

- [x] Playwright RED dengan slide `durationTrend` setahun.
- [x] Model API, kontrak tipe, dan renderer.
- [x] Playwright GREEN, lint, typecheck, paritas Raul, render sintetis 12 bulan.
- [x] Commit lokal.

## Lanjutan 2026-12-04: metrik menurut layanan

### Requirement

Deck agen SIDAK menampilkan durasi untuk Call dan jam layanan untuk layanan
lain, pada PPTX dan PDF. Perubahan jenis slide pada respons API masuk Lane D.

### Design

- Call memakai slide durasi dan pembanding yang sudah ada. Layanan lain memakai
  tabel jumlah tiket per bulan dengan bucket jam heatmap SIDAK, serta jam layanan
  pada rincian tiket. Pisahkan tiket di luar jam dari tiket tanpa jam tercatat.
- Gunakan temuan yang sudah masuk cakupan laporan dan renderer tabel yang sama
  untuk kedua format. Ambil pembanding durasi hanya untuk Call.

### Tasklist

- [x] Buktikan RED pada endpoint laporan dengan data Call dan layanan lain.
- [x] Terapkan metrik berdasarkan layanan dan sinkronkan dokumen.
- [x] Verifikasi API loopback, ekspor browser, dan pemeriksaan repo.

### Verifikasi

- RED: tes API SIDAK slide melaporkan `duration` dan `durationTrend` untuk Chat.
- GREEN: project Playwright `access-matrix` lulus 30 tes dengan stub PostgREST
  loopback. Dua tes endpoint slide lulus lagi setelah perbaikan tipe di spec.
- `sidak-agent-slide-download.spec.ts` lulus 3 tes. Artefak Chat memuat tabel
  12 bulan di kedua format.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan `git diff --check` lulus.
