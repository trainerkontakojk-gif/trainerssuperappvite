-- Lock public.activity_logs to the backend (plans/markdown/activity-logs-lockdown.md).
--
-- Prod carried policies and a full `authenticated` grant that no migration
-- created, so any signed-in user could read, change and delete every user's
-- activity log through PostgREST. Every legitimate reader and writer is the API
-- service role or a SECURITY DEFINER trigger owned by postgres
-- (log_ketik/pdkt/telefun_activity), so no client role needs table access.
--
-- Drops every policy on the table by name lookup, so prod-only drift policies
-- go too. No data changes.
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'activity_logs'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.activity_logs', p.policyname);
  END LOOP;
END $$;

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.activity_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.activity_logs TO service_role;
