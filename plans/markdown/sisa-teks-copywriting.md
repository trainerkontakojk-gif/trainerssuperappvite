# Sisa temuan audit teks

Lane C. Asal: laporan audit copywriting; enam prioritasnya selesai di `teks-prioritas-copywriting.md`. Fajar meminta sisanya dilanjutkan (26 Des 2026).

## Requirement

- Satu hal memakai satu istilah, menurut tabel "Istilah di layar" di `docs/glossary-qa.md`.
- Judul dan tombol memakai huruf besar hanya di awal.
- Telefun: sesi masuk yang habis dan koneksi yang putus di tengah panggilan punya pesan sendiri.
- Log aktivitas tidak menampilkan kode seperti `reset_password`.
- Pesan gagal tidak memuat nama variabel, isi respons mentah, atau bahasa Inggris.

## Design

- Hanya teks tampilan. Nilai internal, isi database, dan judul kolom template impor tetap.
- `routes/dashboard/activity-labels.ts` (baru) memetakan kode log ke tulisan; kode yang belum dikenal dirapikan, bukan disembunyikan.
- `apiErrorMessage` di `lib/api/unwrap-response.ts` hanya meneruskan pesan yang memang ditulis untuk pengguna. Rincian teknis tetap ada di konsol.
- `mapTelefunTransportError` membaca kode `telefun_auth` dan `telefun_network` yang sudah dikirim sesi.

## Tidak diikuti dari laporan

- "Gemini Live" di pengaturan pemangkasan konteks: memang hanya berlaku untuk Gemini.
- Batas panjang kata sandi saat masuk: akun lama bisa terkunci.
- "Folder" di KTP dan "Input audit" di detail agen: nama resmi.

## Tasklist

- [x] RED: `activities.spec.ts`, `telefun-call.spec.ts`, dan spec yang memuat teks lama
- [x] GREEN
- [x] Typecheck, lint, build, unit test
