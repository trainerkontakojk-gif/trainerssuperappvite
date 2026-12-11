-- Backend-only singleton and audit for the shared Gemini Live context cap.
CREATE TABLE public.telefun_live_policy (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  context_compression_enabled boolean NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.telefun_live_policy_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  old_context_compression_enabled boolean NOT NULL,
  new_context_compression_enabled boolean NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.telefun_live_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telefun_live_policy_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telefun_live_policy, public.telefun_live_policy_audit
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.telefun_live_policy TO service_role;
GRANT SELECT, INSERT ON public.telefun_live_policy_audit TO service_role;

CREATE FUNCTION public.telefun_live_policy_set(
  p_context_compression_enabled boolean,
  p_code_default boolean,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_old_enabled boolean;
  v_changed_at timestamptz;
  v_policy public.telefun_live_policy;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('telefun_live_policy', 0)
  );
  v_changed_at := pg_catalog.clock_timestamp();

  SELECT context_compression_enabled INTO v_old_enabled
  FROM public.telefun_live_policy
  WHERE id = true;

  INSERT INTO public.telefun_live_policy(id, context_compression_enabled, updated_by, updated_at)
  VALUES (true, p_context_compression_enabled, p_actor, v_changed_at)
  ON CONFLICT (id) DO UPDATE SET
    context_compression_enabled = EXCLUDED.context_compression_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_policy;

  INSERT INTO public.telefun_live_policy_audit(
    old_context_compression_enabled, new_context_compression_enabled, changed_by, changed_at
  ) VALUES (
    COALESCE(v_old_enabled, p_code_default), p_context_compression_enabled, p_actor, v_changed_at
  );

  RETURN pg_catalog.to_jsonb(v_policy);
END;
$$;

REVOKE ALL ON FUNCTION public.telefun_live_policy_set(boolean, boolean, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telefun_live_policy_set(boolean, boolean, uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';
