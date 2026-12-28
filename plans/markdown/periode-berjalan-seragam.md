# Periode berjalan seragam di luar SIDAK

Lane C. Diminta Fajar 2026-12-28: "TNA masih menganggap sekarang periode Desember, padahal sudah Januari. Apakah masih ada yang seperti ini?"

## Requirement

Setiap tempat yang memutuskan periode QA berjalan memakai `getSidakOpenPeriod` (`docs/glossary-qa.md`). Desember selesai setelah 15 Desember WIB.

## Design

- `getSidakPeriodOfDate` di `sidak-calendar.ts` memetakan tanggal pelatihan ke periode QA.
- TNA kelas: `periodStatus` memakai periode berjalan. Web menulis "(belum mulai)" untuk periode sesudahnya; kontrak API tidak berubah.
- EFEK, riwayat pelatihan di Prioritas agen, dan pilihan periode evaluasi rencana memakai kedua fungsi itu.
- Beranda: periode yang belum dibuat mengikuti periode berjalan. Agen di bawah target memakai audit terbaru; bila tahun periode berjalan belum punya audit, tahun sebelumnya dipakai.
- Tahun bawaan API dan halaman SIDAK mengikuti periode berjalan.

Tetap kalender: Heatmap (tanggal layanan), Jadwal Shifting, Log Aktivitas, kegiatan, kuota latihan, biaya AI, KTP.

Di luar cakupan: `tna_internal.valid_eval_period` di database masih membandingkan bulan kalender. API tidak lagi menawarkan Januari untuk rencana yang selesai 16 sampai 31 Desember, jadi migrasi tidak diperlukan sekarang.

## Tasklist

- [x] RED `running-period-api.spec.ts`, lalu GREEN
- [x] Layar TNA dan Periode QA di desktop dan `@hp`
- [x] Spec real-backend mengikuti aturan baru (belum dijalankan: butuh Supabase lokal)
