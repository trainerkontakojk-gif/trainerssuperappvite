-- Backend-only singleton and audit for how SIDAK picks the 5 worst sessions per agent.
-- 'nilai_terburuk' (default): every session in the period sheet can be picked.
-- 'aturan_qa': sessions whose service date is before the 1st of the period month are shown but not picked.
CREATE TABLE public.sidak_scoring_policy (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  session_selection text NOT NULL
    CHECK (session_selection IN ('nilai_terburuk', 'aturan_qa')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sidak_scoring_policy_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  old_session_selection text NOT NULL,
  new_session_selection text NOT NULL
    CHECK (new_session_selection IN ('nilai_terburuk', 'aturan_qa')),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sidak_scoring_policy_updated_by_idx
  ON public.sidak_scoring_policy(updated_by);
CREATE INDEX sidak_scoring_policy_audit_changed_by_idx
  ON public.sidak_scoring_policy_audit(changed_by);

ALTER TABLE public.sidak_scoring_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sidak_scoring_policy_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sidak_scoring_policy, public.sidak_scoring_policy_audit
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.sidak_scoring_policy TO service_role;
GRANT SELECT, INSERT ON public.sidak_scoring_policy_audit TO service_role;

CREATE FUNCTION public.sidak_scoring_policy_set(
  p_session_selection text,
  p_code_default text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_old_selection text;
  v_changed_at timestamptz;
  v_policy public.sidak_scoring_policy;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('sidak_scoring_policy', 0)
  );
  v_changed_at := pg_catalog.clock_timestamp();

  SELECT session_selection INTO v_old_selection
  FROM public.sidak_scoring_policy
  WHERE id = true;

  INSERT INTO public.sidak_scoring_policy(id, session_selection, updated_by, updated_at)
  VALUES (true, p_session_selection, p_actor, v_changed_at)
  ON CONFLICT (id) DO UPDATE SET
    session_selection = EXCLUDED.session_selection,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_policy;

  INSERT INTO public.sidak_scoring_policy_audit(
    old_session_selection, new_session_selection, changed_by, changed_at
  ) VALUES (
    COALESCE(v_old_selection, p_code_default), p_session_selection, p_actor, v_changed_at
  );

  RETURN pg_catalog.to_jsonb(v_policy);
END;
$$;

REVOKE ALL ON FUNCTION public.sidak_scoring_policy_set(text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidak_scoring_policy_set(text, text, uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';
