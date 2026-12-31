# Redesain Telaah lintas modul (Lane D)

## Requirement

- KETIK, PDKT, dan Telefun menampilkan skor dan cakupan jawaban, prioritas perbaikan, pertanyaan konsumen, temuan lain, skor aspek, hal yang sudah baik, dan catatan.
- Pertanyaan belum atau sebagian terjawab tampil terlebih dahulu. Pertanyaan terjawab bisa dibuka saat dibutuhkan.
- Desktop memakai dua panel dengan gulir terpisah. HP mengutamakan hasil, dengan sumber di lembar bawah. Aksi sekunder masuk menu dan kontrol utama memiliki target 44 px.
- Pertahankan penanda dua arah, pemutaran, unduhan, hak akses, status, retry, riwayat, serta hasil lama. #318 dan #319 tetap menjadi dasar. Skor, AI, API, dan database di luar lingkup.

## Design

Gunakan token tema serta komponen menu dan dialog yang sudah ada. Gunakan data aktual dan pertahankan pemberitahuan untuk data historis yang belum lengkap. Tampilkan bukti hanya jika tersedia. Lembar bukti dapat ditutup dengan Escape dan mengembalikan fokus. Bukti yang membuka temuan memindahkan fokus ke temuan itu. Telefun menyajikan aspek sebagai daftar tanpa grafik radar. PDF tetap memuat sumber dan hasil.

## Tasklist

- [x] Jalankan RED Playwright hermetik untuk tampilan HP dan navigasi bukti.
- [x] Terapkan hierarki, panel sumber, dan aksi lintas modul.
- [x] Jalankan regresi desktop, HP, tema gelap, status, hasil lama, keyboard dan aksesibilitas. Periksa tangkapan layar.
- [x] Audit UI dan tinjau diff. Jalankan gate lint, typecheck, unit web, dan build.
- [x] Commit dan push branch kerja. Buka PR draf #320 ke main.

## Telaah implementasi

Graphify, Impeccable, dan deslop UI tidak tersedia di Cloud. Penelusuran memakai impor dan `rg`. Audit manual membandingkan gambar HP dan desktop dengan HTML referensi. Perbaikan mencakup kepala halaman HP agar satu baris, judul bukti yang berulang, bingkai pada temuan, dan tombol pembuka rincian skor.

Tinjauan lintas modul mengikuti penanda dari hasil ke bukti dan kembali, termasuk saat pertanyaan terjawab terlipat. Pada PDKT, tujuan penanda dikenali dari panel yang memuatnya agar perpindahan fokus dari email ke hasil menutup dialog HP. Perubahan terbatas pada antarmuka dan pengujian web. Kontrak API, perhitungan skor, status telaah, dan skema data memakai jalur yang sudah ada.

Playwright lokal memakai Chromium bawaan Cloud dengan konfigurasi sementara yang tetap menggunakan target loopback dan fixture hermetik repo. Tangkapan layar terang dan gelap diperiksa di HP dan desktop. Pengujian lokal berfokus pada tahap Telaah, termasuk hasil lama, hak akses hanya-baca, dan baca ulang PDF. Suite browser yang lebih luas dijalankan oleh CI PR.
