---
name: supabase-migration
description: Author a Supabase schema/RLS/grant migration for Trainers SuperApp — paired rollback, clean local replay, and a real-backend E2E guard. Use together with trainers-superapp-tdd for any change under supabase/migrations.
---

# Supabase migration (Lane D)

1. Plan in `plans/markdown/<feature>.md`: data-loss risk and which roles (`anon`, `authenticated`, `service_role`) the change touches.
2. RED: a real-backend API spec (pattern: `apps/web/e2e/exposed-function-guard-api.spec.ts`, helpers in `apps/web/e2e/helpers/sidakRealBackend.ts`) registered in `apps/web/playwright.api.config.ts`; confirm it fails on the local stack.
3. Add the migration and its rollback (`supabase/rollbacks/rollback_<same name>` plus a row in `supabase/rollbacks/README.md` with its data-loss note). Give each new function the minimal grant; check the exposed-function guard still passes.
4. Replay locally with `bash scripts/integration/supabase-bootstrap.sh`, then run the spec GREEN. For a non-trivial rollback, apply it and confirm the spec goes RED again.
5. Update `packages/types` when tables or RPC signatures used by code change.

The Supabase MCP lists only production (`ruosnjmtywcrghjgqugz`): every MCP call touches production. Remote changes are Fajar's.
