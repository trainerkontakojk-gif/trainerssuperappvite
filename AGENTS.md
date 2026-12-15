# AGENTS.md — Trainers SuperApp

Rules here are the ones no lint, type, hook, or CI job can check. Mechanical rules live in code and explain themselves when they fail: `eslint.config.mjs`, `scripts/check-agent-rules.mjs`, `scripts/check-changelog.mjs`, `scripts/check-migration-rollbacks.mjs`, `.githooks/`, `.claude/hooks/`, `.github/workflows/ci.yml`. Lanes, gates, and tool use: [`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md).

## Architecture

- Backend-first: validation, authorization, business logic, mutations, and AI orchestration live in `apps/api` / `apps/telefun`; shared contracts in `packages/types`. The web app calls the API through Hono RPC.
- Supabase: API routes authorize the caller themselves (`requireCapability` plus scope checks) before they touch data; after that, the backend service-role client is the normal path, and tables and RPCs used only by the backend stay service_role-only (`docs/architecture.md`). Use the caller's JWT client (`createUserClient`) where an RLS policy or an authenticated-only RPC is the intended guard. The service-role key never leaves the backend.
- Return human-friendly errors, never raw database or provider errors.
- One primary path and at most one bounded fallback, only for a failure the user can recover from. Never turn a failure into a plausible success.
- No new implicit state machines. New or changed lifecycle state (calls, sessions, jobs, reviews, multi-step async UI) is one explicit status union with its transitions in one place: `useReducer` on the client (when async callbacks must read the status between renders, the same pure reducer behind a ref, as in `apps/web/src/routes/telefun/components/phoneCallLifecycle.ts`); one transition function plus a `WHERE status = <expected>` guard on every status UPDATE on the server. Boolean-flag lifecycles are legacy: do not copy them; refactor only when the task touches that lifecycle, and report any you find.

## Tests

- Changed runtime behaviour gets a focused Playwright E2E, RED first, against local or explicitly test-only disposable targets. A unit test is not a substitute.
- Ask Fajar before adding or running any non-E2E test: name the contract E2E cannot prove and the smallest alternative.
- Fix the root cause of a failing or flaky check. After three rounds (one change plus one rerun) with the same failure, stop and bring Fajar the command, the failing output, and the hypotheses tried.
- Do not change the check that judges your change unless changing it is the task; then say so in the commit.

## Authority

- Pre-authorized (Fajar): local commands, commits, and pushing to `main` of this repo's remote once the lane's checks pass, one commit per unrelated change. Use a branch or PR only when asked.
- Everything outward needs Fajar's explicit OK: production deploys, any remote Supabase change or migration, any other remote system. Never point E2E at production.
- Report only checks that actually ran, with their commands and results.
