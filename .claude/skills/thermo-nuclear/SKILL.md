---
name: thermo-nuclear
description: Strict maintainability and correctness review gate required after implementation and before final verification for Lane C/D code changes (thermo-nuclear / thermonuclear review).
---

# Thermo-nuclear review

Read the whole diff (plus untracked files) and trace each change across input, validation, service, persistence, API contract, and UI. Look for:

- correctness, security, error handling, races, stale state, missing regression coverage;
- logic in the wrong layer (backend-first), duplicated business rules, stringly-typed contracts, condition explosions, files pushed past ~1,000 lines;
- the simpler design that removes a concept, branch, or indirection instead of adding a patch.

A material security issue, data-loss risk, broken core flow, contract mismatch, or unverified claim fails the gate. Classify findings P0–P3 with `file:line`, evidence, impact, and fix; after fixes rerun the focused E2E and checks.

```text
Verdict: PASS | NEEDS_FIX | BLOCKED
Findings:
Evidence:
Verification:
```
