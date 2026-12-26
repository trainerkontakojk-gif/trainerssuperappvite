# Enam perbaikan teks prioritas

Lane C. Asal: pemeriksaan laporan audit copywriting; Fajar menyetujui enam perbaikan ini (26 Des 2026).

## Requirement

- Periode QA: penanda periode berjalan bertulisan "Berjalan". Sejak 16 Desember penanda itu ada di Januari tahun depan, jadi "Bulan ini" salah.
- Nilai temuan 0 sampai 3 memakai satu daftar label (`NILAI_LABELS`) di form tambah, form edit, dan laporan agen.
- Halaman galat berbahasa Indonesia dan tidak menampilkan pesan mentah. Galat masuk, daftar, dan ganti password juga.
- Password baru minimal 8 karakter dengan 1 huruf besar dan 1 angka saat daftar, ganti, dan atur ulang. Masuk tidak memeriksa panjang, supaya akun lama tidak terkunci.
- Petunjuk impor temuan: "Hanya file .xlsx".
- Kolom saran QA di SIDAK bernama "Sebaiknya".

## Design

- `apps/web/src/lib/auth-messages.ts` (baru): aturan password dan peta kode galat Supabase ke pesan Indonesia, dipakai `AuthModal`, `account`, dan `reset-password`. Kode yang tidak dikenal memakai pesan umum.
- `ErrorPage` dipakai `ErrorBoundary` dan `defaultErrorComponent` router; sebelumnya router menampilkan halaman bawaannya yang berbahasa Inggris. Tombolnya memuat ulang halaman, karena mencoba ulang tanpa memuat ulang tidak memulihkan kode halaman yang gagal diunduh.
- Header Excel tidak berubah: "Seharusnya" di ekspor laporan data dan "Sebaiknya" di template impor.
- Aturan ini diperiksa di browser. Batas di server ditentukan pengaturan Supabase Auth dan tidak diubah di sini.

## Tasklist

- [x] RED: `pesan-akun.spec.ts` dan tes SIDAK terkait
- [x] GREEN
- [x] Typecheck, lint, build, unit test web
