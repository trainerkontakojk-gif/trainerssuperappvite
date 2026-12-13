# SIDAK — Matriks kuadran di detail agen

Lane C (behaviour across files in web only; no API, schema, or contract change).
Permintaan Fajar 2026-12-13: "Aku ingin di sidak/agents/id ada bagian metrik kuadran juga. Tapi disana hanya
memunculkan nama agent dengan animasi yang kedap kedip atau apalah yang bagus dan menarik. Titik agent lain tetap
muncul tapi hanya memunculkan nama ketika hover ke titik itu".

## Requirement

- `/sidak/agents/:id`, tab Ringkasan, gets a last section `Posisi di matriks` for staff (trainer, admin, leader).
  Agents opening their own page see no section and no ranking request (`sidak.read` is staff-only; other agents'
  scores must not reach an agent).
- Data: `GET /sidak/ranking?period=range` with the page's year, service, and month range (the Tren range, shared
  SIDAK scope), `folder=ALL`. The API already limits leaders to their scope.
- Matrix = the Ranking matrix (`AgentQuadrantMatrix`) with default settings, without controls, summary sentence, or
  quadrant lists.
  - The open agent's dot sits on top, always shows its name, and gets a ring plus a pulse that runs three times
    (about 4 s, under the 5 s of WCAG 2.2.2) once the chart is on screen. Neutral, not celebratory.
  - Other dots show their name only while hovered or keyboard-focused; a tap (phone) selects the dot, which shows
    the name and the existing detail card (link to that agent).
  - `prefers-reduced-motion: reduce`: no pulse; the ring stays.
- One sentence above the chart: quadrant of the agent, number of agents compared, service and month range.
- States: loading skeleton, error with `Coba lagi`, agent missing from the ranking (no audit in range).

## Design

- `AgentQuadrantMatrix` gains optional `focusAgentId`. When set: hide the controls row, the summary paragraph, the
  caption and the quadrant lists; label rule = focus, hovered, selected; labels for these only, every other dot is a
  reserved box so names avoid them; focus dot rendered last with `.matrix-focus-ring` and `.matrix-focus-pulse`;
  `data-in-view` on the svg (IntersectionObserver) starts the pulse. Ranking (no `focusAgentId`) unchanged.
- New `components/sidak/AgentMatrixPosition.tsx`: fetch, states, sentence, renders the matrix.
- `index.css`: pulse keyframes next to `matrix-dot-in`, only under `prefers-reduced-motion: no-preference`.

## Tasklist

1. RED: `e2e/sidak-agent-detail-matrix.spec.ts` (hermetic, harness `sidakAgentDetailDatesHarness` gains a
   `/sidak/ranking` mock); CI job `web-e2e-hermetic` runs it in its own step.
2. GREEN: component prop + section + CSS.
3. Self-review; `pnpm typecheck`, `pnpm lint`, `pnpm build`; docs/design.md; CHANGELOG.
