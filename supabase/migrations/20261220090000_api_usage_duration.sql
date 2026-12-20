BEGIN;

-- How long API requests take, per day, account and module, next to the
-- request and byte counts (plans/markdown/ukur-kecepatan-api.md). duration_ms
-- is the sum over the requests; slow_requests counts those that took one
-- second or more. Rows written before this migration keep 0.
ALTER TABLE public.api_usage_daily
  ADD COLUMN duration_ms bigint NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  ADD COLUMN slow_requests bigint NOT NULL DEFAULT 0 CHECK (slow_requests >= 0);

-- Same as 20261211150000_api_usage_daily.sql, plus the two new sums. A row
-- without duration_ms or slow_requests (an API not yet redeployed) adds 0.
CREATE OR REPLACE FUNCTION public.record_api_usage(p_instance text, p_rows jsonb)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH input AS (
    SELECT
      (r ->> 'day')::date AS day,
      nullif(r ->> 'user_id', '')::uuid AS user_id,
      left(coalesce(nullif(btrim(r ->> 'module'), ''), 'lainnya'), 40) AS module,
      greatest(coalesce((r ->> 'requests')::bigint, 0), 0) AS requests,
      greatest(coalesce((r ->> 'bytes')::bigint, 0), 0) AS bytes_read,
      greatest(coalesce((r ->> 'duration_ms')::bigint, 0), 0) AS duration_ms,
      greatest(coalesce((r ->> 'slow_requests')::bigint, 0), 0) AS slow_requests,
      coalesce((r ->> 'last_seen_at')::timestamptz, now()) AS last_seen_at
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_rows) = 'array' THEN p_rows ELSE '[]'::jsonb END
    ) AS r
    WHERE jsonb_typeof(r) = 'object' AND r ->> 'day' IS NOT NULL
  )
  INSERT INTO public.api_usage_daily AS u
    (day, user_id, module, instance, requests, bytes_read, duration_ms,
     slow_requests, last_seen_at)
  SELECT
    i.day, i.user_id, i.module,
    left(coalesce(nullif(btrim(p_instance), ''), 'lainnya'), 40),
    sum(i.requests), sum(i.bytes_read), sum(i.duration_ms),
    sum(i.slow_requests), max(i.last_seen_at)
  FROM input AS i
  WHERE i.day > (now() AT TIME ZONE 'Asia/Jakarta')::date - 90
    AND (i.user_id IS NULL
      OR EXISTS (SELECT 1 FROM public.profiles AS p WHERE p.id = i.user_id))
  GROUP BY i.day, i.user_id, i.module
  ON CONFLICT ON CONSTRAINT api_usage_daily_key DO UPDATE SET
    requests = u.requests + excluded.requests,
    bytes_read = u.bytes_read + excluded.bytes_read,
    duration_ms = u.duration_ms + excluded.duration_ms,
    slow_requests = u.slow_requests + excluded.slow_requests,
    last_seen_at = greatest(u.last_seen_at, excluded.last_seen_at);

  DELETE FROM public.api_usage_daily
  WHERE day <= (now() AT TIME ZONE 'Asia/Jakarta')::date - 90;
$$;

REVOKE ALL ON FUNCTION public.record_api_usage(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_api_usage(text, jsonb) TO service_role;

COMMIT;
