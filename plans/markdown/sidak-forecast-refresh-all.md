# Forecast SIDAK: angka proyeksi selalu langsung, Perbarui mengisi semua filter

Lane D (kontrak API forecast berubah, biaya AI per klik berubah). Disetujui Fajar 2026-12-08 (usulan poin 1 + 2).

## Requirement

- Sebelumnya: angka proyeksi layanan (grafik, parameter) hanya tampil bila ada snapshot untuk filter persis itu. Snapshot dibuat tombol Perbarui, satu filter per klik, bersama narasi AI Gemini. Ganti layanan atau tim membuat proyeksi kosong atau usang.
- Angka proyeksi deterministik dan murah. Lookup layanan (`POST /sidak/dashboard/forecast`) selalu mengirim `series` (total dan parameter) yang dihitung dari data sekarang, juga saat snapshot tidak ada atau usang. `series` `null` hanya bila riwayat < 2 periode. `status` tetap menyatakan keadaan narasi AI: `fresh`, `stale`, atau `missing`.
- Endpoint baru `POST /sidak/dashboard/forecast/refresh-all` (capability `sidak.forecast.generate`). Untuk tahun, rentang bulan, dan horizon yang dipilih, endpoint ini:
  - memaksa pembaruan filter yang sedang dipilih (sama seperti Perbarui lama);
  - memastikan snapshot segar untuk setiap kombinasi layanan × (semua tim, tiap tim) yang punya temuan di ≥ 2 periode selesai dalam scope pemanggil. Snapshot yang sudah segar dipakai ulang tanpa memanggil Gemini.
- Scope tidak berubah: admin dan trainer berbagi snapshot (scope `all`). Kunci snapshot leader memuat daftar agen dan layanan mereka.
- Kombinasi yang gagal tidak menggagalkan yang lain dan dihitung di `summary.failed`. Kegagalan filter yang sedang dipilih tetap menjadi error, seperti sebelumnya.
- Halaman Forecast memakai `series` untuk kalimat kesimpulan, angka kunci, grafik, dan panel parameter. Narasi AI tampil hanya bila snapshot ada. Kalimat status menyebut narasi AI, bukan data. Tombol Perbarui memanggil `refresh-all`.
- Dashboard SIDAK tidak berubah (tetap membaca `snapshot`).

## Design

- Tipe: `SidakForecastSeriesSet`, `SidakForecastLookupResult.series`, dan `SidakForecastRefreshAllResult { current, summary: { targets, generated, reused, failed } }`.
- `dashboard-forecast.ts`: lookup cache-only membangun `series` saat meleset. Fungsi baru `refreshSidakForecastTargets` menyusun target dari satu kueri kehadiran `qa_temuan` (layanan, periode, batch) yang dibatasi scope, lalu menjalankan `generateSidakTrendForecast` dengan konkurensi 3.
- Web: `useForecastSeries`, `ForecastVerdict`, `ForecastParameterPanel`, dan `ForecastReadingGuide` menerima `series`. Insight dirender hanya bila ada snapshot.

## Tasklist

- [x] RED API: `apps/web/e2e/sidak-forecast-refresh-all-api.spec.ts` (project stub `sidak-forecast-refresh-all-stub`, didaftarkan di config dan CI): lookup yang meleset tetap mengirim `series`; refresh-all memanggil Gemini sekali per target, melewati kombinasi tanpa data, dan memakai ulang snapshot segar.
- [x] RED web: `sidak-forecast.spec.ts`, berupa lookup `stale` tanpa snapshot yang tetap menampilkan proyeksi, dan Perbarui memanggil `refresh-all`. Ekspektasi lama (kalimat status, Perbarui = `forceRefresh` lookup) disesuaikan karena perilakunya memang berubah.
- [x] GREEN API, tipe, dan web.
- [x] Docs `docs/forecasting-sidak.md` dan changelog.
- [x] thermo-nuclear, lalu `pnpm typecheck`, `pnpm lint`, `pnpm build`, spec API baru, dan spec hermetik forecast web.
