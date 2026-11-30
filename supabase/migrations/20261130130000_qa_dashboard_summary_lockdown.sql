-- Close direct client access to the SIDAK dashboard summary caches.
--
-- Production (readback 2026-11-30) carried policies and grants that no repo
-- migration created: "Authenticated users can delete/read ..." with qual
-- `true` on every qa_dashboard_* table, the 001 `read_all` policy that 015
-- replaced, a prod-only qa_dashboard_indicator_period_summary table granted to
-- anon and authenticated, and EXECUTE for PUBLIC/anon/authenticated on the
-- SECURITY DEFINER refresh function. Any signed-in user could read and wipe
-- every cache row, and anyone with the anon key could rewrite a period.
--
-- The only legitimate readers and writers are the backend (service_role,
-- refreshDashboardSummary in apps/api) and operator scripts on a direct
-- database connection. Drop every policy on these tables, keep RLS on, and
-- leave privileges to service_role only. Tables missing from this database
-- (the indicator table exists only in production) are skipped. No data
-- changes.

DO $$
DECLARE
  t text;
  p record;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'qa_dashboard_period_summary',
    'qa_dashboard_agent_period_summary',
    'qa_dashboard_indicator_period_summary'
  ]
  LOOP
    CONTINUE WHEN to_regclass(format('public.%I', t)) IS NULL;
    FOR p IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION public.refresh_qa_dashboard_summary_for_period(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_qa_dashboard_summary_for_period(uuid, text)
  TO service_role;
