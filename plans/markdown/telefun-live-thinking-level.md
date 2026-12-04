# Telefun Live Thinking Level

## Requirement

Expose a Telefun voice simulation policy in Monitoring → Model alongside KETIK.
A saved level applies to newly configured Gemini 4 Live calls. Existing sessions
and older Live models retain their current behavior.

## Design

Lane D covers the policy scope migration, realtime lifecycle, and usage costs.
Reuse the existing policy RPC, capability checks, audit, and Monitoring editor.
Extend the policy and audit scope checks with `telefun_live`. The Telefun server
reads the policy only for Gemini 4 Live at call setup and keeps that choice
through reconnection. Model default and MINIMAL use the fast protocol. In
background reasoning, only the transition to IDLE completes the interaction.
Forward that boundary through the existing browser completion signal. Price
reported reasoning tokens as text output.

## Tasklist

- [x] Run RED for policy resolution, canonical setup, turn boundaries and usage.
- [x] Extend policy, migration, Monitoring model support, and Gemini Live adapter.
- [x] Run GREEN, migration replay, review, and root verification.

## Verification

- RED on the local Telefun WebSocket spec showed missing
  `generationConfig.thinkingConfig` for a stored `HIGH` policy.
- A Playwright browser case checks the Monitoring editor and save request. A
  Playwright service case drives the real Monitoring API and Telefun server
  against loopback Supabase and Gemini stubs, including completion boundaries
  and usage payloads.
- A disposable PostgreSQL 17 replay verified the original thinking migration,
  this migration, service-role set/reset RPCs, the scope audit, existing KETIK
  settings, and preservation of the access grants.

```sh
E2E_APP_ORIGIN=http://localhost:3005 pnpm --dir apps/web exec playwright test monitoring-models.spec.ts -g 'Monitoring sets thinking level' --reporter=line --workers=1
pnpm --dir apps/web exec playwright test telefun-live-transcript-fidelity-api.spec.ts --config=playwright.api.config.ts --project telefun-live-transcript-fidelity-stub --reporter=line --workers=1
pnpm typecheck
pnpm lint
pnpm build
git diff --check
```

The production rollout is schema-first because the existing CHECK constraints
would reject a save for the new scope. Actual Gemini calls require a separate
provider verification.
