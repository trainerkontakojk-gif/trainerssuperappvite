BEGIN;

DROP TRIGGER IF EXISTS pdkt_mailbox_reply_requires_practice ON public.pdkt_mailbox_items;
DROP FUNCTION IF EXISTS app_internal.guard_pdkt_mailbox_reply();

DROP POLICY IF EXISTS "pdkt_mailbox_select_practice_open" ON public.pdkt_mailbox_items;
CREATE POLICY "pdkt_mailbox_select_all" ON public.pdkt_mailbox_items
  FOR SELECT TO authenticated USING (true);

DROP FUNCTION IF EXISTS app_internal.pdkt_practice_open();

COMMIT;
