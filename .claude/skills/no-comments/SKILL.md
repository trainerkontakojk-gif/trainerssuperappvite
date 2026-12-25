---
name: no-comments
description: Remove code comments that only repeat the code, keep short warnings and reasons, and move long explanations to docs/catatan-teknis. Use when asked to clean up comments ("rapikan komentar", "no comments") or on your own diff before the final checks.
---

# No comments

Adapted from `no-comments` and `comment-sicko` in pstack (https://github.com/cursor/plugins, commit `3f7f415a493a0d5d42c8a178469f0146e8e7f6a1`; MIT, see `LICENSE` in this folder). The original deletes every comment about our own code; Fajar decided on 2026-12-25 that short warnings and reasons stay, so this version keeps them. It needs no subagent.

## Scope

The files or diff the user names; otherwise the current diff against `origin/main`, including the working tree. Do not widen it.

## Decide per comment

| Comment | Action |
| --- | --- |
| Repeats the code or the function name, section banner, numbered step | Delete |
| Commented-out code | Delete |
| Short warning, reason, unit, or external constraint that the code cannot show | Keep next to the code it protects |
| Long explanation of how something works | Move to `docs/catatan-teknis/<topic>.md`; leave a one-line `Detail: docs/catatan-teknis/<topic>.md` |
| Licence header, tool directive (`eslint-disable`, `@ts-expect-error`, `prettier-ignore`, `skip-until`), rule marker (`added: ...; why: ...; review: ...`) | Keep |
| Doc comment that defines a public API or shared contract | Keep |

- Before deleting a warning, read the code it names. Delete it only when the code shows it is no longer true. If unsure, keep it and list it in the report.
- A comment that apologises for a workaround points at a code problem. Report it; do not fix code in this pass.
- A suppression whose rule catches real bugs is reported, not deleted.

## Finish

1. Check that the diff touches only comments and `docs/catatan-teknis/`.
2. Run `typecheck` and `lint` for the affected workspaces.
3. Report how many comments were deleted, moved, and kept when in doubt, and the code problems you found.
