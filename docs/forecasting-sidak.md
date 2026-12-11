# Forecasting SIDAK — Referensi Pengembangan

> Dibuat: 8 Juli 2026
> Konteks: Evaluasi metode forecasting pada dashboard SIDAK Forecast

## Periode yang dipakai proyeksi

Proyeksi layanan dan agen menggunakan periode QA yang sudah selesai dalam waktu Asia/Jakarta. Desember selesai pada akhir 15 Desember. Periode Januari berjalan dari 16 Desember hingga akhir Januari. Bulan lain selesai pada hari kalender terakhirnya.

**Lintas tahun (sejak 11 Desember 2026).** Bila jendela bulan dimulai dari Januari (tanpa `startMonth` atau `startMonth` = 1) dan tidak memakai `periodIds`, proyeksi juga membaca semua periode selesai tahun sebelumnya (`forecastHistoryYears` di `forecast-method.ts`). Riwayat layanan (`historical`) dan agen ikut memuat titik tahun itu. Grafik aktual tetap hanya tahun terpilih. Jendela yang dimulai setelah Januari tetap hanya membaca tahun terpilih. Perbarui semua (`refresh-all`) menghitung periode dari jendela yang sama.

**Desember setengah bulan (sejak 11 Desember 2026).** Hitungan temuan Desember dibagi 0,5 (`DECEMBER_PERIOD_WEIGHT`) sebelum dihaluskan, dan proyeksi untuk bulan Desember dikali 0,5. `expectedError` setiap titik ikut dikali bobot bulannya. Ringkasan layanan (`projectedChange`, `expectedError`) memakai satuan bulan berikutnya, sehingga `forecast[0].value − projectedChange` tetap baseline. Uji laju Poisson agen memakai Desember sebagai paparan 0,5. Skor agen (persen) tidak dikoreksi.

Proyeksi layanan membutuhkan minimal dua periode selesai dengan data dalam filter terpilih. Grafik Forecast, Dashboard SIDAK, dan Beranda menandai angka periode berjalan dengan titik kosong yang terpisah dari garis aktual. Jika bulan tersebut punya proyeksi, kedua titik memakai posisi bulan yang sama. Garis proyeksi total juga memakai pita "Kisaran perkiraan" dari `expectedError` (rata-rata galat mutlak backtest, bukan interval kepercayaan 95%); pita hilang saat galat itu null dan tidak pernah dipakai untuk parameter.

## Snapshot dan tombol Perbarui (sejak 8 Desember 2026)

Angka proyeksi layanan dihitung langsung setiap kali filter berubah. Lookup `POST /sidak/dashboard/forecast` selalu mengirim `series` (total dan parameter), juga ketika snapshot belum ada atau sudah usang. `status` (`fresh`, `stale`, `missing`) hanya menyatakan keadaan penjelasan AI.

Snapshot (`sidak_dashboard_forecast_snapshots`) hanya menyimpan penjelasan AI bersama angka yang dipakainya. Kuncinya adalah filter, sidik data, dan horizon. Admin dan trainer berbagi snapshot karena scope mereka sama. Snapshot leader terpisah per daftar agen dan layanan.

Tombol Perbarui di halaman Forecast memanggil `POST /sidak/dashboard/forecast/refresh-all`. Endpoint ini membuat ulang penjelasan AI untuk filter yang dipilih. Untuk tahun, rentang bulan, dan horizon yang sama, endpoint ini juga memastikan setiap kombinasi layanan × (semua tim, tiap tim) yang punya temuan di minimal dua periode selesai punya snapshot segar. Snapshot yang masih segar dipakai ulang tanpa memanggil model, dan narasi dibuat paling banyak tiga sekaligus. Rentang bulan atau horizon lain tetap perlu Perbarui sendiri, tetapi angka proyeksinya sudah tampil tanpa itu. Dashboard SIDAK masih memakai Perbarui Prediksi per filter.

## Metode saat ini: exponential smoothing (sejak 8 Desember 2026)

Proyeksi layanan (total dan per parameter) dan proyeksi agen (skor, temuan, temuan kritis) memakai simple exponential smoothing (SES) dengan α = 0,4 (`apps/api/src/services/sidak/forecast-method.ts`). Nilai proyeksi adalah level terakhir yang dihaluskan. Nilai ini sama untuk setiap bulan horizon, kecuali Desember yang bernilai setengahnya.

- **Galat yang diharapkan.** `expectedError` adalah rata-rata galat absolut backtest rolling-origin. Setiap titik masa lalu diperkirakan hanya dari periode sebelumnya. Nilai ini dikirim di setiap titik proyeksi dan di ringkasan (1 bulan ke depan). Nilainya `null` bila periodenya kurang dari tiga. Pita "Kisaran perkiraan" nanti memakai nilai ini.
- **Arah layanan.** Pergeseran level = level SES sekarang dikurangi rata-rata nilai sebelum tiga periode terakhir. Arah `up/down` hanya diberikan bila pergeseran ini lebih besar daripada galat 1 bulan. Selain itu arahnya `stable`. Lonjakan sekali tidak mengubah arah. `projectedChange` berisi pergeseran ini, sehingga tandanya selalu searah dengan arah.
- **Arah agen (sejak 9 Desember 2026).** Status agen memakai uji laju Poisson (`recentRateShift` di `forecast-method.ts`). Rata-rata temuan tiga periode terakhir (λ₁) dibandingkan dengan rata-rata periode sebelumnya (λ₀, sebanyak n₀ periode): z = (λ₁ − λ₀) / √(λ₁/3 + λ₀/n₀). z ≥ 1,28 berarti `declining`, z ≤ −1,28 berarti `improving`, selain itu `stable`. Uji butuh minimal dua periode sebelum jendela tiga bulan (lima periode total). Agen dengan tiga atau empat periode selalu `stable`. `findingsTrend` = λ₁ − λ₀ (kolom "vs rata-rata lama"), jadi tandanya searah dengan tab. Lonjakan di dalam tiga bulan terakhir ikut dihitung sebagai kenaikan. Lonjakan sebelum jendela itu tidak dihitung.
- **Pantauan.** Agen dengan kurang dari tiga periode belum punya galat backtest, sehingga masuk Pantauan. Layanan tetap diproyeksikan mulai dua periode, dengan arah `stable` dan keyakinan rendah.
- **Horizon.** Proyeksi SES datar, jadi pilihan horizon tidak mengubah angka proyeksi agen. Untuk layanan, horizon hanya menentukan jumlah titik dan `expectedError` di setiap titik.
- **Di halaman.** Di bawah grafik Tren layanan, Forecast menampilkan nama metode, artinya, dan metode sebelumnya (regresi linear) beserta alasan penggantiannya.
- **Keyakinan.** n < 4 rendah, n ≥ 8 tinggi, selain itu sedang. Keyakinan turun satu tingkat bila galat 1 bulan lebih dari 40% rata-rata nilai.

### Backtest yang mendasari (8 Desember 2026)

Backtest memakai data prod Jan–Nov 2026: temuan countable, bukan phantom, staf SIDAK dikeluarkan. Angka adalah galat relatif terhadap metode naif "bulan depan = bulan terakhir"; di bawah 1,00× berarti lebih baik.

| Metode | Layanan, 1 bln | Layanan, 3 bln | Agen (45), 1 bln | Agen, 3 bln |
|---|---|---|---|---|
| Regresi linear (metode lama) | 1,03× | 1,24× | 1,04× | 1,29× |
| SES α 0,4 | 0,83× | 0,89× | 0,82× | 0,80× |
| Rata-rata semua bulan | 0,81× | 0,91× | 0,80× | 0,77× |
| Rata-rata 3 bulan | 0,86× | 0,96× | 0,84× | 0,82× |
| Holt (tren diredam) | 0,92× | 1,12× | 0,97× | 1,11× |
| Theil–Sen | 1,05× | 1,30× | 1,08× | 1,32× |

Call adalah pengecualian. Temuannya naik tajam sejak Juli 2026, dan untuk 3 bulan ke depan tidak ada metode yang lebih baik dari metode naif. Ulangi backtest ini setelah data mencapai 18 bulan atau lebih, karena dengan 11 periode pola musiman belum terbaca.

### Backtest 23 bulan (11 Desember 2026)

Setelah data Rekap QA 2025 diimpor, backtest diulang pada data prod Jan 2025–Nov 2026 (23 periode selesai, total temuan countable per layanan, bukan phantom). Setiap bulan Jan–Nov 2026 diperkirakan hanya dari periode sebelumnya. Angka adalah rata-rata geometris galat relatif terhadap naif untuk 7 layanan.

| Metode | 1 bln | 3 bln |
|---|---|---|
| **SES α 0,4 (dipakai)** | **0,81×** | **0,80×** |
| SES per hari periode | 0,81× | 0,81× |
| Auto-ARIMA (AIC, order kecil) | 0,91× | 0,85× |
| Rata-rata semua bulan | 0,94× | 0,93× |
| Musiman naif (angka tahun lalu) | 1,20× | 1,19× |
| Prophet (musiman tahunan) | 1,37× | 1,72× |

SES tetap dipakai. Prophet lebih buruk daripada naif karena 23 titik bulanan hanya memuat satu siklus tahunan, dan Prophet butuh layanan Python terpisah. ARIMA kalah dari SES di 5 dari 7 layanan. Pola musiman yang konsisten hanya Desember: periode 1–15 Desember berisi sekitar setengah temuan bulan biasa di semua layanan (Des 2025: Call 61, Chat 111). Skala per hari kalender terlalu tinggi untuk Januari (Call 202 vs aktual 174, Chat 362 vs 281), jadi yang dikoreksi hanya Desember dengan bobot 0,5. Bukti Desember baru dari satu tahun; ulangi setelah Desember 2026 selesai.

### Backtest status agen (9 Desember 2026)

Backtest ini memakai data prod Jan–Nov 2026 dan 91 seri agen×layanan dengan minimal 6 bulan. Proyeksi SES α 0,4 tetap yang terbaik: 0,84× naif untuk 1 bulan dan 0,83× untuk 3 bulan. SES α 0,8 mencapai 0,92×. Regresi mencapai 1,07× dan 1,46×. Holt mencapai 1,10× dan 1,38×.

Temuan per agen-bulan berperilaku seperti hitungan Poisson. Mediannya 4, rasio varians/rata-rata sekitar 1,3, dan autokorelasi lag-1 sekitar −0,05. Naik-turun bulanan per agen sebagian besar adalah noise sampel, jadi proyeksi datar memang tepat.

Label status diuji terhadap 3 bulan berikutnya. Label dihitung benar bila rata-rata 3 bulan itu bergerak searah label, relatif terhadap rata-rata sebelumnya. Kolom "Stabil" diukur pada 107 seri per 9 Desember.

| Aturan | Stabil | Memburuk benar | Membaik benar |
|---|---|---|---|
| Pergeseran SES > 1× galat (lama) | 79% | 53% (17) | 74% (42) |
| Pergeseran SES > 0,5× galat | 43% | 53% (43) | 66% (109) |
| **Poisson \|z\| ≥ 1,28 (dipakai)** | **69%** | **68% (22)** | **76% (59)** |
| Poisson + minimal 5 temuan per 3 bulan | 69% | 67% (21) | 77% (57) |
| Poisson \|z\| ≥ 1,96 | 89% | 80% (5) | 90% (21) |
| Binomial eksak p < 0,10 | 79% | 65% (17) | 79% (53) |

Syarat minimal temuan tidak dipakai karena hampir tidak mengubah hasil. Agen dengan temuan kecil (di bawah 3 per bulan) yang diberi label tetap benar 69%. Jumlah kasus "memburuk" masih kecil, jadi backtest ini perlu diulang setelah data mencapai 18 bulan.

## Data Historis CALL (Jan–Jun 2026)

### Sumber Data
- **Service Type:** `call`
- **Filter:** `isCountableFinding()` — temuan dengan nilai < 3 ATAU memiliki catatan ketidaksesuaian/sebaiknya
- **Database:** Supabase `qa_temuan`

### Data Per Bulan

| Bulan | x | Temuan | Keterangan |
|:------|:-:|:------:|:-----------|
| Jan 26 | 1 | **164** | Data awal |
| Feb 26 | 2 | **129** | Turun |
| Mar 26 | 3 | **130** | Stabil |
| Apr 26 | 4 | **122** | Turun |
| Mei 26 | 5 | **106** | Turun |
| Jun 26 | 6 | **156** | Lonjakan naik |

### Catatan Anomali
Juni 2026 menunjukkan lonjakan signifikan (156) setelah tren menurun dari Jan–Mei. Ini membuat model regresi linear kurang representatif.

---

## Metode Forecasting: Evaluasi & Perbandingan

### 1. Regresi Linear (metode lama, sampai 8 Desember 2026)

**Rumus:** `y = a + bx`

**Hasil:**
- **Persamaan:** y = 146,19 − 3,34x
- **Slope (b):** −3,34 (turun ~3 temuan per bulan)
- **Intercept (a):** 146,19

**Korelasi:**
- **r = −0,29** (korelasi negatif lemah)
- **R² = 8,3%** — hanya 8,3% variasi temuan dijelaskan oleh waktu
- **91,7%** sisanya dari faktor lain (sampling, agent performance, seasonality)

**Prediksi:**
| Bulan | x | Prediksi |
|:------|:-:|:--------:|
| Jul 26 | 7 | **123** |
| Agt 26 | 8 | **119** |
| Sep 26 | 9 | **116** |

**Kelemahan:**
- Asumsi linear tidak cocok untuk data dengan spike/fluktuasi
- R² rendah → waktu bukan prediktor utama
- Sensitif terhadap outlier (Juni spike)

### 2. Moving Average (MA-3)

**Rumus:** Rata-rata 3 bulan terakhir

| Bulan | MA-3 |
|:------|:----:|
| Mar | 141 |
| Apr | 127 |
| Mei | 119 |
| Jun | **128** |
| **Jul (prediksi)** | **128** |

### 3. Weighted Moving Average (WMA-3)

**Rumus:** `(3×bulan_terakhir + 2×bulan_kedua + 1×bulan_ketiga) ÷ 6`

**Bobot:** Paling baru = paling berat (3:2:1)

**Prediksi Juli:** `(3×156 + 2×106 + 1×122) ÷ 6 = **134**`

### Perbandingan Prediksi Juli 2026

| Metode | Prediksi | Karakteristik |
|:-------|:--------:|:--------------|
| Linear Regression | **123** | Terus turun, kurang sensitif |
| MA-3 | **128** | Stabil, lagging indicator |
| WMA-3 | **134** | Responsif ke spike terakhir |

---

## Evaluasi lama (Juli 2026)

Bagian di atas mencatat evaluasi awal sebelum backtest. Keputusan dan kontrak yang berlaku ada di "Metode saat ini".
