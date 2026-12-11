# Forecast SIDAK: riwayat lintas tahun dan koreksi periode Desember

Lane C (perilaku forecast layanan dan agen berubah; bentuk kontrak API tetap).

## Requirement

- Backtest 2026-12-11 pada data prod Jan 2025–Nov 2026 (23 periode selesai, 7 layanan, disetujui Fajar) membandingkan metode terhadap tebakan naif. SES α 0,4: 0,81× (1 bulan) dan 0,80× (3 bulan). Auto-ARIMA: 0,91× dan 0,85×. Prophet: 1,37× dan 1,72×. Ulangi angka tahun lalu: 1,20× dan 1,19×. SES tetap dipakai. Fajar memilih dua perbaikan berikut.
- **Lintas tahun.** Forecast hanya membaca tahun terpilih, sehingga data 2025 tidak terpakai dan pada Januari–Februari 2027 forecast kosong. Bila jendela bulan dimulai dari Januari (tanpa `startMonth` atau `startMonth` = 1) dan tanpa `periodIds`, forecast layanan dan agen juga membaca periode selesai tahun sebelumnya. Jendela bulan yang dimulai setelah Januari tetap hanya membaca tahun terpilih.
- **Desember.** Periode Desember hanya 1–15 Desember. Desember 2025 berisi sekitar setengah temuan bulan biasa di semua layanan, dan SES memproyeksikan Desember 2026 kira-kira dua kali terlalu tinggi. Hitungan temuan Desember diberi bobot 0,5: dibagi 0,5 sebelum dihaluskan, dan proyeksi untuk bulan Desember dikali 0,5. Skor agen (persen) tidak dikoreksi.
- Ringkasan layanan (`projectedChange`, `expectedError`) memakai satuan periode berikutnya, jadi `forecast[0].value − projectedChange` tetap baseline yang benar. Arah tidak berubah karena kedua sisi diskalakan sama.
- Uji laju Poisson agen memakai paparan: laju = Σtemuan / Σbobot periode. Tanpa Desember, hasilnya sama dengan aturan lama.
- Versi kontrak snapshot dinaikkan.

## Design

- `forecast-method.ts`: `periodWeight(month)`, `forecastHistoryYears(year, startMonth)`, `recentRateShift(values, weights?)`.
- `dashboard-forecast.ts`: muat dashboard tahun sebelumnya bila `forecastHistoryYears` memberi dua tahun, gabungkan riwayat total dan parameter (parameter hanya bila labelnya ada), `calculateForecast` menormalkan Desember. `listForecastTargets` menghitung periode dari tahun yang sama.
- `forecast.ts`: baca `tahun` tahun sebelumnya juga, urutkan periode per tahun lalu bulan, normalkan hitungan temuan, proyeksi untuk periode setelah periode terakhir.

## Tasklist

- [x] RED: `apps/web/e2e/sidak-forecast-cross-year-api.spec.ts` (project `sidak-forecast-cross-year-stub`, config API + CI).
- [x] GREEN: method, layanan, agen.
- [x] Sesuaikan ekspektasi Desember di `sidak-forecast-method-api.spec.ts` (memang tugasnya).
- [x] Docs `docs/forecasting-sidak.md`, changelog.
- [x] thermo-nuclear, `pnpm typecheck`, `pnpm lint`, `pnpm build`, spec forecast API.
