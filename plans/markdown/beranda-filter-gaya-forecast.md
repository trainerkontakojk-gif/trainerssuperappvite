# Filter Beranda bergaya Forecast

## Requirement

- Filter kartu "Tren temuan QA" di Beranda memakai kontrol yang sama dengan Forecast: Layanan, Tahun, dan satu rentang Bulan, berlabel. Tim dan Periode proyeksi tidak ikut (pilihan Fajar, 23 Des 2026).
- Bawaan tetap periode QA berjalan. Ganti tahun membuka Januari s.d. bulan terakhir yang sudah berjalan di tahun itu; bulan sesudahnya nonaktif.
- Di bawah 1024px filter menjadi satu tombol yang membuka lembar.
- "Temuan per layanan" dan tautan penyebab ikut tahun data. "Periode QA terakhir" di kepala halaman tetap periode terbaru. Proyeksi hanya tampil untuk tahun periode berjalan.

## Design

- Pakai ulang `FilterSelect`, `MonthRangePicker` (prop baru `maxMonth`), dan `FilterSheet`. Tidak ada komponen baru.
- `useDashboardTrend` menyimpan satu cakupan `{ year, start, end }`. Data membawa `trendYear`, supaya tautan dan proyeksi tidak salah tahun selama data baru dimuat.
- `GET /sidak/dashboard/trend?year=` menambah `availableYears` lewat `availableYearsFromPeriods`, dari periode yang sudah dibaca. Web tetap jalan dengan API lama: daftar tahun jatuh ke `getSidakSelectableYears` tanpa periode.

## Tasklist

- [x] RED di spec Beranda, lalu implementasi web dan API.
- [x] GREEN di desktop dan HP, screenshot dicek.
- [x] Typecheck, lint, build.
