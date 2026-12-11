-- DATA LOSS: drops the per-account API usage summary. Revert the API and web
-- first, so nothing calls record_api_usage or get_api_usage_summary.
BEGIN;

DROP FUNCTION IF EXISTS public.get_api_usage_summary(integer);
DROP FUNCTION IF EXISTS public.record_api_usage(text, jsonb);
DROP TABLE IF EXISTS public.api_usage_daily;

COMMIT;
