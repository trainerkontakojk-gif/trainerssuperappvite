# Periode audit pada daftar agen SIDAK

## Requirement

Daftar agen memakai satu bulan acuan untuk membandingkan skor. Bulan terbaru yang punya catatan audit dalam cakupan daftar menjadi pilihan awal. Pengguna bisa memilih bulan lain, termasuk bulan berjalan yang belum berisi data. Agen di roster tetap bisa dicari dan dibuka walau belum punya catatan audit pada bulan acuan.

## Design

- Backend menentukan bulan otomatis dan cakupan setelah menyaring agen dan layanan sesuai akses serta aturan daftar. Pilihan manual tersedia sampai bulan berjalan menurut kalender Asia/Jakarta. Jika satu tahun belum punya data, gunakan bulan berjalan untuk tahun kini atau Desember untuk tahun lampau.
- Kartu menunjukkan skor dan status bulan acuan. Audit bersih yang tercatat menampilkan `100%` dan `0 temuan`. Jika bulan acuan kosong, gunakan label `Belum ada catatan audit [bulan]` dan tampilkan skor historis sebelumnya beserta bulan sebagai konteks netral jika tersedia. Jika tahun yang dipilih kosong untuk agen itu, gunakan `Belum ada catatan audit tahun ini` untuk tahun berjalan dan sebut tahun untuk tahun lampau.
- Urutan skor menggunakan skor bulan acuan. Agen tanpa skor berada di bawah. Filter `Belum ada catatan audit [bulan]` memprioritaskan agen yang catatannya paling lama kosong. `Nama A–Z` tetap mengikuti nama. Header menampilkan bulan dan jumlah agen yang tercatat dalam cakupan roster.
- Aktifkan mode periode pada konsumen yang membutuhkan perbandingan bulanan. Pertahankan kontrak daftar yang dipakai pemilih agen dan Workspace Data. Beranda dan daftar tujuan `status=below` memakai periode acuan yang sama untuk hitungan dan skor di bawah target.

## Tasklist

- [x] Jalankan Playwright RED untuk pemilihan periode, audit bersih, catatan kosong, dan urutan skor bulan acuan. Browser gagal karena ringkasan periode belum tampil. API lokal mengembalikan `200` tanpa metadata periode.
- [x] Terapkan perhitungan periode di backend, lalu hubungkan kartu, filter, dan daftar tujuan dari Beranda.
- [x] Perbarui dokumentasi kanonis dan changelog. Playwright browser lulus untuk 8 skenario Agen dan 2 skenario Beranda. Playwright API lulus untuk 11 skenario di Supabase lokal. `pnpm typecheck`, `pnpm lint`, `pnpm build`, serta `git diff --check` lulus.
