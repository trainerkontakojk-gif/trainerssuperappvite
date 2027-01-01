# Trainers SuperApp documentation index

This file is navigation, not a second workflow or tool-policy source. Use the owning document for rules and the linked canonical document for technical contracts.

## Instruction ownership

- [`AGENTS.md`](../AGENTS.md) — concise project guardrails for every harness.
- [`docs/AGENT_WORKFLOW.md`](AGENT_WORKFLOW.md) — detailed source-of-truth, risk-lane, planning, knowledge-tool, and verification policy.
- [`docs/PI_HARNESS.md`](PI_HARNESS.md) — Pi startup/continuation, prompt-cache workflow, and offline usage measurement.
- [`docs/CODEX_CLOUD.md`](CODEX_CLOUD.md) — Codex cloud environment (historical Railway/Vercel steps; production now runs on Coolify), `scripts/codex-cloud-setup.sh`, and network allowlist.
- [`GEMINI.md`](../GEMINI.md) — Gemini-host adapter only.
- [`docs/PHASE_PROGRESS.md`](PHASE_PROGRESS.md) — historical phase record, not runtime instructions.
- [`DESIGN.md`](../DESIGN.md) → [`docs/design.md`](design.md) — root design pointer and canonical design system.
- [`docs/glossary-qa.md`](glossary-qa.md) — QA and SIDAK business terms (periode QA, Email & MIX, rekomendasi, agents who resigned).
- [`docs/decisions.md`](decisions.md) — one dated line per decision, including rules removed from `AGENTS.md`.

## Start here

- [`README.md`](../README.md) — product overview, setup, environments, and common commands.
- [`architecture.md`](architecture.md) — monorepo structure, data flow, backend-first boundaries, and runtime contracts.
- [`auth-rbac.md`](auth-rbac.md) — authentication, approval, roles, and route access.
- [`database.md`](database.md) — schema, RLS, grants, storage, and billing-related data.
- [`modules.md`](modules.md) — simulation-subject attribution and the Profiler participant search, NIK check, and folder-delete endpoints. The per-module guide was removed on 2026-12-07 (it restated code); git history before `75edea51` keeps it.
- [`deployment.md`](deployment.md) — deployment and operational configuration.

## Module and contract references

- [`MONITORING_TOKEN_USAGE_BILLING.md`](MONITORING_TOKEN_USAGE_BILLING.md) — AI usage and billing contract.
- [`SIDAK_LOGIC_AND_SCORING.md`](SIDAK_LOGIC_AND_SCORING.md) — SIDAK scoring and aggregation rules.
- [`feature-agent-detail-export-csv-md-html.md`](feature-agent-detail-export-csv-md-html.md) — agent-detail report export contract and regression coverage.
- [`SIDAK_SCORING_GUARDRAILS.md`](SIDAK_SCORING_GUARDRAILS.md) — safeguards for scoring changes.
- [`LEADER_APPROVAL_ACCESS.md`](LEADER_APPROVAL_ACCESS.md) — leader approval-based KTP/SIDAK access.
- [`SIDAK_SIMULATION_HISTORY.md`](SIDAK_SIMULATION_HISTORY.md) — SIDAK agent simulation history API, attribution, and leader recording scope.
- **TNA Fase 1** — implementation and verification evidence in the [T6 report](archive/plans/tna-phase-1-t6-report.md); the foreign-key index note is in [`database.md`](database.md#tna--indeks-foreign-key-2026-11-09). The module, database, and access sections were removed from `modules.md`, `database.md`, and `auth-rbac.md` on 2026-12-07; git history before `75edea51` keeps them.
- **TNA Fase 2 (evaluasi pasca-training)** — evidence in the [Phase 2 T6 report](archive/plans/tna-phase-2-t6-report.md). Applied to production on 2026-10-14.
- [`telefun.md`](telefun.md) — Telefun module contract and operations.
- [`TELEFUN_ASSESSMENT_CONTRACT.md`](TELEFUN_ASSESSMENT_CONTRACT.md) — Telefun assessment trust boundary and score contract.
- [`catatan-teknis/`](catatan-teknis/) — long how-it-works notes moved out of code comments: [platform](catatan-teknis/platform.md), [Telefun](catatan-teknis/telefun.md), [KETIK](catatan-teknis/ketik.md), [SIDAK](catatan-teknis/sidak.md), [jadwal shifting](catatan-teknis/jadwal-shifting.md), [laporan agen](catatan-teknis/laporan-agen.md), [CI yang cepat](catatan-teknis/ci-cepat.md). Short warnings stay in the code and link here.
- [`integration-tests.md`](integration-tests.md) — PDKT Mailbox RPC integration tests.
- [`checklist-audit-trainers-superapp.md`](checklist-audit-trainers-superapp.md) — parity and audit checklist.

## Verification navigation

Command meanings only; E2E policy, target-safety checks, tier exceptions, and verification gates live in [`docs/AGENT_WORKFLOW.md`](AGENT_WORKFLOW.md) §4.

- **E2E harnesses and fixture rules** — [`e2e-testing.md`](e2e-testing.md): the two sanctioned patterns, the `mockAuth` UI-only contract, and the measurement/fixture traps.
- **Runtime behavior** — focused Playwright E2E: `pnpm --dir apps/web exec playwright test <spec-file> -g "<test name>" --reporter=line --workers=1`. Run only after verifying all targets are local/test-only and disposable. Do not use `test:e2e -- …`; it drops the `-g` filter.
- **TNA API-only gate** — `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --workers=1`: separate gate-stub and real-backend projects, no webServer. Real-backend targets must pass loopback guards. The browser configs start only the web dev server with loopback service targets (see [`e2e-testing.md`](e2e-testing.md#dev-server-and-service-targets)).
- **Existing unit suites** — `pnpm --filter @trainers/<api|telefun|web> test`, plus the older `pnpm test:affected`, `test:targeted`, `test:core`, `test:fast`, and `test:full`. CI runs the api, telefun, and web suites on every PR, and the affected ones may be run locally without asking. They do not replace E2E, and adding a new unit test needs Fajar's approval ([`AGENTS.md`](../AGENTS.md), Tests).
- **`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check`** — compile/quality gates when the selected lane requires them; they do not replace E2E behavior evidence.
