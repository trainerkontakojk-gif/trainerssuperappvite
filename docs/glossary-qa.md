# Kamus istilah QA dan SIDAK

Istilah bisnis yang dipakai tim QA dan trainer Kontak 157, dengan arti yang harus diikuti kode. Sumbernya keputusan Fajar (tanggal di tiap baris). Kalau kode dan kamus ini berbeda, tanyakan ke Fajar sisi mana yang benar, lalu perbaiki sisi yang salah.

## Periode QA

- Periode QA dinamai menurut bulan, dan biasanya sama dengan bulan kalender. Pengecualiannya Desember dan Januari: periode Desember ditutup tanggal 15 Desember, lalu periode Januari tahun berikutnya berjalan dari 16 Desember sampai 31 Januari. Contoh: 16 Desember 2026 sampai 31 Januari 2027 adalah periode Januari 2027. Hanya Januari yang mulai tanggal 16 bulan sebelumnya; Februari sampai November mulai tanggal 1. (Fajar, 11 dan 19 Des 2026)
- Satu-satunya aturan "periode yang sedang berjalan" di kode adalah `getSidakOpenPeriod` di `packages/types/src/sidak-calendar.ts`. Pemilih tahun, batas bulan, dan label "berjalan" memakainya, bukan bulan kalender. Karena itu tahun depan sudah bisa dipilih sejak 16 Desember. TNA, EFEK, dan Perlu perhatian di Beranda memakai aturan yang sama.
- Untuk mencari periode dari sebuah tanggal (misalnya tanggal pelatihan), pakai `getSidakPeriodOfDate` di file yang sama: pelatihan 20 Desember masuk periode Januari. Heatmap, Log Aktivitas, kuota latihan, dan biaya AI memang memakai tanggal kalender.
- Temuan yang tercatat di tab bulan tertentu pada sheet QA termasuk periode bulan itu, walaupun tanggal layanannya di luar bulan itu. (Fajar, 11 Des 2026)
- Kebijakan nilai terburuk "Ikuti aturan QA" melewati sesi bertanggal sebelum awal periode. Batas akhirnya belum ada: tiket setelah tanggal 15 yang tercatat di sheet Desember tetap dipilih (`docs/SIDAK_LOGIC_AND_SCORING.md`).

## Layanan (channel)

- "Email & MIX" mencakup tiga layanan: Email, CSO (walk-in), dan Pencatatan. (Fajar, 11 Des 2026)
- Layanan lain di data QA antara lain Call dan Chat.

## Temuan dan sampling

- Temuan adalah ketidaksesuaian yang ditemukan QA pada satu tiket.
- Baris bertanda "rec" atau "rekomendasi" dihitung sebagai temuan, yaitu ketidaksesuaian yang ditolerir. Baris itu bukan data sampling. (Fajar, 17 Des 2026)
- Data sampling QA (semua tiket yang diambil sampel, termasuk yang tanpa temuan) disimpan di Google Sheet, bukan di SIDAK. SIDAK hanya menyimpan temuan. (Fajar, 17 Des 2026)

## Agen

- Agen yang tidak ada di SIDAK Profiler sudah resign. Lewati baris mereka saat impor ulang temuan SIDAK; jangan membuat agen baru untuk mereka. (Fajar, 11 Des 2026)

- Untuk peserta yang masih ada di Profiler, hari terakhir bekerja inklusif dalam WIB. Periode yang hanya sebagian dijalani tetap menerima audit selama masa kerja dan bebas target lima sesi. Tanggal layanan wajib untuk input baru pada periode parsial, termasuk sesi tanpa temuan. Periode tetap berasal dari tab QA. Riwayat sebelum resign tetap dihitung meski login dinonaktifkan. (Fajar, 23 Des 2026)

## Istilah di layar

Satu hal memakai satu istilah di semua halaman, pesan, dan file unduhan. (26 Des 2026)

| Dipakai | Tidak dipakai |
| --- | --- |
| Masuk, Keluar, Sesi masuk | Login, Logout |
| Kata sandi | Password |
| Peran | Role |
| Tautan | Link |
| Unduh, Unggah, Impor | Export, Ekspor, Download, Upload, Import |
| Terbitkan, Draf | Publish, Draft |
| Kritikal, Non-kritikal (kategori parameter) | Critical, Kritis |
| Proyeksi (hasil hitungan); nama menunya tetap Forecast | Prediksi |
| Ditelaah, Belum ditelaah (hasil AI untuk simulasi) | Dinilai, Dianalisis |
| Tim di SIDAK; Folder tetap dipakai di KTP | Folder di SIDAK |
| Pelatihan, agen, Anda | Training, agent, kamu |
| KTP | Profiler |

Kode internal (`critical`, `published`, `role`) dan judul kolom template impor tidak ikut berubah: impor membaca kolom dari judulnya.
