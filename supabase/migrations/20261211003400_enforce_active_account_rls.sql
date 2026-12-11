BEGIN;

-- Match the API account lifecycle, including legacy approved profiles and the
-- inclusive last active day in WIB. The caller ID comes from the verified JWT.
CREATE FUNCTION app_internal.active_profile_role()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = (SELECT auth.uid())
    AND lower(btrim(status)) IN ('active', 'approved')
    AND NOT coalesce(is_deleted, false)
    AND (active_until IS NULL OR active_until >= (now() AT TIME ZONE 'Asia/Jakarta')::date);
$$;

REVOKE ALL ON FUNCTION app_internal.active_profile_role() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_internal.active_profile_role() TO authenticated;

-- Keep the existing ACLs and self-profile policies. TNA, EFEK and Kegiatan
-- inherit the new lifecycle check through these helpers.
CREATE OR REPLACE FUNCTION public.is_admin_or_trainer()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(app_internal.active_profile_role() IN ('admin', 'trainer'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(app_internal.active_profile_role() = 'admin', false);
$$;

-- These tables have inline role checks and some production installations
-- have additional scoped policies. A restrictive policy composes with all
-- of them without granting rows or changing the scope for active accounts.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'access_group_items', 'access_groups', 'leader_access_request_groups',
    'leader_access_requests', 'profiler_folders', 'profiler_peserta',
    'profiler_tim_list', 'profiler_years', 'qa_dashboard_agent_period_summary',
    'qa_dashboard_period_summary', 'qa_indicators', 'qa_periods',
    'qa_service_rule_indicators', 'qa_service_rule_versions', 'qa_service_weights',
    'qa_temuan'
  ]
  LOOP
    EXECUTE format($policy$
      CREATE POLICY require_active_account ON public.%I
      AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT app_internal.active_profile_role()) IS NOT NULL)
      WITH CHECK ((SELECT app_internal.active_profile_role()) IS NOT NULL)
    $policy$, table_name);
  END LOOP;
END;
$$;

-- SECURITY DEFINER bypasses the table policy, so reordering checks the same
-- active account before accepting caller-JWT requests. Backend calls keep their ACL.
CREATE OR REPLACE FUNCTION public.bulk_reorder_profiler_peserta(p_updates JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_total_rows INTEGER;
  v_distinct_ids INTEGER;
  v_distinct_order_numbers INTEGER;
  v_updated_rows INTEGER;
BEGIN
  -- If service role, bypass role check as the API layer (Hono route) already verified authorization.
  IF auth.role() = 'service_role' THEN
    -- service_role is allowed
  ELSIF auth.role() = 'authenticated' THEN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION 'Unauthorized';
    END IF;

    v_role := lower(coalesce(app_internal.active_profile_role(), ''));

    IF v_role NOT IN ('trainer', 'trainers', 'admin') THEN
      RAISE EXCEPTION 'Akses ditolak: role tidak memiliki izin untuk reorder peserta';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_updates IS NULL OR jsonb_typeof(p_updates) <> 'array' OR jsonb_array_length(p_updates) = 0 THEN
    RETURN;
  END IF;

  SELECT COUNT(*), COUNT(DISTINCT id) INTO v_total_rows, v_distinct_ids
  FROM jsonb_to_recordset(p_updates) AS u(id UUID, nomor_urut INTEGER);

  IF v_total_rows <> v_distinct_ids THEN
    RAISE EXCEPTION 'Payload reorder mengandung id duplikat';
  END IF;

  SELECT COUNT(DISTINCT nomor_urut) INTO v_distinct_order_numbers
  FROM jsonb_to_recordset(p_updates) AS u(id UUID, nomor_urut INTEGER);

  IF v_total_rows <> v_distinct_order_numbers THEN
    RAISE EXCEPTION 'Payload reorder mengandung nomor_urut duplikat';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_updates) AS u(id UUID, nomor_urut INTEGER)
    WHERE u.id IS NULL OR u.nomor_urut IS NULL OR u.nomor_urut < 1
  ) THEN
    RAISE EXCEPTION 'Payload reorder tidak valid';
  END IF;

  UPDATE public.profiler_peserta AS p
  SET nomor_urut = u.nomor_urut
  FROM jsonb_to_recordset(p_updates) AS u(id UUID, nomor_urut INTEGER)
  WHERE p.id = u.id;

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

  IF v_updated_rows <> v_total_rows THEN
    RAISE EXCEPTION 'Sebagian data reorder tidak ditemukan atau tidak ter-update';
  END IF;
END;
$$;

COMMIT;
