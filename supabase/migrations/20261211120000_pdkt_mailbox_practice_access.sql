BEGIN;

-- PDKT limit 0 means practice is not open for the account
-- (plans/markdown/pdkt-simulation-access.md, option A). Such an account must not
-- read or answer the shared mailbox. A positive limit that is used up today
-- still reads and answers pending emails; only new emails count against it.
-- The limit comes from the same resolver that counts starts, so the mailbox
-- and the quota can never disagree. The caller ID comes from the verified JWT.
CREATE FUNCTION app_internal.pdkt_practice_open()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((
    SELECT l.daily_limit IS DISTINCT FROM 0
    FROM public.resolve_practice_limit(
      (SELECT auth.uid()), 'pdkt', (now() AT TIME ZONE 'Asia/Jakarta')::date
    ) l
    LIMIT 1
  ), false);
$$;

REVOKE ALL ON FUNCTION app_internal.pdkt_practice_open() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_internal.pdkt_practice_open() TO authenticated;

DROP POLICY IF EXISTS "pdkt_mailbox_select_all" ON public.pdkt_mailbox_items;
CREATE POLICY "pdkt_mailbox_select_practice_open" ON public.pdkt_mailbox_items
  FOR SELECT TO authenticated
  USING ((SELECT app_internal.pdkt_practice_open()));

-- The reply RPCs are SECURITY DEFINER and read the row without RLS. Every one
-- marks the email replied, so the check sits on that transition. Backend
-- service-role calls carry no user and keep working.
CREATE FUNCTION app_internal.guard_pdkt_mailbox_reply()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT app_internal.pdkt_practice_open() THEN
    RAISE EXCEPTION 'PDKT practice is not open for this account'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_internal.guard_pdkt_mailbox_reply() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pdkt_mailbox_reply_requires_practice
  BEFORE UPDATE OF status ON public.pdkt_mailbox_items
  FOR EACH ROW
  WHEN (NEW.status = 'replied' AND OLD.status IS DISTINCT FROM 'replied')
  EXECUTE FUNCTION app_internal.guard_pdkt_mailbox_reply();

COMMIT;
