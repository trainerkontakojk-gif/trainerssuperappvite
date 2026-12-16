# Dashboard SIDAK: tren selebar penuh, warna kuadran ditukar

Lane C (behaviour change across files in one module; no API, schema, or auth change).
Mockup: Design artifact "Redesign tren temuan SIDAK" (2026-12-16).

## Requirement

1. "Tren temuan" sits alone on a full-width row. Its plot has a fixed height, so it no
   longer stretches to the height of "Parameter teratas" (the cause of the tall, dramatic
   chart reported on prod).
2. Trend lines join months with straight segments, not a smoothed curve that suggests
   values between months.
3. "Parameter teratas" moves below "Posisi agen", next to "Kapan temuan terjadi"
   (what vs when).
4. Quadrant colours: "Kurangi Temuan" (score meets target, findings above average) and
   "Tingkatkan Skor" (findings not above average, score below target) swap colours
   everywhere: dashboard, Ranking matrix, and the PPT/PDF downloads.

## Design

- `routes/sidak/dashboard.tsx`: trend panel full width with a fixed-height plot box;
  `SidakParameterRanking` and `SidakDashboardHeatmap` share a two-column row after
  `SidakDashboardQuadrant`.
- `ParamTrendChart`: one curve constant (`linear`) for every series. Applies to Forecast
  and agent trend too, for the same reason (monthly counts).
- Quadrant colours keep their two sources: `QUADRANT_COLORS` (CSS tokens, screen) and
  `QUADRANT_SLIDE_COLOR` (hex, downloads). Swap `ringan` and `berat` in both.
- Unchanged: forecast lines and running-period annotations, key-point labels, the
  "Perkiraan temuan" summary.

## Tasklist

- [x] RED: `sidak-dashboard-redesign.spec.ts` layout test and quadrant colour test.
- [x] GREEN: dashboard layout, linear curve, colour swap, `docs/design.md`.
- [x] Gates: focused spec, ranking-matrix spec, root typecheck/lint/build, thermo-nuclear.

## Result

Colour swap committed separately (ae9a0a9c). `sidak-dashboard-insights-charts.spec.ts` "grafik tren mengisi tinggi panel…" encoded the old stretch rule and was rewritten to the new contract (8 parameters, plot stays inside the 320px box). Pre-existing, unrelated: two `sidak-dashboard-forecast-state.spec.ts` tests fail on HEAD without this change.
