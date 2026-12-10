-- DATA LOSS: drops the stored policy and its audit history. Revert application code first.
DROP FUNCTION IF EXISTS public.telefun_live_policy_set(boolean, boolean, uuid);
DROP TABLE IF EXISTS public.telefun_live_policy_audit;
DROP TABLE IF EXISTS public.telefun_live_policy;

NOTIFY pgrst, 'reload schema';
