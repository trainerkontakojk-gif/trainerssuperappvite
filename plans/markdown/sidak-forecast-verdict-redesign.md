# Redesain halaman Forecast SIDAK (kesimpulan, parameter, agen bertab)

Lane D (redesain UI signifikan). Lanjutan dari `sidak-forecast-redesign.md` (Oktober 2026). Langkah 3 dari 3, setelah SES (`sidak-forecast-ses.md`) dan pita kisaran (0e31a356). Rujukan visual: artifact desain "Redesign Forecast SIDAK" (data contoh).

Hanya web. Snapshot forecast sudah membawa `series.parameters` per parameter (nilai, `summary.direction`, `projectedChange`, `expectedError`), jadi API dan tipe tidak berubah.

## Requirement

1. **Kalimat kesimpulan** menggantikan `ForecastSummary` di atas grafik: "Temuan {layanan} diperkirakan {naik ke | turun ke | tetap di} sekitar {bawah}–{atas} per bulan hingga {bulan terakhir horizon}." Kisaran = nilai proyeksi ± `expectedError` titik terakhir (bawah tidak kurang dari 0); tanpa `expectedError` tampil "sekitar {nilai}". Arah dari `summary.direction` total. Status data (segar/usang/belum ada) tetap terlihat sebagai satu baris pendek; label metode dan jumlah titik pindah ke dalam `<details>`.
2. **Strip angka kunci** di bawah kalimat: bulan selesai terakhir (nilai), periode berjalan (nilai saja, warna amber, tanpa teks penjelasan; hanya muncul bila ada periode berjalan), perkiraan per bulan.
3. **Grafik satu seri**: pemilih "Tampilkan" (Total temuan + semua parameter) menggantikan chip seri dan toggle prediksi. Tombol "Kembali ke total" muncul saat parameter terpilih. Prediksi selalu tampil bila snapshot ada. Pita kisaran ikut tampil untuk parameter terpilih (bukan hanya total), memakai `expectedError` seri itu.
4. **Periode berjalan berwarna amber** di grafik (titik dan legenda), tanpa teks tambahan. Berlaku di semua pemakai `ParamTrendChart`.
5. **"Cara membaca perkiraan"** sebagai `<details>` tertutup di bawah grafik, berisi insight AI (`ForecastInsightPanel`) serta metode/jumlah titik/periode terakhir.
6. **Panel "Parameter yang bergerak"** dari `snapshot.series.parameters`:
   - Kelompok dari `summary.direction`: "Naik, perlu perhatian" (up, merah), "Turun" (down, hijau), "Hampir tetap" (stable).
   - Baris: nama, perubahan bertanda (`projectedChange`, 1 desimal, format id-ID, minus "−"), dan "rata-rata {baseline} → {proyeksi}" dengan baseline = proyeksi − `projectedChange`. Urut menurut |perubahan|.
   - Ringkas (bawaan): maks 3 baris per kelompok naik/turun, sisanya "+N lainnya: nama, nama"; kelompok hampir tetap jadi satu kalimat. Tombol "Lihat semua {n} parameter" / "Ringkas daftar" (`aria-expanded`).
   - Baris adalah tombol (`aria-pressed`); klik memilih parameter itu di grafik dan menggulir ke grafik. Baris terpilih bertanda "Di grafik".
   - Disembunyikan bila snapshot belum ada atau tidak ada parameter.
7. **Agen bertab** menggantikan 4 lajur: tab Memburuk (bawaan), Membaik, Stabil/stagnan, Pantauan, masing-masing dengan jumlah. Isi tab = daftar `AgentRow` yang sama. Tab kosong menampilkan pesan kosong yang ada sekarang. Kasus "hanya Pantauan" tetap memakai panel kosong yang ada.
8. Perilaku yang tidak berubah: filter, horizon, tombol Perbarui, state loading/error/kosong, cakupan leader.

## Design

- Komponen baru di `apps/web/src/components/sidak/forecast/`: `ForecastVerdict.tsx` (1+2), `ForecastSeriesPicker.tsx` (3), `ForecastParameterPanel.tsx` (6), `ForecastAgentTabs.tsx` (7). Logika murni (kalimat, pengelompokan parameter) di `utils/forecastFormat.ts` atau file util baru di folder yang sama.
- `useForecastSeries` disederhanakan ke satu `selectedSeries: "total" | <label parameter>`; reset saat `resetKey` berubah. `SeriesControls.tsx`, `ForecastSummary.tsx`, `ForecastLane.tsx` dihapus bila tidak dipakai lagi.
- `ParamTrendChart`: pita untuk seri apa pun yang punya `expectedError` ketika hanya satu seri prediksi tampil; titik berjalan dan legenda "Periode berjalan" memakai `var(--warning)`.
- Token: warna status lewat `FORECAST_STATUS` / token yang ada; tidak ada hex baru di komponen.

## Tasklist (satu commit per bagian)

- [x] A. Kesimpulan + strip + pemilih seri + pita parameter + amber + details. RED: `apps/web/e2e/sidak-forecast.spec.ts`.
- [x] B. Panel parameter. RED dulu.
- [x] C. Agen bertab. RED dulu.
- [x] Ekspektasi E2E lama yang menguji tata letak lama (chip seri, 4 lajur, `forecast-summary`) disesuaikan; ini memang bagian tugas dan disebut di commit.
- [x] Docs `docs/design.md` / `docs/forecasting-sidak.md` bila perilaku yang terdokumentasi berubah; changelog per commit.
- [x] thermo-nuclear + impeccable audit, lalu `pnpm typecheck`, `pnpm lint`, `pnpm build`, spec forecast browser.
