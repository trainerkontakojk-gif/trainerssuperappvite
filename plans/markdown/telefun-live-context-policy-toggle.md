# Telefun: global switch for the Gemini Live context cap

Lane D (schema + AI billing + permissions). Follows
`plans/markdown/telefun-live-context-window-cap.md` (cap shipped in
55a81654).

## Requirement

Admin and trainer can turn the Gemini Live context cap (14k → 10k tokens)
on or off for every Telefun call, from Pengaturan Telefun → Sesi & AI.
Who changed it and when is recorded.

Acceptance:

- No stored policy = cap ON (code default).
- `GET /api/v1/ai/monitoring/telefun-live-policy` (capability
  `monitoring.models.read`: admin, trainer) returns
  `{ contextCompressionEnabled, source: "default" | "policy", updatedAt, updatedByName }`.
- `PUT` with `{ contextCompressionEnabled: boolean }` (capability
  `monitoring.models.write`: admin, trainer) stores it and writes one audit
  row (old value, new value, actor, time). Agent and leader get 403.
- The Telefun server reads the policy when a Gemini session connects. ON →
  `{ triggerTokens: 14000, slidingWindow: { targetTokens: 10000 } }`; OFF →
  `{ slidingWindow: {} }` (the behaviour before 55a81654). A read failure
  falls back to ON and logs a warning.
- Sesi & AI shows the switch only to admin and trainer, saves immediately,
  says it applies to every call, and shows the last change.

## Data and roles

New tables `public.telefun_live_policy` (one row, `id boolean PK CHECK (id)`)
and `public.telefun_live_policy_audit`; RLS on, no `anon`/`authenticated`
access, `service_role` only. New RPC `public.telefun_live_policy_set(boolean,
boolean, uuid)`, SECURITY INVOKER, advisory lock, `service_role` EXECUTE
only. The API checks the capability, then calls with the service role.

Data-loss risk: none on apply. Rollback drops the policy and its audit
history (calls fall back to the code default, cap ON); revert code first.

Remote: the migration must be applied to production by Fajar's explicit OK.
Until then the API returns the code default and PUT fails with a clear
error, and calls keep the cap.

## Design

- `packages/types`: `TELEFUN_GEMINI_CONTEXT_WINDOW_UNCAPPED`, policy response
  type, `TELEFUN_LIVE_CONTEXT_COMPRESSION_DEFAULT = true`.
- `apps/api/src/lib/telefun-live-policy.ts`: read + set (RPC), human errors.
- `apps/api/src/routes/ai.ts`: GET/PUT next to the thinking policy routes.
- `apps/telefun/src/db.ts`: `readLiveContextCompressionEnabled()`.
- `GeminiLiveAdapter`: `loadContextCompression` option loaded with the
  thinking level before connecting; `buildCanonicalGeminiSetup` takes the
  flag. Reconnects reuse the cached setup. The server replaces the browser's
  setup with this canonical setup before forwarding it to Gemini.
- Web: `TelefunLivePolicySwitch` inside `TelefunSystemTab`, shown when
  `can(role, "monitoring.models.write")`.

## Tasklist

- [x] RED real backend: `apps/web/e2e/telefun-live-policy-api.spec.ts`
      (project `telefun-live-policy-real-backend`): default ON; trainer PUT
      OFF → GET OFF + audit row; admin PUT ON; agent 403; anon/authenticated
      cannot read the tables or call the RPC.
- [x] RED server: `telefun-live-transcript-fidelity-api.spec.ts` — trainer
      turns the cap off through the API, the next Gemini setup carries
      `{ slidingWindow: {} }`.
- [x] RED UI: `telefun-flow-landing.spec.ts` — trainer sees and turns off the
      switch (PUT body), agent does not see it.
- [x] Migration, rollback, README entry, and clean local replay.
- [x] GREEN API, server, web.
- [x] Gates: specs above, root typecheck/lint/build, exposed-function guard,
      thermo-nuclear.
- [x] Docs and CHANGELOG.
- [x] Production migration applied with Fajar's explicit approval.

## Verification

- The RED API run on local Supabase got HTTP 404 on the first policy GET.
- The RED server run with the Gemini stub got `success: false` from PUT.
- The RED Chromium run could not find the trainer's switch. The agent exclusion test
  already passed.
- `bash scripts/integration/supabase-bootstrap.sh` applied
  `20261210060243_telefun_live_policy` to the loopback database.
- The `telefun-live-policy-real-backend` project passed 3 tests.
- The `telefun-live-transcript-fidelity-stub` project passed
  10 tests. The setting reached both tested Gemini models, and a policy
  read failure restored the default cap and emitted a warning.
- `E2E_SCREENSHOT=on pnpm --dir apps/web exec playwright test
  telefun-flow-landing.spec.ts -g 'Telefun Pengaturan' --reporter=line
  --workers=1` passed 7 tests. The trainer screenshot shows the OFF state,
  the actor, and the timestamp.
- The exposed-function guard project `db-guard-real-backend` passed 5 tests,
  including 86 PostgREST denials in D5.9.
- The local rollback removed both tables and the RPC. GET still returned
  the enabled default and PUT failed with HTTP 500. Reapplying the migration
  restored the three API tests to GREEN.
- `pnpm typecheck --concurrency=1`, `pnpm lint --concurrency=1`, and
  `pnpm build --concurrency=1` passed. Lint emitted warnings outside the
  feature diff.
- The thermo-nuclear and migration reviews passed. The capability checks run
  before privileged access, the policy and audit commit together, and the
  adapter resolves both policy reads before building the canonical setup.
- Production migration `20261210060243_telefun_live_policy` is recorded in the
  Supabase migration history. The catalog confirmed RLS on both tables and
  service-role-only RPC execution. The policy and audit were empty after
  applying the migration. The final remote dry-run reported no pending
  migrations.
- The first CI run rejected an unexpected request to the context policy
  table in three Gemini egress tests. The fixture now serves the default
  policy and asserts the request reached the local Supabase stub directly.
  All 12 tests in the `gemini-egress-proxy` project passed locally.

## Handoff (2026-12-10, Claude → Codex)

State: nothing of this feature is committed. `main` = origin/main at
55a81654 (cap shipped, untested on real Gemini). Working tree holds RED
tests only — do not push until GREEN, CI runs the stub project.

Done (uncommitted):

- `apps/web/e2e/telefun-live-policy-api.spec.ts` — real-backend RED spec,
  project `telefun-live-policy-real-backend` added to
  `apps/web/playwright.api.config.ts`. Not run yet.
- `apps/web/e2e/telefun-live-transcript-fidelity-api.spec.ts` — stub now
  serves `GET /rest/v1/telefun_live_policy` (row fields
  `context_compression_enabled, updated_by, updated_at`; `[]` = no row) and
  `POST /rest/v1/rpc/telefun_live_policy_set` (params
  `p_context_compression_enabled, p_code_default, p_actor`); new test
  "A trainer turns the context cap off and the next Gemini Live setup is
  uncapped". Not run yet.
- Local Supabase: OrbStack started; `bash scripts/integration/supabase-bootstrap.sh`
  was started in the background (check it finished; rerun after adding the
  migration).

Contract the tests expect:

- API `GET/PUT /api/v1/ai/monitoring/telefun-live-policy` in
  `apps/api/src/routes/ai.ts` next to the thinking routes;
  `requireCapability("monitoring.models.read"/"monitoring.models.write")`
  (admin + trainer). Response data
  `{ contextCompressionEnabled, source: "default"|"policy", updatedAt: string|null, updatedByName: string|null }`;
  PUT body `{ contextCompressionEnabled: boolean }`, PUT returns the new
  policy object. Agent → 403. Copy `apps/api/src/lib/ai-thinking-policy.ts`
  shape into `apps/api/src/lib/telefun-live-policy.ts` (human-friendly
  errors; table missing → read returns default, write returns a clear error).
- Migration `supabase/migrations/<ts>_telefun_live_policy.sql` modeled on
  `20261123120000_ai_thinking_level_policy.sql`: `telefun_live_policy`
  (`id boolean PRIMARY KEY DEFAULT true CHECK (id)`,
  `context_compression_enabled boolean NOT NULL`, `updated_by uuid` FK
  auth.users ON DELETE SET NULL, `updated_at timestamptz`),
  `telefun_live_policy_audit` (`id uuid`, `old_context_compression_enabled
  boolean NOT NULL`, `new_context_compression_enabled boolean NOT NULL`,
  `changed_by`, `changed_at`), RLS on, REVOKE from PUBLIC/anon/authenticated,
  GRANT service_role; RPC `telefun_live_policy_set(boolean, boolean, uuid)`
  SECURITY INVOKER, `SET search_path = ''`, advisory lock, upsert + audit
  (old = stored value or p_code_default), EXECUTE service_role only;
  `NOTIFY pgrst`. Rollback in `supabase/rollbacks/` + README row (DATA LOSS:
  drops policy + audit; revert code first).
- Telefun server: `readLiveContextCompressionEnabled()` in
  `apps/telefun/src/db.ts` (like `readLiveThinkingLevel`, 3 s timeout,
  error/no row → `true`); `GeminiLiveAdapter` option
  `loadContextCompression`, loaded together with the thinking level in
  `connect()`; `buildCanonicalGeminiSetup` takes the flag: true →
  `TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION`, false → new constant
  `TELEFUN_GEMINI_CONTEXT_WINDOW_UNCAPPED = { slidingWindow: {} }` in
  `packages/types/src/telefun-transcript.ts`. Wire it in
  `apps/telefun/src/server.ts` `createGeminiAdapter` for every Gemini model.
- Web: switch in `apps/web/src/routes/telefun/components/settings/TelefunSystemTab.tsx`
  using `SettingsSwitch` (label e.g. "Pangkas konteks panggilan panjang"),
  shown only when `can(normalizeRole(profile?.role), "monitoring.models.write")`
  (`useAuthStore`, see `ModelTab.tsx`), saves immediately via `aiClient`,
  says it applies to every call, shows "Terakhir diubah <nama>, <tanggal>".
  Add a default GET mock to `telefunMocks()` in
  `apps/web/e2e/helpers/telefunFixtures.ts` (default harness role is
  trainer, so existing Sesi & AI tests would otherwise hit an unmocked API),
  and a browser test in `telefun-flow-landing.spec.ts`: trainer flips the
  switch (PUT body), agent (`auth: { role: "agent" }`) does not see it.
- Then: gates (focused specs one at a time, root `pnpm typecheck`,
  `pnpm lint`, `pnpm build`), thermo-nuclear, docs
  (`docs/MONITORING_TOKEN_USAGE_BILLING.md`), CHANGELOG, commit, push.
  Applying the migration to production needs Fajar's explicit OK.
