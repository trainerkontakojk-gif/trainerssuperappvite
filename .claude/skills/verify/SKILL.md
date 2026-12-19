---
name: verify
description: Prove a Trainers SuperApp change works by running it — drive the changed surface through a focused local E2E, look at the result, and produce the `Verified:` commit trailer. Use before every commit of a runtime change, and from `push-ready`.
---

# Verify

| Surface changed                              | Driver (local or disposable targets only)                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `apps/web` screen or flow                    | Browser spec under `apps/web/e2e/`, run with `E2E_SCREENSHOT=on` (map: `docs/e2e-testing.md`) |
| `apps/api` route, contract, auth/RLS, worker | API spec in `playwright.api.config.ts` or `playwright.access-api.config.ts`                   |
| Schema, RLS, grants, migration               | `supabase-migration` skill                                                                    |
| Static server headers                        | `playwright.static-security.config.ts`                                                        |
| Docs or agent config only                    | No product run; `git diff --check`                                                            |

Run from the repository root, output to a scratchpad log:

```bash
pnpm --dir apps/web exec playwright test <spec> -g "<test name>" [--config=playwright.api.config.ts --project <name>] --reporter=line --workers=1 > <scratchpad>/verify.log 2>&1; echo "exit=$?"
```

Look at the result before trusting it: the intended test ran (title and count; `0 passed` or `skipped` is not evidence); for a UI change, open the screenshot under `apps/web/test-results/<test>/` and check it shows what the task asked for, once at desktop size and once from a test tagged `@hp` run with `--project=hp` after the spec path (phone size); on failure read the screenshot and trace before changing code.

Trailer, next to `Co-Authored-By:`, listing only commands that ran and passed:

```text
Verified: e2e <spec> "<test name>" (screenshot checked); pnpm --filter @trainers/web typecheck; pnpm lint
```
