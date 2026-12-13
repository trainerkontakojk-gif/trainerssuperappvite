-- Rollback 20261213064947_telefun_coaching_annotations_lockdown.sql.
-- No data loss. Restores the access a clean replay of the repo migrations gives
-- the two Telefun tables: the full authenticated grant, the coaching SELECT
-- policy, and the replay annotation SELECT/INSERT/DELETE policies, as they
-- stand after 20261209160000_rls_auth_initplan_and_fk_indexes.sql. It does not
-- restore the anon privileges production carried before the migration; those
-- were never intended (20260523000000 revokes them).
GRANT ALL ON public.telefun_coaching_summary TO authenticated;
GRANT ALL ON public.telefun_replay_annotations TO authenticated;

DROP POLICY IF EXISTS "Users can view their own coaching summaries" ON public.telefun_coaching_summary;
CREATE POLICY "Users can view their own coaching summaries" ON public.telefun_coaching_summary
  FOR SELECT USING (
    (SELECT auth.uid()) = user_id OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid()) AND profiles.role IN ('admin', 'trainer', 'qa')
    )
  );

DROP POLICY IF EXISTS "Users can view their own replay annotations" ON public.telefun_replay_annotations;
CREATE POLICY "Users can view their own replay annotations" ON public.telefun_replay_annotations
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = user_id OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid()) AND profiles.role IN ('admin', 'trainer', 'qa')
    )
  );

DROP POLICY IF EXISTS "Users can insert their own replay annotations" ON public.telefun_replay_annotations;
CREATE POLICY "Users can insert their own replay annotations" ON public.telefun_replay_annotations
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT auth.uid()) = user_id AND is_manual = true AND EXISTS (
      SELECT 1 FROM public.telefun_history
      WHERE telefun_history.id = telefun_replay_annotations.session_id
        AND telefun_history.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete their own replay annotations" ON public.telefun_replay_annotations;
CREATE POLICY "Users can delete their own replay annotations" ON public.telefun_replay_annotations
  FOR DELETE TO authenticated USING (
    (SELECT auth.uid()) = user_id AND is_manual = true
  );
