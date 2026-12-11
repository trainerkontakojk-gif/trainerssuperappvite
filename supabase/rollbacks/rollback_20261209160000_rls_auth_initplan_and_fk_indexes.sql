-- Rollback 20261209160000_rls_auth_initplan_and_fk_indexes.sql.
-- Unwraps (SELECT auth.uid()) / (SELECT auth.role()) in every public policy back
-- to the per-row call and drops the six FK indexes. Access is identical either
-- way; this only restores the slower plan. Policies that were already wrapped
-- before the migration are unwrapped too (same semantics). No data loss.
DO $$
DECLARE
  wrapped constant text := '\( SELECT auth\.(uid|role)\(\) AS (uid|role)\)';
  p record;
  stmt text;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ wrapped
  LOOP
    stmt := format('ALTER POLICY %I ON public.%I', p.policyname, p.tablename);
    IF p.qual IS NOT NULL THEN
      stmt := stmt || ' USING ('
        || regexp_replace(p.qual, wrapped, 'auth.\1()', 'g') || ')';
    END IF;
    IF p.with_check IS NOT NULL THEN
      stmt := stmt || ' WITH CHECK ('
        || regexp_replace(p.with_check, wrapped, 'auth.\1()', 'g') || ')';
    END IF;
    EXECUTE stmt;
  END LOOP;
END
$$;

DROP INDEX IF EXISTS public.idx_pdkt_mailbox_items_history_id;
DROP INDEX IF EXISTS public.idx_profiler_folders_year_id;
DROP INDEX IF EXISTS public.idx_qa_service_rule_indicators_rule_version_id;
DROP INDEX IF EXISTS public.idx_qa_temuan_rule_indicator_id;
DROP INDEX IF EXISTS public.idx_ketik_session_reviews_session_id;
DROP INDEX IF EXISTS public.idx_ketik_typo_findings_session_id;
