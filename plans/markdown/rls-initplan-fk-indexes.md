# RLS initplan + FK indexes (database scalability, items 1 and 6)

Lane D (RLS + schema migration). Source: read-only prod audit 2026-12-09
(Supabase Performance Advisor: 52 `auth_rls_initplan` warnings, 39 unindexed foreign keys).

## Requirement

- Every `public` RLS policy calls `auth.uid()` / `auth.role()` as `(SELECT auth.uid())`,
  so Postgres evaluates it once per statement (InitPlan) instead of once per row.
- Access results stay exactly the same for `anon`, `authenticated` (every app role) and `service_role`.
- Foreign-key columns the app actually filters or joins on get a btree index:
  `pdkt_mailbox_items(history_id)`, `profiler_folders(year_id)`,
  `qa_service_rule_indicators(rule_version_id)`, `qa_temuan(rule_indicator_id)`,
  `ketik_session_reviews(session_id)`, `ketik_typo_findings(session_id)`.
  Audit-only columns (`created_by`, `updated_by`, ...) stay unindexed.

## Design

- Prod has policy drift against the migrations (e.g. prod-only `reports`,
  `security_rate_limits`, "Agents can view own qa_temuan"; local-only `report_archives`).
  A static `ALTER POLICY` list would fail or miss policies on one side, so the migration
  rewrites whatever policies exist with one `DO` block: `ALTER POLICY ... USING/WITH CHECK`
  using the deparsed expression with `auth.uid()`/`auth.role()` wrapped. Name, command,
  roles and permissive/restrictive are untouched. It ends by asserting no bare call remains.
- `(SELECT auth.uid())` returns the same value as `auth.uid()` within a statement, so the
  rewrite cannot widen or narrow access.
- Indexes: plain `CREATE INDEX IF NOT EXISTS` (tables are < 10k rows; lock is milliseconds).
- Rollback unwraps every `( SELECT auth.uid() AS uid)` / `auth.role()` form in public policies
  and drops the six indexes. Semantics identical; no data loss.

Roles touched: policies for `anon`, `authenticated`, `public`; no grants change.

## Tasklist

- [x] RED: `apps/web/e2e/rls-initplan-fk-indexes-api.spec.ts` (real local backend)
- [x] Migration `20261209160000_rls_auth_initplan_and_fk_indexes.sql` + rollback + README row
- [x] Replay locally, spec GREEN; rollback makes it RED again
- [ ] Prod: Fajar applies the migration from his Mac
