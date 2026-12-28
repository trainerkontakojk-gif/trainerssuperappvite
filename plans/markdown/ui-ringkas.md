# UI lebih ringkas: Dashboard, Forecast, Agen SIDAK, dan folder KTP

Lane C. Mockup sebelum/sesudah disetujui Fajar 2026-12-28 ("Terapkan semuanya"). Acuan aturan: `deslop-ui` dari github.com/gwevans/skills (tidak dipasang di repo); `docs/design.md` menang bila berbeda.

## Requirement

- Satu fakta tampil sekali per halaman. Penjelasan yang tidak perlu dibaca setiap kali pindah ke ⓘ (`InfoTip`).
- Data, rumus, API, dan hak akses tidak berubah.

## Design

- `PageHeader`: tanpa titik dan nama modul di atas judul.
- Dashboard: `SidakConditionSummary` dihapus; `SidakForecastLine` di kepala Tren temuan; jumlah kritikal di Parameter teratas; `KpiCard` memakai `info`. Tanda "Ada temuan kritikal" per agen dipertahankan karena tidak ada di tempat lain di halaman ini.
- Forecast: satu baris kepercayaan + ⓘ metode; bagian AI yang hanya mengulang "Parameter yang bergerak" tidak dirender, bagian AI lain tetap.
- Agen: `AgentCard` menjadi `AgentList` (baris).
- KTP: kepala folder dan kartu peserta tanpa tim, jumlah, dan nomor urut.

## Tasklist

- [x] RED lalu GREEN: `sidak-agents-list`, `sidak-dashboard-*`, `sidak-forecast`, `profiler-phase4`, termasuk tes `@hp`.
- [x] `docs/design.md`, `docs/decisions.md`, `CHANGELOG.md`.
- [x] Monitoring dan TNA/EFEK: lihat tahap 3.

## Tahap 2: Input temuan, Laporan data, Detail agen, Jadwal shifting

Mockup laptop dan HP disetujui Fajar 2026-12-28 ("Terapkan semuanya"). Requirement sama dengan tahap 1; tampilan "Hari ini" Jadwal shifting tidak diubah.

- `TemuanGroupCard`: `itemFacts` membuat satu baris tanggal dan waktu; ditulis di kepala tiket bila sama untuk semua temuan.
- `SidakInputSessionSummary`: cara hitung dan jumlah sesi di balik ⓘ.
- `reports-data.tsx`: preset periode memakai `FilterSelect`; aturan rentang tidak berubah.
- `AgentPositionSummary` / `AgentPerformanceQuickview`: tanpa skor; `compact` di HP hanya menampilkan peringkat tim leader.
- `AgentTemuanTab`: waktu yang kosong ditulis sekali per tiket.
- `jadwal-shifting.tsx`: keterangan kalender di balik ⓘ, pencarian dan bagian layanan sebaris di HP.

- [x] RED lalu GREEN: `sidak-input-layout`, `sidak-reports-data-table-export`, `sidak-agent-detail-layout`, `sidak-jadwal-shifting-calendar`, termasuk tes `@hp`; tes lama yang terkait disesuaikan.
- [x] `docs/design.md`, `docs/decisions.md`, `CHANGELOG.md`.

## Tahap 3: Monitoring tab Model, EFEK, TNA, Ranking

Mockup laptop dan HP disetujui Fajar 2026-12-28 ("Terapkan semuanya"). Requirement sama dengan tahap 1.

- `ModelTab` / `ThinkingPolicySection`: kolom Sumber menjadi baris di bawah nilai; baris bertumpuk di HP; bagian yang jarang dibaca dilipat.
- `Surface` (`tna/shared.tsx`): `location` diganti `back`, satu tautan ke halaman induk beserta filternya.
- `agentReasons(a, { withMean: false })` di layar; lembar coaching yang diunduh tetap lengkap.
- EFEK: `touchTipClass` dan `rowTargetClass` menjaga target sentuh 44px di HP. Ini membuat EFEK di HP sedikit lebih panjang daripada mockup.
- `ranking.tsx`: tanpa `SidakScopeLine` (dihapus) dan tanpa kalimat urutan.

- [x] RED lalu GREEN: `monitoring-models`, `tna-efek-summary`, `tna-efek-exclusions-export`, `tna-agent-priority`, `sidak-ranking`, termasuk tes `@hp`.
- [x] `docs/design.md`, `docs/decisions.md`, `CHANGELOG.md`.
