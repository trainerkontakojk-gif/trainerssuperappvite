# PDKT landing redesign

Lane D (significant UI redesign and additive history response field). Approved direction: Design canvas "Redesign PDKT — Laman Awal" (https://claude.ai/code/artifact/cb025547-dc8e-4666-bc62-eca1010d15b2), approved by Fajar on 2026-12-07, modelled on the shipped KETIK and Telefun landings (`plans/markdown/ketik-landing-redesign.md`, `plans/markdown/telefun-landing-redesign.md`, `plans/markdown/simulation-landing-a11y.md`).

## Requirement

- Replace the split hero + `PdktStageDemo` animation with the KETIK/Telefun structure:
  1. module menu (`Menu PDKT`: Riwayat, Pemakaian AI, Pengaturan) in the app header slot via `HeaderActions`, icon-only (sr-only label) on phones;
  2. centred hero (left-aligned on phones): unchanged H1 "Pahami keluhannya. Balas dengan tepat.", the expanded-title lead paragraph, primary "Mulai simulasi" + secondary "Lihat riwayat", and one mailbox line when emails are waiting ("Kotak masuk: N email belum dibalas · yang tertua masuk …");
  3. a static, keyboard-operable "Contoh telaah" preview (sample data only): three sample emails in the shared `SampleCaseTabs` tablist; the panel shows score + `pdktScoreGrade` verdict, the consumer email beside the agent reply with spelling marks and numbered notes, the three OJK answer parts (Kronologi, Solusi, Batas waktu: ada / belum ada), the five PDKT aspects (0–100), and the notes.
- Below the hero (history present): one theme-following "Progres latihan" card holding the progress sentence (average of the last five reviewed, lowest aspect, emails waiting, replies being reviewed), the five-aspect average profile with "terendah", and "Perlu tindak lanjut" (unreplied emails from the mailbox, then failed reviews from history). "Belum dibalas" and "Fokus berikutnya" are removed as separate sections; their content lives in the card.
- "Hasil telaah terbaru": open table of the five newest reviewed sessions with "Semua / Perbaiki dulu" (`PDKT_LOW_DIMENSION_SCORE` = 75), the lowest aspect per row, and a `pdktScoreGrade` verdict beside each score.
- New user: unchanged "Belum ada latihan" panel with "Buka kotak masuk".
- Every number comes from the loaded history and mailbox (`summarizePdktLanding`). New additive client fields: `aspects` (average per aspect over the same five-reviewed window, display order), `aspectSessions`, `failed`, and `lowestAspect` per recent row; `focus` is derived from `aspects`.
- Loading / error + "Coba lagi" stay per source (history, mailbox).

### Constraint record (ui-ux-pro-max)

- Surface: `/pdkt` home view only. Workspace (Pahami/Tanggapi/Telaah), Riwayat page, settings untouched.
- Hierarchy: H1 → primary action → example preview → progress card → recent results.
- Narrow screens: menu icon-only on one header line; hero left-aligned; preview tab row scrolls horizontally, email and reply stack, aspects two columns; card stacks. The table responds to its own width, moves Peserta/Tanggal/Aspek terendah under the subject where necessary, and keeps the score verdict visible.
- States: settings loading/error (`PdktSettingsNotice`), history loading/error/new user, mailbox loading/error, follow-ups empty, filter with no rows ("Tidak ada balasan dengan skor di bawah 75.").
- Tokens: existing only (`--fg*`, `--warning`, `surface-*`, `module-pdkt`, `border`). `module-pdkt` is 3.8:1 in light, so it is used for the H1 line (large text), bars, and icons only, never small text.
- Motion: opacity-only preview transition (140ms per phase), bars via `transform: scaleX`, press `scale(0.97)`. Motion follows the reduced-motion preference. Keyboard selection scrolls only the horizontal tab list, which retains its thin scrollbar. Hover treatments use fine pointers in the sample tab list.
- Non-goals: backend summary endpoint, scoring rules, history page, workspace.

## Design

- `utils/landingSummary.ts`: `aspects`, `aspectSessions`, `failed`, `recent[].lowestAspect`, recent limit 5; `focus` = lowest of `aspects`.
- `apps/api/src/services/pdkt/history-service.ts`: project the optional `evaluation.scoreBreakdown` into `GET /pdkt/history?view=list` so the landing can compute aspects. Older evaluations may omit it.
- New `components/PdktStagePreview.tsx` (sample data, shared `SampleCaseTabs` / `useSampleCaseTabs`); delete `PdktStageDemo.tsx/.css`.
- `components/PdktLandingOverview.tsx`: card + table rebuilt on `LandingParts`, after `TelefunLandingOverview`.
- `index.tsx`: `HeaderActions` menu + centred hero; renders `PdktStagePreview`.
- Docs: `docs/design.md` (PDKT landing line, shared-parts line, the looping-illustration rule that cited the PDKT stage demo), `docs/modules.md` if it describes the landing.

## Tasklist

1. RED: rewrite the landing tests in `apps/web/e2e/pdkt-flow-landing.spec.ts` (header menu alignment, preview tablist + keyboard via `expectAccessibleSampleTabs`, progress sentence, aspect profile, follow-ups, filter + verdict, table scroller, contrast, screenshots) and drop the stage-demo exclusion in `pdkt-flow-a11y.spec.ts`. Run and confirm the expected failures.
2. Summary fields.
3. UI components and hero.
4. GREEN focused E2E for PDKT landing, accessibility, navigation, and history, plus KETIK/Telefun landing regression coverage and a loopback API check for the compact history projection.
5. `thermo-nuclear`, `impeccable` audit.
6. Docs + CHANGELOG, root typecheck/lint/build, `git diff --check`, commit.
