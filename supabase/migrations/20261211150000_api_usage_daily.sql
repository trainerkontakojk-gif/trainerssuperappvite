BEGIN;

-- Daily summary per account of API requests and of the bytes the API read
-- from Supabase (plans/markdown/account-usage-monitoring.md). Only the API
-- writes it, with the service role, in batches every five minutes. user_id
-- NULL is work with no signed-in account: background jobs and public routes.
-- instance names the server that counted it (coolify, railway, ...).
CREATE TABLE public.api_usage_daily (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day date NOT NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (char_length(module) BETWEEN 1 AND 40),
  instance text NOT NULL CHECK (char_length(instance) BETWEEN 1 AND 40),
  requests bigint NOT NULL DEFAULT 0 CHECK (requests >= 0),
  bytes_read bigint NOT NULL DEFAULT 0 CHECK (bytes_read >= 0),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT api_usage_daily_key
    UNIQUE NULLS NOT DISTINCT (day, user_id, module, instance)
);

CREATE INDEX api_usage_daily_user_id_idx ON public.api_usage_daily (user_id);

-- Backend only: no client role reads or writes it, so RLS has no policy.
ALTER TABLE public.api_usage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_usage_daily FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.api_usage_daily TO service_role;

-- Adds one batch to the daily totals. Rows for an account that no longer has
-- a profile are skipped so one deleted account cannot fail the whole batch.
-- Rows older than 90 days (Jakarta time) are removed on every call.
CREATE FUNCTION public.record_api_usage(p_instance text, p_rows jsonb)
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
      coalesce((r ->> 'last_seen_at')::timestamptz, now()) AS last_seen_at
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_rows) = 'array' THEN p_rows ELSE '[]'::jsonb END
    ) AS r
    WHERE jsonb_typeof(r) = 'object' AND r ->> 'day' IS NOT NULL
  )
  INSERT INTO public.api_usage_daily AS u
    (day, user_id, module, instance, requests, bytes_read, last_seen_at)
  SELECT
    i.day, i.user_id, i.module,
    left(coalesce(nullif(btrim(p_instance), ''), 'lainnya'), 40),
    sum(i.requests), sum(i.bytes_read), max(i.last_seen_at)
  FROM input AS i
  WHERE i.day > (now() AT TIME ZONE 'Asia/Jakarta')::date - 90
    AND (i.user_id IS NULL
      OR EXISTS (SELECT 1 FROM public.profiles AS p WHERE p.id = i.user_id))
  GROUP BY i.day, i.user_id, i.module
  ON CONFLICT ON CONSTRAINT api_usage_daily_key DO UPDATE SET
    requests = u.requests + excluded.requests,
    bytes_read = u.bytes_read + excluded.bytes_read,
    last_seen_at = greatest(u.last_seen_at, excluded.last_seen_at);

  DELETE FROM public.api_usage_daily
  WHERE day <= (now() AT TIME ZONE 'Asia/Jakarta')::date - 90;
$$;

-- One entry per account over the last p_days days (1 to 90, Jakarta time),
-- plus one entry per server for work with no account, largest bytes first.
-- A scalar JSON array keeps the list outside the REST row limit.
CREATE FUNCTION public.get_api_usage_summary(p_days integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH usage AS (
    SELECT u.user_id,
      CASE WHEN u.user_id IS NULL THEN u.instance END AS instance,
      u.module, u.requests, u.bytes_read, u.last_seen_at
    FROM public.api_usage_daily AS u
    WHERE u.day > (now() AT TIME ZONE 'Asia/Jakarta')::date
      - least(greatest(coalesce(p_days, 7), 1), 90)
  ), grouped AS (
    SELECT user_id, instance,
      sum(requests) AS requests, sum(bytes_read) AS bytes_read,
      max(last_seen_at) AS last_seen_at
    FROM usage
    GROUP BY user_id, instance
  ), modules AS (
    SELECT DISTINCT ON (user_id, instance) user_id, instance, module
    FROM (
      SELECT user_id, instance, module,
        sum(bytes_read) AS bytes_read, sum(requests) AS requests
      FROM usage
      GROUP BY user_id, instance, module
    ) AS per_module
    ORDER BY user_id, instance, bytes_read DESC, requests DESC, module
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', g.user_id,
        'full_name', p.full_name,
        'role', p.role,
        'instance', g.instance,
        'requests', g.requests,
        'bytes_read', g.bytes_read,
        'top_module', m.module,
        'last_seen_at', g.last_seen_at
      ) ORDER BY g.bytes_read DESC, g.requests DESC
    ),
    '[]'::jsonb
  )
  FROM grouped AS g
  LEFT JOIN modules AS m
    ON m.user_id IS NOT DISTINCT FROM g.user_id
    AND m.instance IS NOT DISTINCT FROM g.instance
  LEFT JOIN public.profiles AS p ON p.id = g.user_id;
$$;

REVOKE ALL ON FUNCTION public.record_api_usage(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_api_usage(text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.get_api_usage_summary(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_api_usage_summary(integer) TO service_role;

COMMIT;
