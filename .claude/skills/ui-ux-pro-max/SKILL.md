---
name: ui-ux-pro-max
description: Establish product UX constraints and acceptance criteria BEFORE building a new interface or significant UI redesign in Trainers SuperApp; hands off to the impeccable skill for the post-implementation audit/polish gate.
---

# UI/UX brief (before building)

1. Read `docs/design.md`, the existing layout primitives, tokens, and sibling screens. A user-supplied screenshot is the source of truth for structure; adapt it to the product's tokens and real data.
2. Write a constraint record: target surface, information hierarchy, narrow-screen behaviour first, required states (loading, empty, error, success, disabled, focus), tokens to keep, acceptance criteria, non-goals.
3. Reuse existing components (`apps/web/components.json`) and tokens before adding conventions. Ask Fajar before adding a visual pattern that neither `docs/design.md` nor a sibling screen has, such as a new status marker, badge style, colour meaning, or page structure; name the closest existing pattern when you ask. No need to ask when the request or a mockup Fajar chose already shows it, or when you only combine existing components.
4. After building, run `impeccable` audit/polish. Do not claim visual checks that did not run.
