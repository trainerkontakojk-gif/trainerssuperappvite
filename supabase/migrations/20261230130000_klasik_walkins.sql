BEGIN;

-- KLASIK Walk-in practice (plans/markdown/klasik-alur-walkin.md): what the agent
-- typed for one applicant, and the decision when the practice goes on to
-- verification. May hold a real person's data, so it is backend-only: the API
-- shows it to the owner and to whoever manages KLASIK, who can also delete it.
CREATE TABLE public.klasik_walkins (
  -- Made by the client, so sending the same form again adds nothing.
  id uuid PRIMARY KEY,
  -- The row outlives the account, so its photos can still be found and deleted.
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  participant_name text CHECK (length(participant_name) <= 200),
  mode text NOT NULL CHECK (mode IN ('alur', 'walk-in')),
  registration text NOT NULL UNIQUE,
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'verified')),
  verification jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'verified') = (verification IS NOT NULL)),
  CHECK (status = 'registered' OR mode = 'alur')
);
CREATE INDEX klasik_walkins_history ON public.klasik_walkins (created_at DESC);
CREATE INDEX klasik_walkins_owner_history ON public.klasik_walkins (owner_id, created_at DESC);

ALTER TABLE public.klasik_walkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klasik_walkins FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.klasik_walkins TO service_role;

-- Photos at <walk-in id>/<slot>.jpg. Private, and without a storage.objects
-- policy: only the service role reads and writes, a client gets a signed URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('klasik-walkins', 'klasik-walkins', false, 5242880, ARRAY['image/jpeg']::text[])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

NOTIFY pgrst, 'reload schema';
COMMIT;
