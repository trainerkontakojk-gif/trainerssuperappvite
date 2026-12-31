-- Each change is also the audit record. Highest revision wins.
CREATE TABLE public.telefun_tinyasr_policy (
 revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 enabled boolean NOT NULL,
 updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.telefun_tinyasr_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telefun_tinyasr_policy FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.telefun_tinyasr_policy TO service_role;

ALTER TABLE public.telefun_history ADD COLUMN tinyasr_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.snapshot_telefun_tinyasr() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 NEW.tinyasr_enabled := coalesce((SELECT enabled FROM public.telefun_tinyasr_policy ORDER BY revision DESC LIMIT 1), false);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.snapshot_telefun_tinyasr() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.snapshot_telefun_tinyasr() TO service_role;
CREATE TRIGGER snapshot_telefun_tinyasr BEFORE INSERT ON public.telefun_history
FOR EACH ROW EXECUTE FUNCTION public.snapshot_telefun_tinyasr();
NOTIFY pgrst, 'reload schema';
