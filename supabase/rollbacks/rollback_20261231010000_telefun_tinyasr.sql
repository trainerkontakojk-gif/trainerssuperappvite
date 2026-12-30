-- DATA LOSS: TinyASR policy history and session flags only.
DROP TRIGGER IF EXISTS snapshot_telefun_tinyasr ON public.telefun_history;
DROP FUNCTION IF EXISTS public.snapshot_telefun_tinyasr();
ALTER TABLE public.telefun_history DROP COLUMN IF EXISTS tinyasr_enabled;
DROP TABLE IF EXISTS public.telefun_tinyasr_policy;
NOTIFY pgrst, 'reload schema';
