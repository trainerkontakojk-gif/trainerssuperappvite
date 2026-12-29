# Perbaikan hasil audit Detail agen SIDAK

Lane C. Permintaan Fajar 2026-12-29: audit `/sidak/agents/:id` memakai aturan github.com/heydamir/unslop (acuan saja, tidak dipasang; `docs/design.md` menang). Tahap 1 lima bug (PR #289); tahap 2 bagian tampilan sesuai mockup yang disetujui.

## Requirement

1. Menghapus temuan di tab Temuan meminta konfirmasi, dan kegagalannya terlihat.
2. Periode QA berjalan ditandai dan tidak dinilai seperti bulan yang sudah selesai: tidak masuk "n dari m bulan di bawah target", tidak diberi status target, tidak dibandingkan dengan bulan sebelumnya, dan tidak menentukan kolom Arah di tab Tren.
3. Tiket di Akar masalah hanya dari rentang bulan yang tertulis di judulnya.
4. Filter modul di tab Simulasi tidak terpotong di laptop.
5. Di HP, rincian tanggal terlihat setelah tanggal di Heatmap diketuk.

API, rumus skor, hak akses, dan file unduhan tidak berubah (kecuali daftar tiket akar masalah yang ikut benar).

## Design

- Periode berjalan memakai `getSidakOpenPeriod` lewat satu helper `utils/sidakRunningPeriod.ts`.
- Konfirmasi memakai `useConfirmRequest` + `ConfirmDialog`, sama dengan Input temuan.
- `ParamTrendChart` sudah bisa menggambar periode berjalan sebagai titik terpisah lewat `forecastYear`; tab Tren memakainya.
- Heatmap: urutan CSS di layar sempit menaruh kartu tanggal tepat setelah kalender, lalu digulir ke layar bila masih di luar.

## Tasklist

- [x] RED lalu GREEN: `sidak-agent-detail-audit.spec.ts`, termasuk tes `@hp`.
- [x] `docs/design.md`, `docs/decisions.md`, `CHANGELOG.md`.
- [x] Mockup sebelum dan sesudah untuk bagian tampilan, disetujui Fajar 2026-12-29: https://claude.ai/artifact/4TpGJ3CUTT7XhzakTmZpLy
- [x] Terapkan tampilan di Temuan, Simulasi, Heatmap, Tren, dan Ringkasan, termasuk tes `@hp`.
