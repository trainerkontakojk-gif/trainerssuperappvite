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
- [ ] Belum disetujui: Monitoring, TNA/EFEK.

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
