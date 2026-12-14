# Plan: Enable Gemini 4 Neon for Penilaian Telefun (`telefun_assessment`)

- **Lane:** C (cross-package change in `packages/types` affecting `apps/api` and `apps/web`, plus E2E and canonical docs)

## Requirement

- Make `gemini-4-neon` (Gemini 4 Neon) eligible for the `telefun_assessment` ("Penilaian Telefun") system task policy and selectable in Monitoring → Model.
- Keep `gemini-4-neon` pricing, temperature (`supportsTemperature: false`), and thinking levels (`["LOW", "MEDIUM", "HIGH"]`) intact.
- Update canonical documentation (`docs/architecture.md`) to reflect audio input support for `gemini-4-neon`.

## Design

- In `packages/types/src/ai-models.ts`, add `supportsAudioInput: true` to `gemini-4-neon`'s `capabilities` object.
- Because `eligibleModelsForTask("telefun_assessment")` in `packages/types/src/ai-model-policy.ts` filters `SELECTABLE_MODELS` by `!model.realtime`, `provider === "gemini"`, `supportsText: true`, and `supportsAudioInput: true`, adding `supportsAudioInput: true` automatically makes `gemini-4-neon` eligible for `telefun_assessment` in both `apps/api` and `apps/web`.
- Update `apps/web/e2e/monitoring-models-api-provider-usage.spec.ts` ("Neon and Hydrogen are additive in model catalogs and system-task policy options") to assert `supportsAudioInput: true` on `gemini-4-neon` and that `gemini-4-neon` is eligible with `hasPricing: true` for all tasks including `telefun_assessment`.

## Tasklist

- [x] Update `apps/web/e2e/monitoring-models-api-provider-usage.spec.ts` and run it RED-first to confirm failure.
- [x] Add `supportsAudioInput: true` to `gemini-4-neon` in `packages/types/src/ai-models.ts`.
- [x] Re-run focused Playwright E2E test to confirm GREEN.
- [x] Update `docs/architecture.md` and `CHANGELOG.md`.
- [x] Run `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`.
- [x] Commit and push to `main` with `Verified:` trailer.
