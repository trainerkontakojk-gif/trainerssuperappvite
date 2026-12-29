BEGIN;
CREATE TABLE public.klasik_sessions (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  package_id uuid NOT NULL,
  title text NOT NULL,
  participant_name text,
  queue jsonb NOT NULL CHECK (jsonb_array_length(queue) BETWEEN 1 AND 50),
  entries jsonb NOT NULL CHECK (jsonb_array_length(entries) BETWEEN 1 AND jsonb_array_length(queue)),
  reports jsonb NOT NULL CHECK (jsonb_array_length(reports) = jsonb_array_length(entries)),
  revision integer NOT NULL DEFAULT 1 CHECK (revision = jsonb_array_length(entries)),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX klasik_sessions_history ON public.klasik_sessions(owner_id, updated_at DESC);
ALTER TABLE public.klasik_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klasik_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.klasik_sessions TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
