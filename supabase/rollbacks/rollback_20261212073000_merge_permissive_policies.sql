-- Rollback 20261212073000_merge_permissive_policies.sql.
-- Recreates the separate permissive policies that the migration merged, from
-- the definitions it saved in a COMMENT on each table's first merged policy
-- (prod-only policies included), then drops the merged policies. Restores the
-- trainer_activities read policies. Access is identical either way; this only
-- brings back the duplicate-policy advisor warnings. No data loss.
DO $$
DECLARE
  marker constant text := 'merge_permissive_policies backup: ';
  saved record;
  backup jsonb;
  src jsonb;
  merged_name text;
  role_list text;
BEGIN
  FOR saved IN
    SELECT c.relname AS tbl, d.description
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_description d
      ON d.objoid = p.oid AND d.classoid = 'pg_policy'::regclass
    WHERE d.description LIKE marker || '%'
  LOOP
    backup := substr(saved.description, length(marker) + 1)::jsonb;

    FOR merged_name IN SELECT jsonb_array_elements_text(backup -> 'merged') LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', merged_name, saved.tbl);
    END LOOP;

    FOR src IN SELECT value FROM jsonb_array_elements(backup -> 'sources') LOOP
      SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
      INTO role_list
      FROM jsonb_array_elements_text(src -> 'roles') AS r;
      EXECUTE format('CREATE POLICY %I ON public.%I AS PERMISSIVE FOR %s TO %s',
          src ->> 'name', saved.tbl, src ->> 'cmd', role_list)
        || coalesce(' USING (' || (src ->> 'qual') || ')', '')
        || coalesce(' WITH CHECK (' || (src ->> 'with_check') || ')', '');
    END LOOP;
  END LOOP;
END
$$;

DROP POLICY IF EXISTS trainer_activities_read ON public.trainer_activities;
DROP POLICY IF EXISTS trainer_activities_admin_trainer_read ON public.trainer_activities;
CREATE POLICY trainer_activities_admin_trainer_read
  ON public.trainer_activities
  FOR SELECT TO authenticated
  USING (public.is_admin_or_trainer());
ALTER POLICY trainer_activities_public_read ON public.trainer_activities
  TO anon, authenticated;
