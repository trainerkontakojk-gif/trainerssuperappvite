# Telefun landing redesign

Lane D (significant UI redesign; no API, schema, or auth change). Approved direction: Design canvas "Redesign Telefun" (https://claude.ai/code/artifact/86f4a43b-e768-4473-bf2b-c416989a634e), modelled on the shipped KETIK landing (`plans/markdown/ketik-landing-redesign.md`, commits 6a042e67, d8ed0301, 2ef007c9). Verdict: reuse the existing `telefunScoreVerdict` from the Telaah screen (≥9 Sangat baik, ≥7,5 Baik, ≥6 Cukup, else Perlu latihan) so both screens agree; decided by Fajar 2026-12-07 after the conflict with the first proposal (≥7 Baik) surfaced.

## Requirement

- Replace the split hero + `TelefunStageDemo` animation with the KETIK structure:
  1. module menu (`Menu Telefun`: Riwayat, Pemakaian AI, Pengaturan) in the app header slot via `HeaderActions`, icon-only (sr-only label) on phones;
  2. centred hero (left-aligned on phones): unchanged H1 "Dengarkan konsumennya. Jawab dengan suara yang tenang.", one lead paragraph, primary "Mulai simulasi" + secondary "Lihat riwayat", the existing quota line;
  3. a static, keyboard-operable "Contoh telaah" preview (sample data, labelled as example): three sample calls in a vertical tablist; panel shows score + verdict, a decorative recording strip (agent / consumer / filler / hold, with a text legend), a timestamped transcript with fillers marked, six voice aspects (0–10) with raw numbers, and one note. No play button: there is no sample audio.
- Below the hero (history present): one "Progres latihan" card that follows the theme (`bg-surface-elevated` + `border-border`), holding the progress sentence, the six-aspect average profile with "terendah", and "Perlu tindak lanjut"; then "Hasil telaah terbaru" as an open table with "Semua / Perbaiki dulu" (`TELEFUN_FIX_THRESHOLD` = 7) and a verdict beside each score. "Fokus berikutnya" is removed (its content lives in the sentence and the profile).
- New user: unchanged "Belum ada latihan" panel.
- Every number comes from the loaded history / server month count (`summarizeTelefunLanding`); the profile needs an additive client-side field `aspects: Array<{ label; score }>` (average per aspect over the same five-reviewed window; `focus` derived from it).
- Loading / error + "Coba lagi" stay per section.

### Constraint record (ui-ux-pro-max)

- Surface: `/telefun` home view only. Call screen, Telaah, Riwayat, settings untouched.
- Hierarchy: H1 → primary action → example preview → progress card → recent results.
- Narrow (≤640px): menu icon-only on one header line; hero left-aligned; preview hides the case list (panel only), aspects 2 columns; card stacks; table hides Peserta/Tanggal/Durasi/Aspek terendah columns and moves them under the scenario.
- States: settings loading, quota blocked, history loading/error/new user, follow-ups empty, filter with no rows ("Tidak ada panggilan dengan skor di bawah 7,0."), month count unavailable ("–").
- Tokens: existing only (`--fg*`, `--warning`, `surface-*`, `module-telefun`, `border`). No new hex values.
- Motion: preview crossfade + blur (≤140ms), bars via `transform: scaleX`, button press `scale(0.97)`; all off under reduced motion; hover gated to fine pointers.
- Non-goals: PDKT landing, history page, scoring rules, backend.

## Design

- Verdict: existing `telefunScoreVerdict` in `utils/reviewDisplay.ts` (no change).
- `apps/web/src/routes/telefun/utils/landingSummary.ts`: `aspects` on `TelefunLandingSummary` (display order of `readTelefunAspects`, only aspects with data); `focus` = lowest of `aspects`.
- New `components/TelefunStagePreview.tsx` (sample data, tablist); delete `TelefunStageDemo.tsx/.css`.
- `components/TelefunLandingOverview.tsx`: card + table rebuild after `KetikLandingOverview`.
- `index.tsx`: `HeaderActions` menu + centred hero; renders `TelefunStagePreview`.
- Docs: `docs/design.md` Telefun landing line, `docs/modules.md` Telefun landing line.

## Tasklist

1. RED: update `apps/web/e2e/telefun-flow-landing.spec.ts` (header menu alignment, preview tablist + keyboard, profile list, sentence copy, filter + verdict, contrast incl. card/preview, text floor without demo exclusion). Run and confirm the expected failures.
2. Summary field + verdict helper.
3. UI components and hero.
4. GREEN focused E2E (`telefun-flow-landing.spec.ts`, plus `usage.spec.ts` and `lifecycle-ui-recovery.spec.ts` Telefun menu cases).
5. `thermo-nuclear`, `impeccable` audit.
6. Docs + CHANGELOG, root typecheck/lint/build, `git diff --check`, commit.

## Follow-ups

- Done in `plans/markdown/simulation-landing-a11y.md`: KETIK and Telefun landings now carry the same nav/press classes, `LoadProblem`/`Muted`, result filter, and vertical-tab logic (thermo-nuclear P2, 2026-12-07). Extract them into `apps/web/src/components/simulation/landing/` before PDKT adopts the pattern, so it does not become a third copy.
- Done in `plans/markdown/simulation-landing-a11y.md`: phones get a scrollable tab row; Home/End handled.
- Telefun landing numbers are computed on the client (`utils/landingSummary.ts`), unlike KETIK's backend summary.
