# Animasi Monitoring, Kegiatan dan Riwayat latihan

Lane C (perubahan perilaku tampilan). Fajar bertanya "Selanjutnya motion apa?" (13 Des 2026), memilih "Semuanya sekaligus", melihat papan "Monitoring", "Kegiatan" dan "Riwayat latihan" di mockup "Usulan animasi Beranda dan Ranking", lalu menjawab "Buat PR". Perbaikan garis loading (papan "Muat") dikerjakan di PR terpisah.

## Requirement

- Monitoring: garis bawah tab (Riwayat, Biaya AI, Harga & kurs, Model, Pemakaian akun) bergeser ke tab yang dipilih (`TabsIndicator`, 0.28s), bukan muncul di tempat.
- Monitoring, Biaya AI: enam angka "Ringkasan biaya" menghitung naik (`CountUp`, 0.6s); saat bulan atau filter berganti, angka bergerak dari nilai lama ke nilai baru. Angka "-" (nol) tetap "-".
- Monitoring, Pemakaian akun: tiga angka (Data dibaca, Permintaan, Akun aktif) menghitung naik.
- Monitoring: baris tabel dan daftar HP di Riwayat, Biaya AI (per pengguna) dan Pemakaian akun muncul berurutan (`motion-rise` 0.3s, 40 ms per baris, maks. 8 baris).
- Kegiatan: kartu muncul berurutan (`motion-rise` 0.3s, 50 ms per kartu lintas program, maks. 8); saat tahun atau program berganti, kartu muncul lagi. Foto kartu memudar masuk 0.3s setelah selesai dimuat (`data-loaded`).
- Riwayat latihan (KETIK, PDKT, Telefun): pil pilihan cakupan ("Riwayat saya" / "Admin & Trainer", atau "Semua panggilan") bergeser ke pilihan yang aktif (0.28s). Baris tabel riwayat (milik sendiri dan Admin & Trainer) muncul berurutan seperti Monitoring.
- `prefers-reduced-motion: reduce`: tanpa gerak, angka langsung di nilai akhir, foto langsung tampil.
- Tanpa library baru; teks angka akhir tidak berubah.

## Design

- `index.css`: kelas bersama `.motion-row` (`motion-rise`, `--i`, 40 ms, maks. 8) di blok "Gerak bersama"; `.scope-pill` (posisi dari CSS var `--pill-left`/`--pill-width`, transisi 0.28s). Semua gerak di dalam `@media (prefers-reduced-motion: no-preference)`.
- `routes/monitoring/MonitoringPage.tsx`: `TabsList` `relative`, trigger `after:hidden`, `<TabsIndicator className="bg-primary" />`.
- `routes/monitoring/components/usage/UsageParts.tsx`: `UsageSummary` memakai `CountUp` (format `formatIdr` / `formatCount`).
- `routes/monitoring/components/BiayaTab.tsx`, `HistoryTable.tsx`, `PemakaianAkunTab.tsx`: baris `motion-row` + `--i`; `PemakaianAkunTab` angka ringkasan lewat `CountUp` dan `dl aria-label="Ringkasan pemakaian"`.
- `routes/kegiatan.tsx` + `routes/kegiatan.css`: kartu `--i` lintas grup, `key` grup dari tahun+program supaya kartu dipasang ulang saat filter berganti; foto `data-loaded` lewat `onLoad`/`onError` (dan `complete` untuk foto dari cache).
- `routes/practice/StaffHistory.tsx`: `PracticeHistoryScope` memakai satu `span.scope-pill` yang diukur dari link terpilih; baris `motion-row`. `routes/ketik/history.tsx`, `routes/pdkt/history.tsx`, `routes/telefun/history.tsx`: baris `motion-row` + `--i`.
- `docs/design.md` §6: catat aturannya.

## Tasklist

- [x] RED: `motion-monitoring-kegiatan-riwayat.spec.ts` (hermetic, semua `/api` di-mock): gerak normal dan reduced motion untuk Monitoring (Biaya AI, Pemakaian akun), Kegiatan, dan Riwayat Admin & Trainer.
- [x] CI: step baru di job `web-e2e-hermetic` menjalankan spec ini bersama `monitoring-biaya.spec.ts` dan `practice-staff-history.spec.ts` (halaman yang sama). `kegiatan.spec.ts` sempat ikut, tetapi tes axe-nya gagal di kode main (lihat catatan verifikasi), jadi dikeluarkan lagi.
- [x] GREEN: file di Design.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, unit test, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
- Lokal setelah GREEN: `pnpm typecheck` lulus, `pnpm lint` 0 error (77 peringatan lama), `pnpm build` lulus, `vitest run src/__tests__` 821 lulus dan 6 gagal (`layout-scroll-contract`, `sidak-filter-pairing`, sama dengan di main), `git diff --check` bersih.
- CI tes RED (run 49128375896, commit 05510ab): 5 tes animasi gagal seperti seharusnya (Monitoring, Kegiatan, Riwayat latihan gerak normal; Monitoring dan Riwayat latihan reduced-motion). Tes reduced-motion Kegiatan lulus karena di main memang belum ada gerak. Spec lain di step yang sama lulus, kecuali satu tes lama.
- Temuan terpisah: `kegiatan.spec.ts` "tanpa overflow horizontal 320–1440 px dan lolos axe di tema terang dan gelap" gagal di kode main (commit RED tidak mengubah kode): axe 4.14.1 melaporkan `label-content-name-mismatch` pada logo header (`.brand`: huruf "S" terlihat tapi tidak ada di nama aksesibel) dan kartu Kegiatan (tanggal dan "Buka di Drive" terlihat tapi tidak ada berurutan di nama aksesibel). Spec ini sebelumnya tidak dijalankan CI. Tidak diperbaiki di PR animasi ini karena mengubah nama yang dibaca pembaca layar di halaman publik; diusulkan sebagai PR sendiri.
- CI kode (run 49129759856, commit e38fca6): 2 tes gagal karena harapan tes salah: `transitionDuration` di Chrome bernilai `0.28s` untuk `transition-property: transform, width; transition-duration: 0.28s`, bukan `0.28s, 0.28s` (garis tab Monitoring yang tidak diubah PR ini pun bernilai `0.28s`). Tes diperbaiki untuk mengecek `0.28s` dan properti `transform, width`.
