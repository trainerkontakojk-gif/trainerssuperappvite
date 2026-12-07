# KETIK landing redesign

Lane D (significant UI redesign + additive API contract field). Approved direction: Gemini mockup polished with `impeccable` + `emil-design-eng` (2026-12-07, Fajar).

## Requirement

- Replace the split hero + `KetikStageDemo` animation with:
  1. a quiet module bar (`KETIK` + expanded title, `Menu KETIK` nav: Riwayat, Penugasan when allowed, Pemakaian AI, Pengaturan);
  2. a centred hero: H1 "Simulasi chat konsumen, ditelaah per pesan", one lead sentence, primary "Mulai simulasi" + secondary "Lihat riwayat", the existing quota/settings/assignment status lines;
  3. a static, keyboard-operable "Contoh telaah" preview (sample data only, labelled as example) that shows a numbered transcript, a typo mark, five aspect bars, and a note; three sample cases switch via a vertical tablist.
- Below the hero (history present): one dark "Progres latihan" band holding the progress sentence, the five-aspect average profile, and "Perlu tindak lanjut"; then "Hasil telaah terbaru" as an open table with a "Semua / Perbaiki dulu" filter (threshold `KETIK_FIX_THRESHOLD` = 75) and a verdict next to each score.
- New user: one "Belum ada latihan" panel (unchanged copy).
- Every number shown comes from the backend summary. The five-aspect profile needs a new additive field `aspects` on `KetikLandingSummary` (average per aspect over the same five-reviewed window the backend already uses for `focus`).
- Loading / error + "Coba lagi" stay per section.

### Constraint record (ui-ux-pro-max)

- Surface: `/ketik` home view only. Chat, Telaah, Riwayat, settings untouched.
- Hierarchy: H1 → primary action → example preview → progress band → recent results.
- Narrow (≤640px): nav scrolls horizontally on one line; hero left-aligned; preview hides the case list (panel only); band stacks; table hides Peserta/Tanggal columns and moves them under the scenario.
- States: settings loading/error, assignment loading/error/none, quota blocked, history loading/error/new user, follow-ups empty, filter with no rows.
- Tokens: existing only (`--fg*`, `--warning`, `surface-*`, `module-ketik`); the band is a `.dark` token island on `bg-surface-elevated`, so it is dark in both themes without new hex values.
- Motion: preview content crossfade + blur (≤200ms), bars via `transform: scaleX`, button press `scale(0.97)`; all disabled under reduced motion. Hover styles gated to fine pointers.
- Non-goals: Telefun/PDKT landings (they keep their own demo components), backend scoring rules, history page.

## Design

- `packages/types/src/ketik-history.ts`: `aspects: Array<{ label: string; score: number }>` on `KetikLandingSummary` (display order, only aspects with data).
- `apps/api/src/services/ketik/history-read.ts`: compute per-aspect averages once (`aspectAverages`), derive `focus` from it.
- `apps/web/src/routes/ketik/utils/landingSummary.ts` (E2E mock reference) mirrors the field.
- `apps/web/src/routes/ketik/index.tsx`: new module bar + hero; renders `KetikStagePreview`.
- New `components/KetikStagePreview.tsx` (sample data, tablist), delete `KetikStageDemo.tsx/.css`.
- `components/KetikLandingOverview.tsx`: band + table rebuild.
- Docs: `docs/design.md` (KETIK landing, Telefun line that referenced KETIK pattern), `docs/modules.md`/`docs/architecture.md` if they describe the landing summary.

## Tasklist

1. RED: update `ketik-flow-landing.spec.ts` (hero, preview, band aspects, filter, contrast, text floor) and `ketik-history-api.spec.ts` (`aspects`).
2. Contract + backend + mock reference.
3. UI components.
4. GREEN focused E2E (browser + API).
5. `thermo-nuclear`, `impeccable` detect/polish.
6. Docs + CHANGELOG, root typecheck/lint/build, `git diff --check`, commit.
