-- One permissive policy per table, role and action (Supabase advisor lint 0006
-- multiple_permissive_policies; plans/markdown/merge-permissive-policies.md).
--
-- When a table has two permissive policies for the same role and action,
-- Postgres evaluates both for every row and ORs the results. The advisor
-- reported 98 such cases on prod (2026-12-12) on 15 tables. Most come from a
-- `write_trainer` FOR ALL policy that also counts as a SELECT policy next to
-- the table's read policy.
--
-- Access does not change. For every action the new policy's USING is the OR
-- of the USING of every old policy that applied to that action (a FOR ALL
-- policy applies to all four), and its WITH CHECK is the OR of each old
-- policy's WITH CHECK, or its USING where it had none (Postgres uses USING as
-- the check in that case). Identical expressions are listed once. Postgres
-- combines permissive policies exactly this way, so the result is the same
-- predicate written as one policy.
--
-- Roles: the old policies were TO public or TO authenticated; the new ones
-- are TO authenticated. Every old condition needs a signed-in user
-- (auth.uid(), auth.role() = 'authenticated', is_admin(),
-- is_admin_or_trainer()), so it was already false for anon and the other
-- roles. The one policy that serves anon on purpose,
-- trainer_activities_public_read (published activities on the landing page),
-- keeps anon and only drops authenticated, which the merged read covers.
-- Restrictive policies (require_active_account) are not touched.
--
-- Prod has policies that the migrations do not replay (profiler_peserta and
-- qa_temuan leader/agent/trainer policies, the reports table). The merge reads
-- whatever source policies exist from the catalog, so on prod their
-- conditions are ORed in and on a clean replay they are skipped. The exact
-- definitions of the dropped policies are kept in a COMMENT on each table's
-- first merged policy, so the rollback can recreate them, prod-only ones
-- included.
DO $$
DECLARE
  merge_plan constant jsonb := $plan$[
    {"table": "profiler_folders",
     "sources": ["read_admin_trainer", "write_trainer"],
     "into": {"SELECT": "read_admin_trainer", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "profiler_peserta",
     "sources": ["read_admin_trainer", "write_trainer",
                 "Trainers can manage profiler_peserta",
                 "Leaders can view profiler_peserta"],
     "into": {"SELECT": "read_admin_trainer", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_temuan",
     "sources": ["read_admin_trainer", "write_trainer",
                 "Trainers can manage qa_temuan",
                 "Leaders can view qa_temuan",
                 "Agents can view own qa_temuan"],
     "into": {"SELECT": "read_admin_trainer", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "profiler_tim_list",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "profiler_years",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_indicators",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_periods",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_service_rule_indicators",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_service_rule_versions",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "qa_service_weights",
     "sources": ["read_all", "write_trainer"],
     "into": {"SELECT": "read_all", "INSERT": "write_trainer_insert",
              "UPDATE": "write_trainer_update", "DELETE": "write_trainer_delete"}},
    {"table": "profiles",
     "sources": ["profiles_select_own", "profiles_select_admin",
                 "profiles_update_own", "profiles_update_admin"],
     "into": {"SELECT": "profiles_select", "UPDATE": "profiles_update"}},
    {"table": "leader_access_requests",
     "sources": ["Admin and trainer manage leader access requests",
                 "Leader views own requests",
                 "Leader inserts own pending request"],
     "into": {"SELECT": "leader_access_requests_select",
              "INSERT": "leader_access_requests_insert",
              "UPDATE": "leader_access_requests_update",
              "DELETE": "leader_access_requests_delete"}},
    {"table": "leader_access_request_groups",
     "sources": ["Admin and trainer manage access request groups",
                 "Leader views own request groups"],
     "into": {"SELECT": "leader_access_request_groups_select",
              "INSERT": "leader_access_request_groups_insert",
              "UPDATE": "leader_access_request_groups_update",
              "DELETE": "leader_access_request_groups_delete"}},
    {"table": "reports",
     "sources": ["Trainers can view all reports",
                 "Users can view their own reports"],
     "into": {"SELECT": "reports_select"}}
  ]$plan$::jsonb;
  item jsonb;
  tbl text;
  sources text[];
  action text;
  new_name text;
  using_expr text;
  check_expr text;
  offending text;
  creates text[];
  created_names text[];
  backup jsonb;
  stmt text;
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements(merge_plan) LOOP
    tbl := item ->> 'table';
    -- reports exists only on prod.
    CONTINUE WHEN to_regclass(format('public.%I', tbl)) IS NULL;
    sources := ARRAY(SELECT jsonb_array_elements_text(item -> 'sources'));

    -- Only permissive policies for public/authenticated may be folded into
    -- one TO authenticated policy.
    SELECT string_agg(policyname, ', ') INTO offending
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = tbl
      AND policyname = ANY (sources)
      AND (permissive <> 'PERMISSIVE'
        OR NOT roles <@ ARRAY['public', 'authenticated']::name[]);
    IF offending IS NOT NULL THEN
      RAISE EXCEPTION 'Policy merge on %: unexpected restrictive or role-scoped source(s): %',
        tbl, offending;
    END IF;

    -- Build every merged policy before dropping anything: a FOR ALL source
    -- feeds all four actions.
    creates := ARRAY[]::text[];
    created_names := ARRAY[]::text[];
    FOR action, new_name IN SELECT key, value FROM jsonb_each_text(item -> 'into') LOOP
      SELECT string_agg('(' || expr || ')', ' OR ' ORDER BY first_ord)
      INTO using_expr
      FROM (
        SELECT p.qual AS expr, min(s.ord) AS first_ord
        FROM unnest(sources) WITH ORDINALITY AS s(name, ord)
        JOIN pg_policies p
          ON p.schemaname = 'public' AND p.tablename = tbl AND p.policyname = s.name
        WHERE p.cmd IN (action, 'ALL') AND action <> 'INSERT' AND p.qual IS NOT NULL
        GROUP BY p.qual
      ) u;

      SELECT string_agg('(' || expr || ')', ' OR ' ORDER BY first_ord)
      INTO check_expr
      FROM (
        SELECT coalesce(p.with_check, p.qual) AS expr, min(s.ord) AS first_ord
        FROM unnest(sources) WITH ORDINALITY AS s(name, ord)
        JOIN pg_policies p
          ON p.schemaname = 'public' AND p.tablename = tbl AND p.policyname = s.name
        WHERE p.cmd IN (action, 'ALL') AND action IN ('INSERT', 'UPDATE')
          AND coalesce(p.with_check, p.qual) IS NOT NULL
        GROUP BY coalesce(p.with_check, p.qual)
      ) c;

      CONTINUE WHEN using_expr IS NULL AND check_expr IS NULL;
      created_names := created_names || new_name;
      creates := creates || (
        format('CREATE POLICY %I ON public.%I AS PERMISSIVE FOR %s TO authenticated',
          new_name, tbl, action)
        || coalesce(' USING (' || using_expr || ')', '')
        || coalesce(' WITH CHECK (' || check_expr || ')', '')
      );
    END LOOP;

    -- The rollback recreates the old policies exactly from this record,
    -- including the prod-only ones that no migration defines.
    SELECT jsonb_build_object(
      'merged', to_jsonb(created_names),
      'sources', coalesce(jsonb_agg(jsonb_build_object(
        'name', policyname, 'cmd', cmd, 'roles', to_jsonb(roles),
        'qual', qual, 'with_check', with_check) ORDER BY policyname), '[]'::jsonb))
    INTO backup
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = tbl AND policyname = ANY (sources);

    FOR stmt IN
      SELECT format('DROP POLICY %I ON public.%I', policyname, tbl)
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = ANY (sources)
    LOOP
      EXECUTE stmt;
    END LOOP;
    FOREACH stmt IN ARRAY creates LOOP
      EXECUTE stmt;
    END LOOP;
    IF cardinality(created_names) > 0 THEN
      EXECUTE format('COMMENT ON POLICY %I ON public.%I IS %L',
        created_names[1], tbl,
        'merge_permissive_policies backup: ' || backup::text);
    END IF;
  END LOOP;
END
$$;

-- trainer_activities: anon reads published activities (landing page), signed-in
-- admins/trainers read all of them. One policy per role instead of two for
-- authenticated.
DROP POLICY IF EXISTS trainer_activities_admin_trainer_read ON public.trainer_activities;
DROP POLICY IF EXISTS trainer_activities_read ON public.trainer_activities;
CREATE POLICY trainer_activities_read
  ON public.trainer_activities
  FOR SELECT TO authenticated
  USING (is_published OR public.is_admin_or_trainer());
ALTER POLICY trainer_activities_public_read ON public.trainer_activities TO anon;

-- Self-check: no table in scope keeps more than one permissive policy for the
-- same client role and action.
DO $$
DECLARE
  duplicates text;
BEGIN
  SELECT string_agg(format('%s (%s %s: %s)', tablename, role_name, action, names), '; ')
  INTO duplicates
  FROM (
    SELECT p.tablename, r.role_name, a.action,
      string_agg(p.policyname, ', ' ORDER BY p.policyname) AS names
    FROM pg_policies p
    CROSS JOIN LATERAL unnest(CASE WHEN p.cmd = 'ALL'
      THEN ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] ELSE ARRAY[p.cmd] END) AS a(action)
    CROSS JOIN LATERAL unnest(ARRAY['anon', 'authenticated']) AS r(role_name)
    WHERE p.schemaname = 'public' AND p.permissive = 'PERMISSIVE'
      AND p.tablename IN ('leader_access_request_groups', 'leader_access_requests',
        'profiler_folders', 'profiler_peserta', 'profiler_tim_list', 'profiler_years',
        'profiles', 'qa_indicators', 'qa_periods', 'qa_service_rule_indicators',
        'qa_service_rule_versions', 'qa_service_weights', 'qa_temuan', 'reports',
        'trainer_activities')
      AND (r.role_name::name = ANY (p.roles) OR 'public'::name = ANY (p.roles))
    GROUP BY p.tablename, r.role_name, a.action
    HAVING count(*) > 1
  ) d;
  IF duplicates IS NOT NULL THEN
    RAISE EXCEPTION 'Multiple permissive policies remain: %', duplicates;
  END IF;
END
$$;
