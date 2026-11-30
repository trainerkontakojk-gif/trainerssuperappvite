-- Close the open read on SIDAK findings and Profiler participants.
--
-- Prod still carries the 001 `read_all` SELECT policy
-- (`auth.role() = 'authenticated'`) on qa_temuan, profiler_peserta and
-- profiler_folders, and has no `read_admin_trainer` on any of them (prod
-- readback 2026-11-30): 015_tighten_sidak_rls.sql never took effect there.
-- Permissive policies are OR-ed, so every signed-in user could read every
-- finding and every participant row (KTP, NPWP, bank account, address)
-- through PostgREST.
--
-- This converges the three tables on the 015 shape: no `read_all`, and
-- `read_admin_trainer` with the 015 definition. Admin and trainer keep their
-- reads; every app path that reads these tables with a user JWT is
-- admin/trainer only, and leader and agent paths use the service role.
-- Prod-only scoped policies ("Leaders can view ...", "Agents can view own
-- ...", "Trainers can manage ...") are left as they are. No grant or data
-- change. Idempotent: on a clean replay this recreates the same policy.

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiler_folders', 'profiler_peserta', 'qa_temuan']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS read_all ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS read_admin_trainer ON public.%I', t);
    EXECUTE format(
      $p$CREATE POLICY read_admin_trainer ON public.%I FOR SELECT USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'trainer'))
      )$p$,
      t
    );
  END LOOP;
END $$;
