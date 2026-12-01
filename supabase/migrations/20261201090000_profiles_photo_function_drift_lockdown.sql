-- Close the remaining prod drift on Profiler photos, profiles, and prod-only
-- functions and tables.
--
-- Prod and the repo record the same migrations, but a read-only prod audit
-- (2026-12-01) found policies and grants no migration explains:
--
-- P1  storage.objects: "Public Read for Profiler" and "Public can read
--     profiler photos" (SELECT, role public) let anyone with the anon key
--     list the public `profiler-foto` bucket, and "Manage Profiler Foto"
--     (ALL, leader/trainer via get_auth_role()) allows direct writes and
--     deletes. The app uploads with the service role and serves photos by
--     public URL, which a public bucket serves without RLS, so no client
--     needs these policies. The repo's trainer INSERT/UPDATE policies stay.
-- P2  public.profiles: authenticated holds table-wide UPDATE (the 016 column
--     grant never took effect), so a user can rewrite their own email, which
--     admins read and which prod's "Agents can view own qa_temuan" policy
--     matches against profiler_peserta.email_ojk. Prod-only policies also let
--     a leader read every profile and allow self-insert with any role. This
--     restores 016 (UPDATE only on full_name), drops the prod-only policies,
--     recreates profiles_update_own with its WITH CHECK, and codifies the
--     signup self-insert policy the web signup relies on (it treats 23505
--     from the row handle_new_user already created as success). With the
--     20261006120000 role CHECK, it equals prod's definition.
-- P3  Prod-only SECURITY DEFINER helpers and legacy SIDAK RPCs are executable
--     by PUBLIC/anon, and six prod-only tables (RLS on, no policy) carry full
--     anon/authenticated grants. No repo code calls or reads them. Anon loses
--     EXECUTE. Authenticated keeps it: the prod-only policies on
--     profiler_peserta and qa_temuan (all TO authenticated) call
--     get_auth_role() and the leader_can_access_* helpers, and the other
--     functions may have callers outside this repo. Those are INVOKER (RLS
--     applies) or DEFINER checks about the caller only; narrowing them to the
--     service role is a separate decision. The only TO public policy calling
--     any of them, "Manage Profiler Foto", is dropped above.
--     publish_rule_version becomes service-role-only. Table data is
--     untouched. On a clean replay these objects do not exist and this block
--     is a no-op.
--
-- Left as is: `reports` and `security_rate_limits` (no client grant issue),
-- rls_auto_enable() (platform-managed), the reports bucket policies, the
-- prod-only scoped policies on profiler_peserta and qa_temuan, and the data in
-- the prod-only backup tables. No data change. Idempotent.

-- P1: Profiler photos
DROP POLICY IF EXISTS "Public Read for Profiler" ON storage.objects;
DROP POLICY IF EXISTS "Public can read profiler photos" ON storage.objects;
DROP POLICY IF EXISTS "Manage Profiler Foto" ON storage.objects;

-- P2: profiles
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Trainers can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Leaders can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own display name" ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_policy ON public.profiles;

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own pending profile" ON public.profiles;
CREATE POLICY "Users can insert own pending profile" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND lower(COALESCE(status, 'pending')) = 'pending'
    AND COALESCE(role, 'agent') IN ('agent', 'leader', 'trainer')
    AND COALESCE(is_deleted, false) = false
  );

-- P3: prod-only functions and tables
DO $$
DECLARE
  sig text;
  fn regprocedure;
  tbl text;
  rel regclass;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.get_auth_role()',
    'public.is_approved_trainer()',
    'public.is_super_admin()',
    'public.leader_can_access_peserta(uuid, text)',
    'public.leader_can_access_sidak_temuan(uuid, text)',
    'public.leader_has_scope_value(text, text, text)',
    'public._qa_session_scores(uuid, uuid[], text, integer)',
    'public.get_agent_list_with_scores(integer)',
    'public.get_qa_agent_directory_summary(integer)',
    'public.get_qa_dashboard_data(uuid[], text, integer, text[])',
    'public.get_qa_dashboard_range_data(text, integer, integer, integer, text[])',
    'public.get_qa_dashboard_range_trend_data(text, integer, integer, integer, text[])',
    'public.get_qa_trend_data(uuid[], text, integer, text[])',
    'public.get_upcoming_birthdays(integer)',
    'public.qa_score_agent(uuid, uuid[], text, integer)'
  ]
  LOOP
    fn := to_regprocedure(sig);
    CONTINUE WHEN fn IS NULL;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn);
  END LOOP;

  FOREACH sig IN ARRAY ARRAY[
    'public.publish_rule_version(uuid, text)',
    'public.publish_rule_version(uuid, text, uuid)'
  ]
  LOOP
    fn := to_regprocedure(sig);
    CONTINUE WHEN fn IS NULL;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY[
    'public.ketik_personas',
    'public.ketik_scenarios',
    'public.pdkt_scenarios',
    'public.qa_findings',
    'public.qa_indicators_backup',
    'public.qa_temuan_backup'
  ]
  LOOP
    rel := to_regclass(tbl);
    CONTINUE WHEN rel IS NULL;
    EXECUTE format('REVOKE ALL ON TABLE %s FROM anon, authenticated', rel);
  END LOOP;
END $$;
