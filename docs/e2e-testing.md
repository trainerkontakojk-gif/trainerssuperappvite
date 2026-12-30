# E2E testing — `apps/web`

Policy (target safety, lanes, gates, when a non-E2E test needs approval) lives in
[`AGENT_WORKFLOW.md`](AGENT_WORKFLOW.md) §4. This document is only the practical map of the
harnesses in `apps/web/e2e/` and the traps already paid for.

## Two sanctioned patterns

| Pattern                                        | Helper                                                                                                                               | Requires                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| **Hermetic** — mock every `/api` the page uses | `helpers/hermeticShell.ts`, or a feature harness such as `helpers/sidakTemuanDatesHarness.ts` / `helpers/sidakAgentReportFixture.ts` | nothing                                                                           |
| **Real backend** — real JWT, real Hono routers | `helpers/sidakRealBackend.ts`                                                                                                        | `E2E_SUPABASE_WORKDIR` disposable atau `apps/api/.env.integration`, loopback only |

## Dev server and service targets

`playwright.config.ts` and `playwright.access-web.config.ts` start **only** the web Vite dev
server (`pnpm --filter @trainers/web dev`), never the root `pnpm dev`: that one also boots the API
and Telefun with the root `.env`, which points at production, and the API's startup schedulers then
write to production. No browser spec needs those processes. Hermetic specs mock `/api`, and
real-backend specs forward `/api` to the in-process Hono app.

- The server gets `E2E_WEB_SERVER_ENV` from `helpers/e2eTargets.ts`. It points Supabase and Telefun
  at `127.0.0.1:9`, where nothing listens, so a request a spec forgot to mock fails on this machine.
  Mock Supabase paths against `E2E_SUPABASE_URL` / `E2E_SUPABASE_STORAGE_KEY`, never a project URL.
- The `/api` proxy target is `API_PROXY_TARGET` (default `http://localhost:3001`, no `VITE_` prefix,
  so it stays out of the bundle). The E2E env sets it to `127.0.0.1:9`, so an `/api` request a spec
  does not route never reaches a developer API on `:3001`, which runs with the production env.
- `reuseExistingServer` is `false`. If `:3005` is busy (for example your own `pnpm dev`), the run
  fails instead of testing against a server whose env cannot be verified. Stop that server first.
- `e2e-target-isolation.spec.ts` guards these properties: every URL in the served env is loopback,
  the boot refresh stays on-machine, and a sentinel on `:3001` receives nothing through the proxy
  (the test fails if `:3001` is busy).
- `auth-magic-link.spec.ts` (skipped unless `E2E_TEST_EMAIL` is set) throws on a non-loopback
  `SUPABASE_URL` before calling `generate_link`.
- The browser configs ignore `*-api.spec.ts`. API specs run under `playwright.api.config.ts` or
  `playwright.access-api.config.ts`, one project per env, because a shared worker leaks one spec's
  API env stubs into the next. A new API spec needs a project in one of those configs, or it never runs.

Untuk target disposable milik tugas, set `E2E_SUPABASE_WORKDIR` ke workdir CLI yang
identitas/label, port dan migration-nya sudah diperiksa. `readLoopbackEnv()` membaca
`supabase status -o json` di memori dan memvalidasi URL API serta DB tetap loopback;
flag ini mendahului `.env.integration` tanpa menimpa file itu. Jangan mencetak
credential hasil status. Tanpa flag, helper tetap memakai `.env.integration`.
Fixture TNA memilih tahun kalender yang sudah selesai dan mendahului audit chat
existing, agar bulan audit dan tanggal jatuh tempo tetap konsisten pada DB kosong.

## Real-backend specs: never import `apps/api` statically

`apps/api/src/lib/env.ts` loads the root `.env.local` (production) and parses env once, at first
import; `lib/supabase.ts` builds `supabaseAdmin` from it. A spec that imports in-process API modules
must pin the loopback env first and load **every** `apps/api` module with a dynamic `import()` inside
that pin, then assert `lib/env` is loopback (`loadApiModules()` in `helpers/sidakTemuanDatesApiHarness.ts`).
A static `import … from "../../api/src/…"` is hoisted above the pin and binds the whole worker to
production. The fetch guard blocks the traffic, so the symptom is unexplained 400/500 responses,
not egress. The `[API] Supabase client initialized for project …` log line shows which project won.

## `mockSupabaseAuth` is UI-only

`helpers/mockAuth.ts` makes the app _believe_ it is logged in; its `access_token` is not a
JWT, and `apps/api` rejects it with `401 INVALID_TOKEN` (proven with a direct probe). A spec
that mocks auth and then calls the real `/api` can never pass. Use the hermetic pattern, or
`sidakRealBackend` for real data. Full rationale: [`docs/archive/plans/e2e-mocked-auth-contract.md`](archive/plans/e2e-mocked-auth-contract.md).

## Hermetic harness rules

- One fail-closed route handler owns every request: the local dev origin, the mocked Supabase
  auth paths, and the `/api` paths on the caller’s allowlist. Anything else is aborted.
- `expectHermetic(audit)` asserts no unmocked `/api`, no unmocked auth path, and no external egress.
- Call `waitForMockedApi(audit, [...])` **before** `expectHermetic`. Without it the check can pass
  vacuously: the initial fetches are still in flight, so `blockedApi` is empty because nothing has
  been requested yet.
- `expectedThirdPartyHosts` declares known decorative assets (for example the OJK logo on the KETIK
  and PDKT landings). They are still aborted — no egress — but not counted as unexpected traffic.
- **Mock resolution is first-match-wins.** The harness resolves `/api` mocks with `.find()`, so an
  override list must be spread **before** the defaults. An override appended last is silently
  ignored, and the resulting failure looks like a product bug rather than a fixture mistake.
- Run `assertLocalDevOnlyTarget()` in `beforeAll`; it proves the target is this repo’s Vite dev
  server and that the `/api` proxy points at loopback.

## Fixture shapes

- **API rows are not client types.** `/api/v1/telefun/sessions` returns DB rows (`scenario_title`,
  `scoring_status`, …) which `mapTelefunSessionRow` maps to `CallRecord`. A camelCase fixture
  renders **empty rows with no error**, and the network guard stays silent because nothing leaked.
  Assert mapped fields explicitly so this fails loudly.
- Prefer shared constants and builders over hand-written copies: `DEFAULT_KETIK_SETTINGS` and
  `TEXT_SIMULATION_MODELS` from `@trainers/types`, `emptyUsageBreakdown()` from `src/lib/usage-snapshot.ts`.
  Then the spec fails when the UI drifts from the shared contract instead of going stale.

## Measurement and timing traps

- **Touch-target size:** measure `offsetHeight`, not `getBoundingClientRect()`. A dialog enter
  animation scales the box (44px renders as 41.8px = 44 × 0.95) and the rect-based assertion fails
  falsely.
- **Cold Vite module graph:** the first assertion of a heavy page can exceed the 5s `expect` budget
  right after a file change. `openAgentDetail()` therefore sets an explicit 20s budget. Note that
  `test.slow()` protects the test timeout, not `expect.timeout`.
- **Text matching is substring-based:** `getByText(string)` and `getByRole(name)` both match
  substrings, so `"Gemini 3.5 Flash"` also matches `"Gemini 3.5 Flash Lite"` and `"Lainnya"` also
  matches `"+ Tambah Kategori Lainnya"`. Scope the locator to a dialog and use `exact: true`.
- **Number formatting follows the browser locale.** `toLocaleString()` renders `15000` as `15,000`
  under en-US, so a text assertion such as `/15\.000/` fails for a reason unrelated to the app.
  Assert the input value or another locale-independent property instead.
- **A 401 is usually not an inline error.** A global session handler can react before the
  component’s own error path, so the user-visible outcome is a return to the landing page rather
  than the friendly text a `mapError` helper would produce. Assert the outcome the user actually
  gets — it is the stronger contract anyway.

## Layout

Specs live under `apps/web/e2e/`. Keep each spec near or below ~1,000 lines: when a module
flow outgrows that, split it into `<flow>-<area>.spec.ts` files (for example
`pdkt-flow-mailbox.spec.ts`) and move the fixtures, mocks, and helper functions they share
into one `apps/web/e2e/helpers/<flow>Harness.ts` module. Repeat file-level setup
(`test.use`, top-level hooks, `test.describe.configure`) in every split file, keep tests that
depend on an earlier serial test in the same file, and list the new files in any Playwright
config whose `testMatch` names the spec. Shared fixtures and harnesses live in
`apps/web/e2e/helpers/`; keep a harness free of feature-specific state when more than one spec uses it.

## Hermetic specs in CI

CI runs hermetic browser specs only when `.github/workflows/ci.yml` names them. Since
2026-12-30 they are split over seven jobs that run side by side, `web-e2e-hermetic-1` to
`-7` (three from 2026-12-24); a new spec goes into whichever part is lightest. The slowest
part sets how long the whole CI takes, so split a part again once it passes about 6 minutes,
and add the new job to `needs` of `web-e2e-hermetic`. The check named `web-e2e-hermetic`
still exists and passes only when every part passes, so anything that waits on that name is
unchanged. Tests tagged `@hp` need no entry: the last part runs every `@hp` test in any
hermetic spec at phone size (project `hp`).
