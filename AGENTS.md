# AGENTS.md — Trainers SuperApp

Rules here are the ones no lint, type, hook, or CI job can check. Mechanical rules live in code and explain themselves when they fail: `eslint.config.mjs`, `scripts/check-agent-rules.mjs`, `scripts/check-changelog.mjs`, `scripts/check-migration-rollbacks.mjs`, `scripts/check-review-dates.mjs`, `.githooks/`, `.claude/hooks/`, `.github/workflows/ci.yml`, `.github/workflows/review-dates.yml`. Lanes, gates, and tool use: [`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md).

## Architecture

- Backend-first: validation, authorization, business logic, mutations, and AI orchestration live in `apps/api` / `apps/telefun`; shared contracts in `packages/types`. The web app calls the API through Hono RPC. <!-- added: 2026-10-01; why: a112fcd7, keep logic and auth out of the browser; review: 2027-04-01 -->
- Supabase: API routes authorize the caller themselves (`requireCapability` plus scope checks) before they touch data; after that, the backend service-role client is the normal path, and tables and RPCs used only by the backend stay service_role-only (`docs/architecture.md`). Use the caller's JWT client (`createUserClient`) where an RLS policy or an authenticated-only RPC is the intended guard. The service-role key never leaves the backend. <!-- added: 2026-12-14; why: 172fff6, describe the service-role pattern the API uses; review: 2027-06-14 -->
- Return human-friendly errors, never raw database or provider errors. <!-- added: 2026-08-02; why: 474dc836, users saw raw database errors; review: 2027-02-02 -->
- One primary path and at most one bounded fallback, only for a failure the user can recover from. Never turn a failure into a plausible success. <!-- added: 2026-09-17; why: 57df012f, fallbacks hid real failures; review: 2027-03-17 -->
- No new implicit state machines. New or changed lifecycle state (calls, sessions, jobs, reviews, multi-step async UI) is one explicit status union with its transitions in one place: `useReducer` on the client (when async callbacks must read the status between renders, the same pure reducer behind a ref, as in `apps/web/src/routes/telefun/components/phoneCallLifecycle.ts`); one transition function plus a `WHERE status = <expected>` guard on every status UPDATE on the server. Boolean-flag lifecycles are legacy: do not copy them; refactor only when the task touches that lifecycle, and report any you find. <!-- added: 2026-11-07; why: bcd1c4d4, boolean-flag lifecycles caused stuck calls; review: 2027-05-07 -->

## Domain

- QA and SIDAK business terms (periode QA, layanan "Email & MIX", rekomendasi as temuan, agents who resigned): [`docs/glossary-qa.md`](docs/glossary-qa.md). Read it before changing SIDAK, QA import, or report code. <!-- added: 2026-12-19; why: QA terms lived only in chat notes; review: 2027-06-19 -->
- Decisions that change how the app behaves for users, and rules removed from this file, get one dated line in `docs/decisions.md`; larger technical designs get their own file in `docs/adr/`. <!-- added: 2026-12-19; why: decisions were scattered across plans and chats; review: 2027-06-19 -->
- Every rule in this file ends with a hidden marker `<!-- added: YYYY-MM-DD; why: <reason or PR>; review: YYYY-MM-DD -->`, review about six months after added. CI warns once the review date has passed (`scripts/check-review-dates.mjs`); then extend the date if the rule still helps, or delete it and log that in `docs/decisions.md`. <!-- added: 2026-12-19; why: stale rules piled up unnoticed; review: 2027-06-19 -->
- When you fix a bug that a code review could have caught, update `REVIEW.md` in the same PR: add or sharpen one short rule that cites the PR or commit, and correct or delete any rule there that no longer holds. If `REVIEW.md` needs no change, say why in the PR. Each section heading in `REVIEW.md` carries a `tinjau ulang` date; once CI warns that it has passed, check that section against the code and set the date about six months ahead. <!-- added: 2027-01-02; why: Fajar, REVIEW.md should follow the bugs without a reminder; review: 2027-07-02 -->

- In a security check, two Supabase advisor warnings are accepted and are not findings: SECURITY DEFINER functions executable by `anon`/`authenticated` (61/65 on 2026-12-19) and leaked password protection off (paid plan only). Report them only when the counts change, `scripts/sql/check-exposed-security-definer.sql` marks a function `LAPORKAN`, or the Supabase plan changes. Details: `docs/architecture.md`, "Peringatan advisor keamanan yang sudah diterima". <!-- added: 2026-12-19; why: Fajar accepted both, they kept coming back in every security check; review: 2027-06-19 -->

## Sessions outside this machine

- A cloud session (Claude Duet, Codex cloud) that clones the repo does not load this file or `.claude/hooks/` by itself: read this file and `docs/AGENT_WORKFLOW.md` before the first edit, and run `pnpm install` so `.githooks/` apply to commits. <!-- added: 2026-12-19; why: cloud sessions do not load repo rules or hooks; review: 2027-06-19 -->
- When a browser spec cannot run in the session, say so, list the specs the change needs, and let the PR's CI run them; never call an unrun spec passed. <!-- added: 2026-12-19; why: cloud sessions cannot run browser E2E; review: 2027-06-19 -->

## Tests

- Changed runtime behaviour gets a focused Playwright E2E, RED first, against local or explicitly test-only disposable targets. A unit test is not a substitute. <!-- added: 2026-12-07; why: 6d35ad6, E2E-first instead of unit tests; review: 2027-06-07 -->
- A change to a screen also gets at least one hermetic test tagged `@hp`, which the `hp` Playwright project runs at phone size (`apps/web/playwright.config.ts`); check its screenshot. Pin the clock (`page.clock.setFixedTime`) in any test whose result depends on today's date, so it does not break when the month or year changes. <!-- added: 2026-12-19; why: screen changes reached prod unchecked on phones; review: 2027-06-19 -->
- Ask Fajar before adding any non-E2E test: name the contract E2E cannot prove and the smallest alternative. The existing unit suites run in CI on every PR (`unit-tests`): run the affected ones locally (`pnpm --filter @trainers/<api|telefun|web> test`), and update a test your intended change made stale in the same PR. <!-- added: 2026-12-26; why: unit tests went stale unnoticed because CI skipped them; review: 2027-06-26 -->
- Fix the root cause of a failing or flaky check. After three rounds (one change plus one rerun) with the same failure, stop and bring Fajar the command, the failing output, and the hypotheses tried. <!-- added: 2026-12-07; why: 6d35ad6, endless retry loops on one failure; review: 2027-06-07 -->
- Do not change the check that judges your change unless changing it is the task; then say so in the commit. <!-- added: 2026-12-07; why: 6d35ad6, checks were loosened to pass; review: 2027-06-07 -->

## Authority

- Pre-authorized (Fajar): local commands, commits, pushing a work branch (never `main`) to this repo's remote, and opening a pull request for it. One commit per unrelated change. <!-- added: 2026-12-19; why: work goes through PRs; review: 2027-06-19 -->
- Merging into `main` is Fajar's, through the PR. Every push to `main` builds the images and asks Coolify to redeploy production (`.github/workflows/coolify-images.yml`), so a push or merge to `main` is a production deploy. Never push to `main` yourself. <!-- added: 2026-12-19; why: a push to main deploys prod via Coolify; review: 2027-06-19 -->
- Everything else outward also needs Fajar's explicit OK: any remote Supabase change or migration, any other remote system. Never point E2E at production. <!-- added: 2026-10-01; why: a112fcd7, production stays Fajar's; review: 2027-04-01 -->
- Report only checks that actually ran, with their commands and results. <!-- added: 2026-12-07; why: 6d35ad6, unrun checks were reported; review: 2027-06-07 -->
