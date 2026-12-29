# Dashboard SIDAK ringkas

Disetujui Fajar 2026-12-29 lewat contoh sebelum dan sesudah. Lane C (kontrak API, server, web).

1. Server: pisahkan periode berjalan dari perbandingan (`splitRunningPeriod`), kirim sebagai `insights.runningPeriod`.
2. Web: Kesimpulan, kartu indikator, dan Parameter teratas memakai dua periode terakhir yang selesai.
3. Web: tiap fakta sekali; catatan ke balik ⓘ; pilihan Tampilkan di samping judul; tooltip grafik tetap di layar HP.
4. Tes: `running-period-api.spec.ts`, `sidak-dashboard-brief.spec.ts` (`@hp`), dan spec Dashboard yang teksnya berubah.

Tidak berubah: rumus skor, filter, hak akses, database.
