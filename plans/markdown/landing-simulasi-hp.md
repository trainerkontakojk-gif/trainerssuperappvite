# Landing simulasi di HP (KETIK, Telefun, PDKT)

Mockup disetujui Fajar 2026-12-25: https://claude.ai/artifact/5wEo8uEyGXGxZSsgwy1WJw. Lane C, hanya `apps/web`.

## Requirement

- Di bawah 1024px, tiga landing terasa seperti aplikasi: isi langsung tampil, aksi utama terjangkau jempol. Laptop tidak berubah.
- Semua keadaan yang ada tetap ada: memuat, gagal + coba lagi, kosong, belum ditugaskan, jatah habis, modul belum dibuka.
- Bukan cakupan: layar latihan, Telaah, Riwayat, API, database.

## Design

- `LandingMobile.tsx` (bersama): kerangka, tombol alat, daftar baris, hasil telaah, rata-rata per aspek, contoh di lembar bawah, tombol mulai yang menempel di atas tab bawah.
- `<Modul>LandingMobile.tsx`: memetakan ringkasan modul ke komponen bersama.
- `routes/<modul>/index.tsx` memilih tata letak lewat `useMediaQuery(LG_MEDIA_QUERY)`; hanya satu yang dirender.
- Contoh telaah memakai komponen yang sama dengan laptop (`layout="plain"`): chip mendatar, tanpa bingkai.
- `AppHeader` menulis nama modul lebih besar di landing HP.

## Tasklist

1. `landing-simulasi-hp.spec.ts` (`@hp`) RED.
2. Komponen bersama, lalu tiga modul, sampai GREEN.
3. Sesuaikan tes landing lama yang memeriksa tata letak 390px lama.
4. thermo-nuclear, typecheck, lint, build, PR.
