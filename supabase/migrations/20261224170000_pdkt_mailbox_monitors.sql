BEGIN;

-- Accounts that may read every PDKT email without being admin or trainer, such
-- as the QA team (plans/markdown/penugasan-peserta-resmi.md, "Izin pantau").
-- Reading only: guard_pdkt_mailbox_reply does not know this table, so an email
-- for a participant still cannot be answered by a monitor.
-- Backend-only: a grant stored on profiles could be changed by its own user.
CREATE TABLE public.pdkt_mailbox_monitors (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pdkt_mailbox_monitors_granted_by_idx
  ON public.pdkt_mailbox_monitors (granted_by);

ALTER TABLE public.pdkt_mailbox_monitors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pdkt_mailbox_monitors FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pdkt_mailbox_monitors TO service_role;

CREATE FUNCTION app_internal.is_pdkt_mailbox_monitor()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pdkt_mailbox_monitors
    WHERE user_id = (SELECT auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION app_internal.is_pdkt_mailbox_monitor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_internal.is_pdkt_mailbox_monitor() TO authenticated;

-- Same rule as 20261224160000 plus monitors.
ALTER POLICY "pdkt_mailbox_select_assigned" ON public.pdkt_mailbox_items
  USING (
    (SELECT app_internal.pdkt_practice_open())
    AND (
      lower(btrim((SELECT app_internal.active_profile_role()))) IN ('admin', 'trainer')
      OR (SELECT app_internal.is_pdkt_mailbox_monitor())
      OR user_id = (SELECT auth.uid())
      OR created_by_user_id = (SELECT auth.uid())
      OR simulation_subject_peserta_id = (SELECT app_internal.linked_peserta_id())
      OR (
        (SELECT app_internal.linked_peserta_id()) IS NULL
        AND simulation_subject_type IS DISTINCT FROM 'participant'
      )
    )
  );

COMMIT;
