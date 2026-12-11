-- Database scalability items 1 and 6 (plans/markdown/rls-initplan-fk-indexes.md).
--
-- 1. RLS initplan (Supabase advisor lint 0003 auth_rls_initplan): a policy that
--    calls auth.uid() / auth.role() directly re-evaluates it for every row.
--    Wrapped as (SELECT auth.uid()) Postgres evaluates it once per statement
--    (InitPlan). The value is the same within a statement, so access does not
--    change. Prod has policies that the migrations do not replay (and the other
--    way round), so the rewrite walks whatever public policies exist instead of
--    a fixed list. Only USING / WITH CHECK change: names, commands, roles and
--    permissive/restrictive stay as they are.
DO $$
DECLARE
  bare constant text := '(?<!SELECT )auth\.(uid|role)\(\)';
  p record;
  stmt text;
  remaining text;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ bare
  LOOP
    stmt := format('ALTER POLICY %I ON public.%I', p.policyname, p.tablename);
    IF p.qual IS NOT NULL THEN
      stmt := stmt || ' USING ('
        || regexp_replace(p.qual, bare, '(SELECT auth.\1())', 'g') || ')';
    END IF;
    IF p.with_check IS NOT NULL THEN
      stmt := stmt || ' WITH CHECK ('
        || regexp_replace(p.with_check, bare, '(SELECT auth.\1())', 'g') || ')';
    END IF;
    EXECUTE stmt;
  END LOOP;

  SELECT string_agg(tablename || '.' || policyname, ', ')
  INTO remaining
  FROM pg_policies
  WHERE schemaname = 'public'
    AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ bare;
  IF remaining IS NOT NULL THEN
    RAISE EXCEPTION 'RLS initplan rewrite left bare auth calls in: %', remaining;
  END IF;
END
$$;

-- 6. Foreign keys the app filters or joins on (advisor lint 0001). Audit-only
--    columns (created_by, updated_by, ...) stay unindexed on purpose. The
--    tables are small (largest: qa_temuan, ~10k rows), so a plain CREATE INDEX
--    holds its lock for milliseconds.
CREATE INDEX IF NOT EXISTS idx_pdkt_mailbox_items_history_id
  ON public.pdkt_mailbox_items (history_id);
CREATE INDEX IF NOT EXISTS idx_profiler_folders_year_id
  ON public.profiler_folders (year_id);
CREATE INDEX IF NOT EXISTS idx_qa_service_rule_indicators_rule_version_id
  ON public.qa_service_rule_indicators (rule_version_id);
CREATE INDEX IF NOT EXISTS idx_qa_temuan_rule_indicator_id
  ON public.qa_temuan (rule_indicator_id);
CREATE INDEX IF NOT EXISTS idx_ketik_session_reviews_session_id
  ON public.ketik_session_reviews (session_id);
CREATE INDEX IF NOT EXISTS idx_ketik_typo_findings_session_id
  ON public.ketik_typo_findings (session_id);
