-- Restore the previous API version before removing its replacement RPC.
DROP FUNCTION IF EXISTS public.get_qa_period_usage();
