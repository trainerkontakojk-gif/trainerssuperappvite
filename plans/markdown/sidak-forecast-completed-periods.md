# Forecast SIDAK dari periode selesai

## Requirement

- Gunakan periode QA yang sudah selesai sebagai dasar proyeksi layanan dan agen.
- Periode Desember selesai setelah tanggal 15 WIB. Periode Januari mencakup 16 Desember sampai akhir Januari.
- Nilai periode berjalan ditampilkan sebagai titik terpisah dari garis aktual. Proyeksi berawal setelah periode terakhir yang dipakai model.
- Perubahan ini berfokus pada batas periode. Pita kisaran adalah tahap berikutnya.

## Design

Gunakan kalender forecast SIDAK bersama. Backend menyaring periode sebelum agregasi atau regresi dan memakai basis data selesai untuk cache. Grafik menampilkan nilai parsial dan proyeksi dalam satu posisi bulan, dengan penanda terpisah.

## Tasklist

- Tambahkan Playwright RED untuk batas Desember di API dan tampilan periode berjalan.
- Terapkan cutoff bersama serta penanda grafik.
- Verifikasi regresi, lint, typecheck, dan build.
