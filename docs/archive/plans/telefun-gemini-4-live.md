# Gemini 4 Live for Telefun

## Requirement

Trainers can select and save Gemini 4 Live in Telefun and use it for live
simulation. Gemini 3.8 Live remains the default. Existing selections continue
to resolve through the shared registry.

## Design

Lane D because the feature seeds billing data. Register `gemini-4-live` in the
Telefun Live catalog. Use the existing Gemini Live v1beta WebSocket and default
thinking mode. Google publishes the same text and audio rates as the existing
Telefun rate card. Seed the model in `ai_pricing_settings` without overwriting
operator settings. Monitoring shows the configured rates once the migration
is applied. Telefun usage uses the shared Gemini Live fallback when the
database has no price for the model.

## Tasklist

- [x] Run RED for browser settings persistence and for the local WebSocket and usage path.
- [x] Register the model, seed pricing, and update the Telefun documentation.
- [x] Run GREEN, review the diff, and verify migration replay and root checks.

## Verification

```sh
E2E_APP_ORIGIN=http://localhost:3005 pnpm --dir apps/web exec playwright test telefun-flow-landing.spec.ts -g 'Gemini 4 Live' --reporter=line --workers=1
pnpm --dir apps/web exec playwright test telefun-live-transcript-fidelity-api.spec.ts --config=playwright.api.config.ts --project telefun-live-transcript-fidelity-stub --reporter=line --workers=1
```

Before the registry change, the browser could not find the Gemini 4 Live
option and the Telefun server closed configuration with `4002 unknown_model`.
After the change, the browser case and both WebSocket cases passed. Settings
persistence uses a mocked API. The Telefun server runs locally against Gemini
and Supabase stubs.

A disposable PostgreSQL 17 instance replayed the pricing table definition,
modality columns, previous Gemini 3.8 seed, and Gemini 4 Live seed. Read-back
matched all six rates. Applying the seed again preserved an edited rate
and the Gemini 3.8 row.

`pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` all
exited 0. The Monitoring spec for a real Supabase backend was updated for the
new catalog entry and was not run because the local stack was stopped.
