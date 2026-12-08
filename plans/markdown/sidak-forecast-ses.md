# Forecast SIDAK: exponential smoothing menggantikan regresi linear

Lane D (kontrak respons API forecast berubah). Langkah 1 dari 3; pita kisaran dan redesain halaman menyusul.

## Requirement

- Backtest rolling-origin pada data prod Jan–Nov 2026 (2026-12-08, disetujui Fajar) menunjukkan regresi linear lebih buruk daripada tebakan naif. Galat relatifnya 1,03× (1 bulan) dan 1,24× (3 bulan) untuk layanan, serta 1,04× dan 1,29× untuk 45 agen. Simple exponential smoothing (SES, α = 0,4) termasuk metode terbaik: 0,83× dan 0,89× untuk layanan, 0,82× dan 0,80× untuk agen. Fajar setuju memakai SES.
- Forecast layanan (total dan per parameter) dan forecast agen (skor, temuan, temuan kritis) memakai SES. Nilai proyeksi adalah level terakhir yang dihaluskan, sama untuk setiap bulan horizon.
- Arah (layanan `up/down/stable`, agen `declining/improving/stable`) diukur dari pergeseran level, yaitu level SES sekarang dikurangi rata-rata nilai sebelum 3 periode terakhir (lebih sedikit bila datanya pendek). Arah hanya diberikan bila pergeseran itu lebih besar daripada rata-rata galat backtest 1 langkah (MAE). Lonjakan sekali, termasuk lonjakan yang terjadi tepat sebelum jendela 3 periode, tidak boleh membuat agen dicap membaik atau memburuk.
- MAE butuh minimal 3 periode. Agen dengan kurang dari 3 periode masuk Pantauan (`insufficient_data`). Layanan dengan 2 periode tetap diproyeksikan, berarah `stable` dan berkeyakinan rendah.
- API mengirim rata-rata galat backtest per titik proyeksi (`expectedError`, `null` bila datanya belum cukup). Nilai ini bahan pita kisaran pada langkah 2.
- Keyakinan: n < 4 rendah, n ≥ 8 tinggi, selain itu sedang. Keyakinan turun satu tingkat bila MAE / rata-rata nilai > 0,4. Tanpa MAE, keyakinannya rendah.
- `findingsSlope` agen diganti `findingsTrend`, yaitu pergeseran level temuan per periode. Lane diurutkan dengan nilai ini.
- Versi kontrak snapshot dinaikkan sehingga proyeksi regresi yang tersimpan dianggap usang.

## Design

- Modul baru `apps/api/src/services/sidak/forecast-method.ts` berisi `smoothLevels`, `backtestMae`, `levelShift`, `classifyLevelShift`, dan `forecastConfidence`. Modul ini dipakai `dashboard-forecast.ts` dan `forecast.ts`.
- Tipe: `SidakForecastSummary.method` menjadi `"exponential-smoothing"`. Ditambah `SidakForecastSummary.expectedError` (MAE 1 langkah) dan `SidakForecastPoint.expectedError`. `SidakAgentForecastEntry.findingsSlope` menjadi `findingsTrend`, dan quickview ikut diganti.
- Insight AI mengelompokkan parameter berdasarkan `summary.direction`, bukan tanda delta.
- Web: `forecastMethodLabel` menampilkan "Pemulusan eksponensial"; `AgentRow` membaca `findingsTrend`. Tata letak tidak berubah.

## Tasklist

- [x] RED: `apps/web/e2e/sidak-forecast-method-api.spec.ts`, berupa project stub yang didaftarkan di config API dan CI. Datanya pola naik terus, lonjakan sekali, turun terus, dan 2 periode untuk agen, plus lonjakan untuk layanan.
- [x] GREEN: modul metode, kedua service, tipe, dan web.
- [x] Sesuaikan ekspektasi `sidak-forecast-periods-api.spec.ts` dengan SES. Ini memang tugasnya; batas periode yang diuji tidak berubah.
- [x] Docs `docs/forecasting-sidak.md` dan changelog.
- [x] thermo-nuclear, lalu `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan spec hermetik forecast web.
