-- Rollback for 20261201110000_signup_requested_role.sql
--
-- Restores handle_new_user from 20261006120000 (column default role `agent`,
-- search_path public) and the self-insert policy from 20261201090000. No data
-- loss: profiles created while the migration was live keep their requested
-- role. After this rollback every new signup ends as `agent` again (the
-- behavior before the migration) with either web build; signup keeps working.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, status)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name', 'pending');
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "Users can insert own pending profile" ON public.profiles;
CREATE POLICY "Users can insert own pending profile" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND lower(COALESCE(status, 'pending')) = 'pending'
    AND COALESCE(role, 'agent') IN ('agent', 'leader', 'trainer')
    AND COALESCE(is_deleted, false) = false
  );
