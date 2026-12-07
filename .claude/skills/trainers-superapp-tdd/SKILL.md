---
name: trainers-superapp-tdd
description: Primary Trainers SuperApp TDD workflow. Load BEFORE editing for any Lane B/C/D behavior, bug fix, regression, security, permission, auth/RLS, schema/migration, or API-contract work — E2E-first RED-GREEN-REFACTOR with risk-lane classification.
---

# Trainers SuperApp TDD

1. Classify the lane (`docs/AGENT_WORKFLOW.md` §1) and write its plan artifact before editing. State the lane in the final report.
2. RED: add or extend the focused Playwright E2E in the app it exercises. API behaviour: an in-process spec under `apps/web/e2e/*-api.spec.ts` (pattern: `access-matrix-api.spec.ts` — real app in-process, loopback Supabase stub), registered as a project in `apps/web/playwright.api.config.ts`; add no-backend projects to the CI list in `.github/workflows/ci.yml`. Run it and confirm it fails for the expected reason.
3. GREEN: the smallest change that passes. Then refactor while green.
4. Run the lane's gates (§1, §4) and report each command with its result.

If E2E cannot prove a distinct invariant, stop and ask Fajar before any non-E2E test.
