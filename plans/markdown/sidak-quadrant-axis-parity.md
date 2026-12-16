# Sidak Quadrant Slide Axis Parity

## Requirement

Scope (narrowed by Fajar 2026-12-16): change only the Y-axis "Jumlah temuan" text on the downloaded PPTX and PDF quadrant slides (`rankingSlides.ts` and `agentSlideQuadrant.ts`):

- Y-axis (left side, vertical bottom-to-top): `Jumlah temuan -> lebih banyak` (or `Temuan per sesi audit -> lebih banyak` when `mode === "per_session"`).
- X-axis text stays `Skor QA, makin ke kanan makin tinggi` (ranking slide keeps `· garis: median/target <score>`).
- Ranking slide line above the plot keeps only the Y split: `Garis jumlah temuan: rata-rata|median <n>`.

## Design

- **Data shape**: Add optional `vertical?: boolean` to `SlideTextStyle` in `apps/web/src/utils/agentSlideCanvas.ts` and a `verticalLabel` helper that centers a single-line label at `(cx, cy)` spanning `length`.
- **Renderers**:
  - `makePptxCanvas` (`apps/web/src/utils/agentSlidePptx.ts`): when `style.vertical` is true, place the text box centered at `(x + width / 2, y + h / 2)` with `rotate: 270` (bottom-to-top).
  - `makePdfCanvas` (`apps/web/src/utils/agentSlidePdf.ts`): when `style.vertical` is true, render at `(x + width / 2, y + h / 2)` with `angle: 90`, `align: "center"`, `baseline: "middle"`.
- **Arrow glyph**: Use ASCII `->` in slide labels so both PPTX (`Arial`) and PDF (`Helvetica` via `pdfSafeText`, which maps `→` to `"ke"`) preserve the visible arrow without altering `pdfSafeText` globally.
- **Slide builders**:
  - `apps/web/src/utils/rankingSlides.ts`: render Y-axis via `verticalLabel` at `x = 88`, `cy = plot.y + plot.h / 2`; keep the X-axis text; the line at `y = 252` shows only the Y split.
  - `apps/web/src/utils/agentSlideQuadrant.ts`: render Y-axis via `verticalLabel` at `x = 88`, `cy = plot.y + plot.h / 2`; keep the X-axis text (minus the old Y-axis phrase).

## Tasklist

- [ ] Extend `apps/web/e2e/sidak-ranking-matrix.spec.ts` and `apps/web/e2e/sidak-agent-slide-quadrant.spec.ts` (RED).
- [ ] Add `vertical` support to `agentSlideCanvas.ts`, `agentSlidePdf.ts`, and `agentSlidePptx.ts`.
- [ ] Update `rankingSlides.ts` and `agentSlideQuadrant.ts` (GREEN).
- [ ] Run focused Playwright E2E, `pnpm typecheck`, `pnpm lint`, `pnpm build`.
