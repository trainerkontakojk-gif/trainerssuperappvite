# Animasi Beranda dan Ranking

Lane C (perubahan perilaku tampilan di beberapa file). Usulan dan mockup disetujui Fajar 13 Des 2026 ("Buat PR-nya"), mockup "Usulan animasi Beranda dan Ranking".

## Requirement

- Beranda (`/dashboard`, staf):
  - Baris "Perlu perhatian" muncul berurutan (naik pelan dan memudar masuk, 0.4s, jeda 60 ms per baris, maksimal 8 jeda).
  - Angka hitungan "Perlu perhatian", total temuan, dan jumlah agen diaudit di kartu tren menghitung naik ke nilai akhir dalam 600 ms. Saat rentang bulan atau layanan diganti, angka bergerak dari nilai lama ke nilai baru.
  - Garis grafik tren digambar ulang setiap kali rentang atau layanan diganti, bukan hanya saat halaman dibuka.
  - Batang "Temuan per layanan" tumbuh dari kiri saat daftar itu pertama kali terlihat di layar (0.6s, jeda 70 ms per batang).
  - Baris "Perlu perhatian" dan pintasan mengecil sedikit saat ditekan di HP.
- Ranking (`/sidak/ranking`):
  - Baris tabel muncul berurutan (0.3s, jeda 35 ms, maksimal 8 jeda).
  - Garis penanda tab Tabel/Matriks bergeser ke tab yang dipilih (0.28s, `--ease-sheet`).
  - Isi tab memudar masuk 0.18s saat tab diganti.
  - Titik di Matriks muncul berurutan (membesar dan memudar masuk, 0.3s, jeda 20 ms, maksimal 24 jeda).
  - Baris tabel mengecil sedikit saat ditekan di HP.
- Peringkat 1 berarti temuan terbanyak, jadi tidak ada efek yang terkesan merayakan.
- `prefers-reduced-motion: reduce`: semua animasi di atas mati, angka langsung tampil di nilai akhir, penanda tab pindah tanpa transisi.
- Konten tidak pernah tertahan: animasi masuk memakai `animation-fill-mode: backwards`, tidak ada konten yang disembunyikan sampai JavaScript berjalan, kecuali batang layanan yang menunggu terlihat dan tetap tampil penuh bila `IntersectionObserver` tidak ada.
- Tanpa library baru. framer-motion tidak dipakai di dua halaman ini supaya Beranda, halaman pertama staf, tidak memuat sekitar 34 sampai 50 KB gzip tambahan.

## Design

- CSS di `apps/web/src/index.css`, semua animasi di dalam `@media (prefers-reduced-motion: no-preference)`. Keyframes bersama `motion-rise` dan `motion-fade`. Urutan baris lewat custom property `--i` di `style`.
- Hook `apps/web/src/hooks/useCountUp.ts` (requestAnimationFrame, easeOutQuart). Membaca `prefers-reduced-motion` lewat `useMediaQuery`.
- `TabsIndicator` di `components/ui/tabs.tsx` membungkus `Tabs.Indicator` Base UI (CSS var `--active-tab-*`). Opt-in: hanya Ranking yang memakainya, tab lain tetap memakai garis bawah lama.
- Grafik: `TrendChart` sudah memberi `key` rangkaian nilai seri pada grup garis dan area, jadi garis sudah digambar ulang saat rentang diganti. Spec hanya mengunci perilaku itu; tidak ada perubahan di `TrendChart`.

## Tasklist

- [x] RED: `motion-beranda-ranking.spec.ts` (hermetic) di viewport HP: nama dan jeda animasi baris, hitungan yang melewati angka antara, batang tumbuh setelah terlihat, penanda tab sejajar dengan tab aktif, panel dan titik matriks; versi `reducedMotion: "reduce"` tanpa animasi dan tanpa angka antara.
- [x] CI: job baru `web-e2e-hermetic` menjalankan spec ini plus `home-staff.spec.ts` dan `sidak-ranking.spec.ts` (layar yang disentuh perubahan ini), karena browser tidak bisa dipasang di sandbox pengerjaan.
- [x] GREEN: CSS, hook, komponen Beranda, Ranking, tabs, matriks.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
- RED di CI (komit pertama PR #194): 3 gagal sesuai harapan (nama animasi baris Beranda dan Ranking masih `none`, penanda tab belum ada), 30 lulus, termasuk `home-staff.spec.ts` dan `sidak-ranking.spec.ts` di kode lama. Tes Beranda reduced motion sudah lulus di kode lama karena memang belum ada animasi.
- Build: chunk `dashboard` (Beranda) tidak mengimpor chunk framer-motion.
