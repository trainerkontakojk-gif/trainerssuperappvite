# Telefun coaching model (task `telefun_coaching`)

Lane C: behaviour change across `packages/types` and `apps/api`; no schema,
auth, or access change.

## Requirement

- The Telefun coaching summary (3–5 text recommendations written after scoring)
  gets its own model choice in Monitoring → Model, separate from
  `telefun_assessment`. It needs text only, so any text model is eligible,
  including non-Gemini ones such as GPT 6 Luna (SumoPod).
- Code default stays `gemini-3.8-flash`, the model coaching uses today when no
  policy row exists, so nothing changes until an admin picks another model.
- Voice assessment, agent transcription, and annotations stay on
  `telefun_assessment`: they need audio input and stay Gemini-only.
- A response that is not a valid recommendation list is a failure (no row
  stored), not a plausible empty summary.

## Design

- `packages/types/src/ai-model-policy.ts`: add `telefun_coaching` to
  `AI_TASKS` and `AI_TASK_DEFINITIONS` (`requires: { supportsText: true }`, no
  provider restriction). `ai_model_policy.task` is free text, so no migration.
- `apps/api/src/lib/telefun-analysis.ts` `generateCoachingSummary`: resolve
  `telefun_coaching` itself; drop the `selectedModelId` parameter (both callers
  passed the assessment model). Route like KETIK review: Gemini via
  `generateGeminiContent` (thinking scope `telefun_coaching`, which already
  exists) with a response schema; other providers via
  `generateCompatibleContent` in JSON-object mode.
- One response shape for every provider: `{ "recommendations": [{ text,
priority }] }`. The old root array cannot be used, because JSON-object mode
  returns an object. Parsed with zod; the stored `p_recommendations` stays the
  same array as before, so the read side does not change.
- Callers `recording-scoring.ts` and `rerun.ts` stop passing the model id.

## Tasklist

1. RED: new no-backend spec `apps/web/e2e/telefun-coaching-model-api.spec.ts`
   (project `telefun-coaching-model-stub`, added to the CI list) on the real
   score route: (a) policy `telefun_coaching = gpt-6-luna` → coaching goes to
   the SumoPod stub, Gemini gets only transcription + assessment, and the
   stored recommendations are the model's list; (b) no policy → coaching on
   Gemini `gemini-3.8-flash`; (c) a malformed coaching reply stores nothing.
2. GREEN: the type, analysis, and caller changes above.
3. Docs: `docs/TELEFUN_ASSESSMENT_CONTRACT.md` names the new task; CHANGELOG.
4. Gates: thermo-nuclear review; focused spec plus `telefun-language-evidence`
   (same route); root `pnpm typecheck`, `pnpm lint`, `pnpm build`.

## Out of scope

- Live paid quality comparison of GPT 6 Luna against Gemini (Phase 2 of the
  model plan, not authorised).
- GPT 6 Luna needs a price row (Monitoring → Harga) before Monitoring lets an
  admin select it; that is existing behaviour.
