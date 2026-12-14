# TNA redesign

Lane D: redesign besar tampilan TNA dan EFEK (web), plus satu tambahan respons API untuk foto agen terdampak.

## Requirement

Terapkan mockup "Redesign TNA" (disetujui Fajar 14 Des 2026: "setuju. tapi pakai skill impaccable untuk
implementasi") ke semua halaman TNA: Kebutuhan, Detail parameter, Rencana (daftar, detail, formulir),
Evaluasi, Hasil rencana, Katalog program, dan EFEK (laporan, program, sesi, impor peserta).

Kriteria:

- Semua halaman memakai kerangka bersama `Surface` (judul, deskripsi, meta, aksi, lokasi) dari
  `apps/web/src/routes/tna/shared.tsx`; sub-halaman menampilkan jejak lokasi `TNA › …` dan tidak lagi
  memakai tautan "Kembali".
- Tidak ada kartu angka besar (hero-metric). Ringkasan ditulis sebagai kalimat dengan angka tabular.
- Status memakai `StatusDot` (titik + teks), bukan chip berwarna atau garis tepi samping.
- Tabel memakai `DataTable`: di bawah 640px baris ditumpuk dengan label kolom (`data-label`).
- Formulir panjang memakai `StickyBar` di bawah yang menyebut jumlah perubahan yang belum disimpan.
- Pilihan pendek (Jenis gap, Kelompokkan menurut) memakai `ChoiceGroup` bersegmen.
- Menonaktifkan program dikonfirmasi lewat dialog yang menyebut berapa rencana memakainya.
- Kontrol sentuh minimal 44px di HP; tautan lokasi 44px di HP, 32px mulai `sm`.
- Memuat memakai skeleton tabel; gagal memakai `StatePanel` dengan tombol coba lagi.
- Kata "agent" di UI menjadi "agen".

Non-goal: foto peserta di EFEK (perlu perubahan API terpisah), perubahan data atau migrasi.

## Design

- Prinsip impeccable diterapkan manual (alat impeccable tidak bisa dijalankan di sandbox):
  kontras ≥ 4.5:1, angka tabular, tanpa hero-metric, tanpa garis tepi samping, tanpa emoji,
  skeleton bukan spinner, gerak 150–250 ms.
- Penanda modul "TNA" di kepala halaman tetap ada, sama seperti modul lain.
- Rute: `tnaCatalogRoute` menerima `?ubah=baru|<uuid>` untuk tampilan ubah program.

## Tasklist

- [x] Primitif bersama di `routes/tna/shared.tsx`
- [x] Kebutuhan + Detail parameter (foto agen terdampak lewat API)
- [x] Rencana: daftar, detail, formulir
- [x] Evaluasi
- [x] Hasil rencana
- [x] Katalog program
- [x] EFEK: laporan, program, sesi, impor
- [x] Spec E2E disesuaikan; spec TNA/EFEK hermetik ditambahkan ke CI
- [ ] Foto peserta di EFEK (ditunda)

## Catatan verifikasi

- Dijalankan di sandbox: typecheck web (app + e2e), eslint `src/routes/tna` dan spec yang berubah,
  prettier pada berkas yang disentuh. Hasil lengkap ada di commit terakhir branch `duet/redesign-tna`.
- Tidak bisa dijalankan di sandbox: E2E browser (Chrome tidak bisa diunduh) dan E2E API (tanpa Supabase
  lokal). Spec TNA/EFEK hermetik sekarang ada di CI, jadi akan berjalan di PR.
- Belum dicek di HP sungguhan.
