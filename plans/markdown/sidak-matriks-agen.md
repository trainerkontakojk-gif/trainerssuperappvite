# SIDAK — Matriks agen (skor QA × temuan)

Lane C (behaviour across API, shared type, and web; additive contract, no schema).
Mockup approved by Fajar 2026-12-11: https://claude.ai/artifact/SHbAuEiZbF72tjyHEbksW4

## Requirement

- `/sidak/ranking` gets two tabs: **Tabel** (current table, default) and **Matriks**.
- Matriks: one dot per agent in the current scope (layanan, tahun, rentang bulan, tim).
  - X = skor QA (low → high). Y = ketidaksesuaian (few → many) for **Semua parameter** or one parameter.
  - Y mode: **Jumlah** (default) or **Per sesi audit** (findings ÷ audited sessions).
  - Split lines: target QA 95 and the agents' average Y (default), or both medians.
  - **Sama besar** (default): each side of a split line has its own linear scale, so the four quadrants are equal.
    **Skala asli**: one linear scale per axis.
  - Quadrants: Prioritas coaching (score < split, Y > split), Banyak salah kecil (score ≥ split, Y > split),
    Sedikit tapi berat (score < split, Y ≤ split), Pertahankan (score ≥ split, Y ≤ split).
  - Agent names placed next to dots when they fit; click/Enter on a dot opens a card with numbers and a link to
    `/sidak/agents/:id`. Search dims non-matching agents. A list per quadrant under the chart names every agent.
- Access unchanged: same endpoint and capability as the Ranking table.

## Design

- API `getDashboardData` already loops each agent's countable finding rows per period. It now also returns per agent
  `sessions` (sum of `calculateQAScoreFromTemuan(...).sessionCount` over periods) and `parameterFindings`
  (`formatQAIndicatorName` → count). No extra query.
- `getRankingData` adds `parameters: { name, category }[]` from `paretoData` (parameters with ≥1 finding, most first).
- `TopAgentData` gains optional `sessions` and `parameterFindings`; `RankingData` gains optional `parameters`.
- Web: `components/sidak/AgentQuadrantMatrix.tsx` (pure SVG, ResizeObserver width, no new dependency) +
  `components/sidak/agent-quadrant.ts` (scales, split values, quadrant, label placement). `routes/sidak/ranking.tsx`
  adds the tab strip; tab choice lives in component state.

## Tasklist

1. RED: `e2e/sidak-ranking-matrix-api.spec.ts` (loopback Supabase stub) asserts `sessions`, `parameterFindings`,
   `parameters` on `GET /sidak/ranking`. Browser: `e2e/sidak-ranking.spec.ts` matrix test (hermetic mocks).
2. GREEN: API + types; then component + tab.
3. thermo-nuclear review; `pnpm typecheck`, `pnpm lint`, `pnpm build`; docs/design.md section; CHANGELOG.
