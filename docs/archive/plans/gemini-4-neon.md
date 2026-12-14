# Gemini 4 Neon for KETIK and PDKT

## Requirement

Offer Gemini 4 Neon alongside Hydrogen for KETIK and PDKT simulations and their Telaah flows. Keep the existing defaults and saved policies. This is Lane D because it seeds AI pricing.

## Design

- Reuse the shared text model catalog, GenerateContent adapter, KETIK review policy, and PDKT session model snapshot. Support text and images with the existing LOW, MEDIUM, and HIGH settings. Telefun audio assessment eligibility requires its own verification.
- Seed the [Standard Gemini API rates](https://aistudio.google.com/docs/pricing#gemini-4-neon), USD 3 input, 15 output, and 0.15 implicit cached input per million tokens. Preserve any pre-existing Neon price. With missing prices, retain token counts with zero estimated cost and use the existing policy price requirement.
- Use the real local Hono API and a disposable Supabase stack with Gemini responses stubbed. A live provider call and a hosted database change require separate authorization.

## Tasklist

- [x] Run RED coverage for KETIK catalog, selection, Telaah, pricing, and PDKT generation and Telaah.
- [x] Register the model and add the price migration and rollback.
- [x] Run GREEN and verify migration replay.
- [x] Complete review and local release checks.

## Verification

- `E2E_SUPABASE_WORKDIR=<disposable-workdir> pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project monitoring-models-real-backend --project pdkt-resilience-real-backend -g 'Neon|gemini-4-neon' --reporter=line --workers=1`. RED exited 1 with five expected failures. After implementation, GREEN exited 0 with five passes.
- `E2E_SUPABASE_WORKDIR=<disposable-workdir> pnpm --dir apps/web exec playwright test monitoring-models-api-provider-usage.spec.ts --config=playwright.api.config.ts --project=monitoring-models-real-backend --reporter=line --workers=1` exited 0 with nine passes, including Hydrogen and Flash Lite. The initial invocation placed the file argument after the variadic project flag, so Playwright reported an unknown project before running tests.
- `supabase migration up --local --workdir <disposable-workdir>` exited 0. The target identified itself as `trainers-neon-e2e` with API `127.0.0.1:56421` and Postgres `127.0.0.1:56422`. A local `psql` rollback and forward replay preserved a custom rate, removed the unchanged seed, and restored USD 3.00, 15.00, and 0.15.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check` each exited 0. Lint reported no warnings on the edited files. Review confirmed the production change reuses the model registry, provider adapter, and pricing lookup.
- E2E exercised the real API and local database with synthetic Gemini responses. It establishes application routing, policy eligibility, and usage accounting. Provider access and response quality require separate live verification.
