# Simulation landing a11y + shared pieces (KETIK, Telefun)

Lane C (UI behaviour/accessibility across two module landings plus a shared component; no API, schema, or auth change). Source: `modern-web-guidance` review of the shipped landings on 2026-12-07 (guides `tabs`, `responsive-table`, `size-aware-styling`, `motion`), approved by Fajar the same day. Also closes the thermo-nuclear P2 follow-up in `plans/markdown/telefun-landing-redesign.md` (KETIK/Telefun duplication).

## Requirement

1. The selected sample tab shows a shape indicator (2px border on a pseudo-element: inline-start on the vertical list, bottom on the phone row), styled from `aria-selected`, so it survives forced-colors mode and does not rely on colour (WCAG 1.4.1).
2. The sample tabpanel is focusable (`tabindex="0"`) because it holds no focusable content.
3. Tabs carry no `aria-controls`.
4. Phones keep the tablist: one horizontal row that scrolls (`overflow-x: auto`, tabs `flex: none`), with the selected tab scrolled into view; `aria-orientation` follows the layout (horizontal below 640px, vertical above). Arrow keys move in both axes; Home/End jump to the ends.
5. The recent-results table sits in a keyboard-scrollable wrapper: `tabindex="0"`, `role="region"`, `aria-label="Tabel hasil telaah"`.
6. Motion is opt-in (`motion-safe:`) instead of declared then cancelled (`motion-reduce:`): press scale, aspect bar transition, follow-up chevron nudge. Colour transitions stay.
7. One implementation for both modules: shared landing pieces in `apps/web/src/components/simulation/landing/`.

Non-goals: `focusgroup` (Chrome/Edge only, needs a polyfill; the manual roving tabindex stays), `hidden="until-found"` (one panel re-rendered per selection, nothing hidden), sticky table headers (≤5 rows), PDKT landing.

## Design

- `components/simulation/landing/useSampleCaseTabs.ts`: selection, ids, refs, key handling (arrows both axes, Home/End, modifier keys ignored), scroll-into-view, orientation from one cached `matchMedia`, and `panelProps` (`role`, `aria-labelledby`, `tabIndex: 0`).
- `components/simulation/landing/SampleCaseTabs.tsx`: `<SampleCaseTabs>` (header + tablist) and the `SampleCaseTab` type; modules build their tab data once at module scope.
- `components/simulation/landing/LandingParts.tsx`: `landingHeadingClass`, `landingRowHoverClass`, `landingPressClass`, `landingNavButtonClass`, `landingNavLabelClass`, `landingBarTransitionClass`, `landingChevronClass`, `LandingLoadProblem`, `LandingMuted`, `ResultFilter`, `ResultsTableScroller`.
- Review fix (thermo-nuclear P1): `outline-none` removed from tabs and panel; in Tailwind v4 it pins `--tw-outline-style: none`, hiding `focus-visible:outline-2`. The E2E helper asserts a visible outline on the focused tab and panel.
- KETIK and Telefun previews/overviews/index use them; module-specific content (sample data, aspects, sentence, table columns) stays in the module.

## Tasklist

1. RED: extend the hero and data tests in `ketik-flow-landing.spec.ts` and `telefun-flow-landing.spec.ts` (indicator border, panel tabindex, no aria-controls, phone tab row + orientation + arrow/Home/End, table scroller region).
2. Shared module, then migrate KETIK and Telefun.
3. GREEN: both landing specs, plus `usage.spec.ts` and `lifecycle-ui-recovery.spec.ts`.
4. `thermo-nuclear`; docs (`docs/design.md`) + CHANGELOG; root typecheck/lint/build; commit.
