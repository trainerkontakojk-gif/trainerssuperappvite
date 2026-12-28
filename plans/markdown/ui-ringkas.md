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
- [ ] Tahap berikutnya (belum disetujui): Monitoring, TNA/EFEK, Laporan data, Input temuan.
