# Animasi Dashboard dan Heatmap SIDAK

Lane C (perubahan perilaku tampilan). Fajar memilih "Dashboard dan Heatmap" sebagai motion berikutnya (13 Des 2026), melihat papan "Dashboard" dan "Heatmap" di mockup "Usulan animasi Beranda dan Ranking", lalu menjawab "Buat PR".

## Requirement

- Dashboard: empat angka KPI menghitung naik (`useCountUp`, 0.6s); saat rentang atau filter berganti, angka bergerak dari nilai lama ke nilai baru. Total di panel "Pola temuan mingguan" juga menghitung naik.
- Dashboard: batang per hari (Senin–Minggu) tumbuh dari bawah 0.5s, berurutan 40 ms per batang; tinggi batang berpindah pelan 0.4s saat data berganti. Angka di atas batang tidak ikut ditarik.
- Dashboard: batang "Parameter teratas" tumbuh dari kiri saat pertama terlihat (0.6s, berurutan 50 ms, maks. 8); lebarnya berpindah pelan 0.4s saat data berganti.
- Heatmap (halaman Heatmap dan tab heatmap detail agen): kotak kalender muncul bergelombang per kolom minggu (0.2s, 6 ms per kolom, total < 0.6s). Angka "Total temuan" menghitung naik. Tanggal yang dipilih diberi cincin yang muncul 0.15s, keterangan tanggal muncul pelan 0.18s. Batang "Per hari" tumbuh dari kiri saat pertama terlihat.
- `prefers-reduced-motion: reduce`: tanpa gerak, angka langsung di nilai akhir.
- Tanpa library baru; teks angka akhir tidak berubah.

## Design

- `hooks/useSeenOnce.ts`: hook `useSeenOnce` dipindah dari `routes/dashboard/home/ServiceBreakdown.tsx` supaya dipakai ulang.
- `components/sidak/KpiCard.tsx`: prop `value` angka + `format`; nilai dirender lewat `CountUp` dengan kelas `sidak-kpi-value`. `routes/sidak/dashboard.tsx` mengirim angka mentah dan format persen.
- `components/sidak/SidakWeekdayBars.tsx`: `SidakWeekdayBars` memisah batang (`.sidak-weekday-col`, tinggi) dan isinya (`.sidak-weekday-fill`, yang diskalakan); `SidakWeekdayPattern` memakai `ol/ul.sidak-bar-list` + `useSeenOnce` + `.sidak-bar-fill`.
- `components/sidak/SidakParameterRanking.tsx`: `ol.sidak-bar-list` + `useSeenOnce` + `.sidak-bar-fill`.
- `components/sidak/SidakDashboardHeatmap.tsx`, `SidakHeatmapStats.tsx`: total lewat `CountUp`.
- `components/sidak/SidakHeatmapCalendar.tsx`: `--col` di tiap kotak. `routes/sidak/heatmap.tsx`: keterangan tanggal diberi kelas `heatmap-selected-day` dan `key` tanggal.
- `index.css`: keyframes `sidak-grow-y`, `sidak-grow-x`, `sidak-cell-in`, `sidak-ring-in`, semua di dalam `@media (prefers-reduced-motion: no-preference)`.
- `docs/design.md` §6: catat aturannya.

## Tasklist

- [x] RED: `motion-dashboard-heatmap.spec.ts` (hermetic, harness `sidakDashboardInsightsHarness` dan mock heatmap): gerak normal dan reduced motion untuk Dashboard dan Heatmap.
- [x] CI: step baru di job `web-e2e-hermetic` menjalankan spec ini bersama `sidak-dashboard-insights-charts.spec.ts` dan `sidak-heatmap-time.spec.ts` (halaman yang sama).
- [x] GREEN: file di Design.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
- RED, CI run 49122995618 pada ef45a11 (job `web-e2e-hermetic`): step Dashboard dan Heatmap 4 gagal, 13 lulus. Keempat tes `motion-dashboard-heatmap.spec.ts` gagal karena kelas baru belum ada (`.sidak-kpi-value` 0 elemen, `.heatmap-stat-value` tidak ditemukan); `sidak-dashboard-insights-charts.spec.ts` dan `sidak-heatmap-time.spec.ts` lulus di kode main. Tiga step hermetic lain lulus (53, 8, 35).
- Lokal setelah GREEN: `pnpm typecheck` lulus, `pnpm lint` 0 error (77 peringatan lama), `pnpm build` lulus, `vitest run src/__tests__` 821 lulus dan 6 gagal (`layout-scroll-contract`, `sidak-filter-pairing`, sama dengan di main).
