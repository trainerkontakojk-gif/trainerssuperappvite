BEGIN;

-- A scalar JSON array keeps the full period list outside the REST row limit.
CREATE OR REPLACE FUNCTION public.get_qa_period_usage()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH temuan_usage AS (
    SELECT period_id, count(*) AS total
    FROM public.qa_temuan
    GROUP BY period_id
  ), rule_usage AS (
    SELECT effective_period_id, count(*) AS total
    FROM public.qa_service_rule_versions
    GROUP BY effective_period_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'period_id', period.id,
        'temuan_count', COALESCE(temuan_usage.total, 0),
        'rule_version_count', COALESCE(rule_usage.total, 0)
      ) ORDER BY period.year DESC, period.month DESC
    ),
    '[]'::jsonb
  )
  FROM public.qa_periods AS period
  LEFT JOIN temuan_usage ON temuan_usage.period_id = period.id
  LEFT JOIN rule_usage ON rule_usage.effective_period_id = period.id;
$$;

REVOKE ALL ON FUNCTION public.get_qa_period_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_qa_period_usage() TO service_role;

COMMIT;
