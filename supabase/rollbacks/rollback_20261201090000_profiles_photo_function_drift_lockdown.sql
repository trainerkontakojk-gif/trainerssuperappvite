-- Rollback for 20261201090000_profiles_photo_function_drift_lockdown.sql
--
-- Restores the replayed repo state before that migration: the public SELECT
-- policy on profiler-foto from 20260604100000 and no INSERT policy on
-- profiles. The profiles grants (016) and profiles_update_own (016 shape) are
-- the same before and after on a replay, so they stay. Does not recreate the
-- prod-only drift (open policies, table-wide UPDATE, anon EXECUTE, table
-- grants): no migration ever created it. No data loss. After this rollback
-- `profiles` has no INSERT policy anywhere, prod included (the forward
-- migration dropped prod's own insert policies), so the web signup insert
-- of builds before 20261201110000 gets 42501 and shows the signup error even
-- though handle_new_user already created the profile; later builds do not
-- insert.

DROP POLICY IF EXISTS "Users can insert own pending profile" ON public.profiles;

DROP POLICY IF EXISTS "Public can read profiler photos" ON storage.objects;
CREATE POLICY "Public can read profiler photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'profiler-foto');
