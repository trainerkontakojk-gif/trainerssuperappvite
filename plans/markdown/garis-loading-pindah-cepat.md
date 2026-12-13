# Garis loading saat pindah halaman dua kali dengan cepat

Lane B (perbaikan bug, dibuktikan dulu dengan tes). Bagian dari pilihan Fajar 13 Des 2026 ("Semuanya sekaligus", lalu "Buat PR") untuk papan "Muat" di mockup animasi. Catatan lama menyebut: garis tipis `.page-load-bar` bisa hilang terlalu cepat kalau pengguna pindah halaman lagi saat halaman sebelumnya masih dimuat.

## Requirement

- Ketuk SIDAK, lalu ketuk KETIK sebelum SIDAK selesai dimuat: garis tipis tetap tampil sampai halaman KETIK tampil, walaupun modul SIDAK tiba lebih dulu.

## Tasklist

- [x] RED: tes baru di `transisi-halaman.spec.ts` (hermetic): modul SIDAK dan KETIK ditahan; SIDAK dilepas lebih dulu (tes menunggu modulnya selesai terkirim), lalu KETIK. Setiap kali garis tipis hilang dicatat; garis harus masih ada setelah SIDAK tiba, dan hanya boleh hilang saat judul halaman KETIK sudah tampil. Tanpa jeda waktu tetap. Dijalankan oleh step CI yang sudah ada.
- [x] Kalau tes lulus di kode main, bug tidak terbukti: laporkan, jangan ubah kode.
- [ ] (Tidak perlu) Kalau gagal: cari sebabnya dari hasil CI, perbaiki `components/layout/PageTransition.tsx` / `pageSignal.ts`.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi dibuktikan di CI.
- CI run 49129556394 (commit d07915a, kode main tanpa perubahan): tes baru lulus bersama 53 tes lain di step yang sama. Bug tidak terbukti, kode tidak diubah. Fajar 14 Des: "Simpan tesnya", jadi tes disimpan sebagai penjaga.
