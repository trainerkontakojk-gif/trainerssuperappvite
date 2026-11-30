-- No data loss. Restores the access defined in 004_admin_core.sql: SELECT and
-- INSERT for authenticated, limited by the trainer/admin policy. It does not
-- recreate the prod-only drift policies or grants that let every signed-in
-- user read and delete all activity logs.
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;

DROP POLICY IF EXISTS "Admin and trainers select and insert activity logs" ON public.activity_logs;
CREATE POLICY "Admin and trainers select and insert activity logs" ON public.activity_logs
  FOR ALL USING (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role in ('trainer', 'admin')
    )
  );
