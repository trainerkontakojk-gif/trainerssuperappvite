# DOMPurify 3.5.0 production audit fix

## Requirement

Restore CI on `main` by clearing GHSA-hrxw-jjj6-2g2j from the production
dependency graph. SIDAK slide exports must still download and open as expected.

## Design

This is a Lane D dependency security fix. Raise the existing DOMPurify override
from 3.4.18 to 3.5.0 and regenerate the lockfile. The new pin is inside the
optional `^3.3.1` range declared by jsPDF 4.2.1. Use the existing blocking
production audit to check the resolved version and the existing loopback
Playwright tests to check normal exports.

## Tasklist

- [x] Reproduce the CI audit failure and verify the affected dependency path.
- [x] Update the pin, regenerate the lockfile, and verify the resolved path.
- [x] Verify the focused browser exports, production audit, lint, typecheck,
      and build before pushing to `main`.

## Evidence

`pnpm audit --prod` returned exit 1 on `c5039ece` with one high-severity
advisory. After the update, `pnpm install --frozen-lockfile` passed,
`pnpm --filter @trainers/web why dompurify` found only 3.5.0 through jsPDF 4.2.1,
and `pnpm audit --prod` reported no known vulnerabilities.

Both cases in `sidak-agent-slide-download.spec.ts` passed before and after the
pin update. Root `pnpm lint`, `pnpm typecheck`, `pnpm build`, and
`git diff --check` exited 0.

| `pnpm-lock.yaml` state | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| Original at `c5039ece` | `03120f7bab45d7bb08dc5bd441e61caeb26a041d424c241e86a0d7b6e2e0c48f` |
| With the 3.5.0 pin     | `c03449bf6bb5c8b10cb93cd1fc9f810eec95dcabb28d931db242e861c87c3303` |
