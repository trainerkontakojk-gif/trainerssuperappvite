-- Close direct client access to Telefun coaching summaries and replay
-- annotations, so the repo matches production.
--
-- Production (read-only check 2026-12-13) has no policy on either table, RLS
-- on, and every privilege for anon and authenticated: neither the policies of
-- 005_carbon_copy_parity.sql nor the REVOKE/GRANT of
-- 20260523000000_telefun_parity_extensions.sql are in effect there. A clean
-- replay still creates client SELECT/INSERT/DELETE policies. No client reads
-- or writes these tables: apps/api reaches them with the service role
-- (routes/telefun/annotations.ts, routes/telefun/recordings.ts, the monitoring
-- services) and through the SECURITY DEFINER RPC
-- upsert_telefun_coaching_summary, which this migration leaves alone. Fajar
-- chose the closed production state as the reference (2026-12-13).
--
-- Drop every policy on the two tables, keep RLS on, and leave privileges to
-- service_role only. This also removes the anon privileges production carries
-- today, which would open the tables the moment any permissive policy came
-- back. No data changes.
DO $$
DECLARE
  t text;
  p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['telefun_coaching_summary', 'telefun_replay_annotations']
  LOOP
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
