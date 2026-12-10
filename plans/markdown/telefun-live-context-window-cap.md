# Telefun Gemini Live: cap the context window at 14k tokens

Lane D (AI billing: changes what every Gemini Live turn costs).

## Requirement

Gemini Live bills every turn for the whole session context window (Google
Live API best practices). Telefun sends
`contextWindowCompression: { slidingWindow: {} }` without `triggerTokens`,
so compression only starts at 80% of the model's context limit (about 102k
tokens on native-audio models). Production calls on 2026-12-10 grew to about
23k tokens and were never compressed; a 10-minute call cost about Rp22rb at
the correct rates and a 1-minute call about Rp700.

Acceptance:

- Every Gemini Live session the Telefun server opens sends
  `contextWindowCompression: { triggerTokens: 14000, slidingWindow: { targetTokens: 10000 } }`.
- One definition shared by the server's canonical setup and the browser's
  setup message (the server replaces the browser's setup, but the two must
  not drift).
- No change to OpenAI/Eleven relays, billing formulas, or call flow.

Expected effect (simulated from the per-turn usage of the two 2026-12-10
calls): Rp22.360 → Rp15.730 for 10 minutes, Rp22.814 → Rp13.929 for
15 minutes. Calls under about 5 minutes do not reach 14k and are unchanged.

Trade-off: once compressed, the model keeps the system instruction (always
retained by SlidingWindow, per the Live API reference) plus about the most
recent 5k tokens of conversation (around three minutes of audio). The
consumer persona may forget details from earlier in a long call. Each
compression adds a short latency spike, about every 2–3 minutes after the
first 5. A trial call on a long scenario checks this before relying on it.

## Design

- `packages/types`: `TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION` constant.
- `apps/telefun/src/providers/GeminiLiveAdapter.ts`
  `buildCanonicalGeminiSetup` and
  `apps/web/src/routes/telefun/services/liveProtocol/gemini.ts`
  `buildTelefunLiveSetupMessage` use it.
- Reconnects reuse the cached canonical setup, so they carry the same config.

## Tasklist

- [x] RED: `apps/web/e2e/telefun-live-transcript-fidelity-api.spec.ts` —
      the upstream setup for the default model and `gemini-4-live` carries
      the 14k/10k compression config.
- [x] GREEN: shared constant, both builders.
- [x] Gates: focused spec, root `pnpm typecheck`, `pnpm lint`, `pnpm build`,
      thermo-nuclear review.
- [x] Docs (`docs/MONITORING_TOKEN_USAGE_BILLING.md`, `docs/telefun.md` if it
      describes the setup) and CHANGELOG.
- [ ] Trial call on a long scenario (Fajar) and a check of the logged
      `latest_total_tokens` / cost.
