---
name: ui-ux-pro-max
description: Establish product UX constraints and acceptance criteria BEFORE building a new interface or significant UI redesign in Trainers SuperApp; hands off to the impeccable skill for the post-implementation audit/polish gate.
---

# UI/UX brief (before building)

1. Read `docs/design.md`, the existing layout primitives, tokens, and sibling screens. A user-supplied screenshot is the source of truth for structure; adapt it to the product's tokens and real data.
2. Write a constraint record: target surface, information hierarchy, narrow-screen behaviour first, required states (loading, empty, error, success, disabled, focus), tokens to keep, acceptance criteria, non-goals.
3. Reuse existing components (`apps/web/components.json`) before adding conventions; a new design indicator needs approval.
4. After building, run `impeccable` audit/polish. Do not claim visual checks that did not run.
