# SIDAK agent forecast: Poisson status rule

Lane C (behaviour change across API, web copy, and docs).

## Requirement

Most agents land in the Forecast "Stabil" tab, and the old rule's "Memburuk" calls were right only 53% of the time. The 2026-12-09 backtest on prod Jan–Nov 2026 data covered 107 agent×service series, with hit rates measured over the next 3 months. A Poisson rate test labels more agents and is right more often:

| Rule                                    | Stable now | Memburuk hit | Membaik hit |
| --------------------------------------- | ---------- | ------------ | ----------- |
| SES level shift > 1× backtest MAE (old) | 79%        | 53% (17)     | 74% (42)    |
| Poisson rate test, \|z\| ≥ 1.28 (new)   | 69%        | 68% (22)     | 76% (59)    |

A minimum-findings guard (at least 5 findings in 3 months) changed almost nothing, so it is not added. The projected values stay SES α 0.4, because the same backtest confirmed flat SES as the most accurate.

Acceptance:

- Agent status compares the mean of the last 3 scored periods with the mean of the periods before them. The test is z = (λ_recent − λ_earlier) / √(λ_recent/3 + λ_earlier/n_earlier).
  - z ≥ 1.28 → `declining`
  - z ≤ −1.28 → `improving`
  - otherwise → `stable`
- Fewer than 2 earlier periods (3–4 periods in total) → `stable`. Fewer than 3 periods → `insufficient_data`, unchanged.
- `findingsTrend` is λ_recent − λ_earlier, so its sign always matches the tab.
- A spike inside the last 3 months now counts as a rise. A spike before that window does not.
- `projectedFindings`, `projectedScore`, and `confidence` are unchanged.
- The service forecast direction is unchanged.

## Design

- `forecast-method.ts`: add `recentRateShift(values)` → `{ shift, z }` and `classifyRateShift`.
- `forecast.ts` `classifyStatus` uses them.
- Update the `findingsTrend` type comment, the AgentRow tooltip, and the docs/forecasting-sidak.md "Arah" section with the backtest table.

## Tasklist

1. RED: `sidak-forecast-method-api.spec.ts`. Lonjakan in the last 3 months → declining. Add a chat fixture: an old spike → stable, small noisy counts → stable, a 4-period rise → stable.
2. GREEN: the method plus the status change.
3. Web tooltip text, plus the UI spec assertion for it.
4. Docs.
5. Gates: focused E2E, the `thermo-nuclear` review, then root `pnpm typecheck`, `pnpm lint`, `pnpm build`.
