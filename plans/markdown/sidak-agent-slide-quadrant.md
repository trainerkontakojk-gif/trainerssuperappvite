# Kuadran di unduhan slide detail agen SIDAK

Lane C (perilaku baru lintas API + web, tanpa skema/izin baru).
Mockup disetujui Fajar 2026-12-14: https://claude.ai/artifact/18rbg9JJu4zN8bWjFxnKwj

## Requirement

- Slide (PPTX) dan Slide (PDF 16:9) dari detail agen mendapat satu slide
  "Posisi di matriks kuadran", tepat setelah slide perbandingan tim.
- Isinya sama dengan tab Matriks: skor QA × jumlah temuan, semua parameter,
  garis target 95 dan rata-rata tim, kuadran sama besar, dibanding tim agen
  sekarang (`quickview.combinedTeam`), periode = jendela laporan slide.
- Titik agen besar dan bernama; agen lain titik kecil tanpa nama.
- Panel kanan: kuadran, skor vs target, temuan vs rata-rata tim, jumlah agen
  per kuadran.
- Hanya untuk staf (trainer/admin/leader), seperti tab Matriks. Agen yang
  mengunduh laporannya sendiri tidak mendapat slide ini.
- Agen tanpa titik di matriks (tidak ada audit di tim itu): slide dilewati.
- Ranking gagal dimuat: unduhan gagal dengan pesan, bukan file tanpa slide.

## Design

- API: `SidakAgentSlideReport.period` = jendela audit yang dipakai
  (`year`, `startMonth`, `endMonth`), supaya browser meminta Ranking dengan
  periode yang sama.
- Web `agentSlideDownload.ts`: bila diberi tim (staf), ambil
  `/sidak/ranking` (endpoint yang sama dengan tab Matriks, izin dijaga di
  sana), sisipkan slide `kind: "quadrant"` setelah `comparison`.
- `kind: "quadrant"` masuk union `AgentReportSlide` (dibuat di browser).
  Data per agen hanya `agentId`, `score`, `defects` (tanpa nama).
- Gambar: `agentSlideQuadrant.ts` memakai `buildMatrix`, `makeScale`,
  `axisTicks`, `QUADRANT_TITLES` dari `agent-quadrant.ts` dan warna yang sama
  dengan unduhan Ranking.

## Tasklist

1. RED: `sidak-agent-slide-download.spec.ts` — slide kuadran ada di PPTX/PDF
   staf dengan query Ranking yang benar; dilewati untuk agen.
   `access-matrix-api.spec.ts` — `period` ada di respons.
2. API `period`; types; web download + layout.
3. Gates: web/api typecheck + lint, root typecheck/lint/build, E2E fokus.
