-- DATA LOSS: drops the stored SIDAK session-selection setting and its audit history.
-- After rollback SIDAK falls back to the code default ('nilai_terburuk'). Revert application code first.
DROP FUNCTION IF EXISTS public.sidak_scoring_policy_set(text, text, uuid);
DROP TABLE IF EXISTS public.sidak_scoring_policy_audit;
DROP TABLE IF EXISTS public.sidak_scoring_policy;

NOTIFY pgrst, 'reload schema';
