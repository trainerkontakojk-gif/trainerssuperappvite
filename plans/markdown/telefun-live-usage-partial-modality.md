# Telefun Gemini Live: keep a partial prompt modality breakdown

Lane D (AI billing: the cost written to `ai_usage_logs`).

## Requirement

Gemini Live reports `promptTokenCount` together with `promptTokensDetails`
(TEXT, AUDIO). In production the details add up to slightly less than the
total (about 27 tokens of 4–23k per turn, 2026-12-10). `parseUsageMetadata`
drops the whole breakdown whenever the sum differs from the total, so every
prompt token is priced at the flat audio rate ($3/M) instead of text $0.75/M
for the text share. Logged Live cost is about 30–35% too high (session
2026-12-10 09:23 WIB: Rp34.122 logged, Rp22.360 at the correct rates).

Acceptance:

- When TEXT + AUDIO ≤ the reported total, the snapshot keeps the breakdown;
  the remainder is logged as `input_unspecified_tokens` and priced at the
  model's flat input rate (already done by `calculateLiveUsageCost`).
- When TEXT + AUDIO > the total (inconsistent report), the breakdown is still
  dropped and the whole total is priced at the flat rate, as today.
- The same rule applies to the response breakdown.
- No change to per-minute billing, final cost (MAX of token and per-minute),
  OpenAI/Eleven usage, or the `ai_usage_logs` schema.

## Design

`apps/telefun/src/usage-live.ts` `parseUsageMetadata`: replace the
`text + audio !== total` guard with `text + audio > total` for prompt and
response. `calculateLiveUsageCost` already prices
`total − text − audio` as unspecified at the flat rate, so no other code
changes. Under-reporting can only lower the estimate by the text discount on
tokens Google itself labelled TEXT; unlabelled tokens stay at the higher rate.

Historical rows are not rewritten.

## Tasklist

- [x] RED: `apps/web/e2e/telefun-live-transcript-fidelity-api.spec.ts` —
      fake Gemini sends a production-shaped `usageMetadata`
      (`promptTokenCount` 177; TEXT 100, AUDIO 50); expect
      `input_text_tokens` 100, `input_audio_tokens` 50,
      `input_unspecified_tokens` 27, `estimated_cost_usd` 0.000606.
- [x] GREEN: guard change in `parseUsageMetadata`.
- [x] Update the unit assertion in
      `apps/telefun/src/__tests__/usage-modality.test.ts` that encodes the
      old drop-on-mismatch contract (not run: unit tests need Fajar's OK).
- [x] Gates: focused spec, `telefun` lint + typecheck, root
      `pnpm typecheck`, `pnpm lint`, `pnpm build`, thermo-nuclear review.
- [x] CHANGELOG entry.
