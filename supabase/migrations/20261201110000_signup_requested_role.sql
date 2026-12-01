-- Store the role a person requests at signup on their pending profile.
--
-- The web access request form asks for a role (agent, leader, or trainer),
-- but handle_new_user (20261006120000) created the profile with the column
-- default `agent`, and the form's follow-up insert of the chosen role hit
-- 23505, which the form treated as success. Every web signup ended as
-- `agent`, so the admin approval dialog prefilled the wrong role.
--
-- The form now sends the role as signup metadata (`requested_role`) and this
-- trigger stores it. raw_user_meta_data is user-controlled (anyone with the
-- anon key can call /auth/v1/signup), so only agent, leader, and trainer are
-- accepted; anything else, admin included, and a missing value become agent.
-- Status is always pending: the role is a request, and nothing is granted
-- until an admin approves and sets the final role.
--
-- The profile is now created only here, in the same transaction as the auth
-- user, so no client inserts into profiles and the "Users can insert own
-- pending profile" policy (20261201090000) is dropped. search_path is pinned
-- to '' (the body is schema-qualified; the profiles triggers pin their own).
--
-- Deploy order: the web change can ship first; until this migration runs,
-- signups keep ending as agent (today's behavior). A browser still on the old
-- web build after this migration gets 42501 on its profile insert and shows a
-- signup error, although the account and its pending profile exist.
--
-- No data change. Idempotent.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, status)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data ->> 'full_name',
    CASE
      WHEN NEW.raw_user_meta_data ->> 'requested_role' IN ('agent', 'leader', 'trainer')
        THEN NEW.raw_user_meta_data ->> 'requested_role'
      ELSE 'agent'
    END,
    'pending'
  );
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Users can insert own pending profile" ON public.profiles;
