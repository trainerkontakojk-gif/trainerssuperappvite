-- No data loss. Restores the access a clean replay of the repo migrations
-- gives the two canonical SIDAK dashboard caches: the full authenticated grant
-- inherited from Supabase default privileges when 001_sidak_core.sql created
-- the tables, the 015 trainer/admin read policy, the 001 trainer/admin write
-- policy, and EXECUTE on the refresh function for PUBLIC, anon and
-- authenticated. It does not recreate the prod-only drift policies, the
-- read_all policy or the grants on the prod-only
-- qa_dashboard_indicator_period_summary table, which stays service_role-only.
GRANT ALL ON public.qa_dashboard_period_summary TO authenticated;
GRANT ALL ON public.qa_dashboard_agent_period_summary TO authenticated;

DROP POLICY IF EXISTS "read_admin_trainer" ON public.qa_dashboard_period_summary;
CREATE POLICY "read_admin_trainer" ON public.qa_dashboard_period_summary FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'trainer'))
);
DROP POLICY IF EXISTS "read_admin_trainer" ON public.qa_dashboard_agent_period_summary;
CREATE POLICY "read_admin_trainer" ON public.qa_dashboard_agent_period_summary FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'trainer'))
);

DROP POLICY IF EXISTS "write_trainer" ON public.qa_dashboard_period_summary;
CREATE POLICY "write_trainer" ON public.qa_dashboard_period_summary FOR ALL USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'trainer'))
);
DROP POLICY IF EXISTS "write_trainer" ON public.qa_dashboard_agent_period_summary;
CREATE POLICY "write_trainer" ON public.qa_dashboard_agent_period_summary FOR ALL USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'trainer'))
);

GRANT EXECUTE ON FUNCTION public.refresh_qa_dashboard_summary_for_period(uuid, text)
  TO PUBLIC, anon, authenticated;
