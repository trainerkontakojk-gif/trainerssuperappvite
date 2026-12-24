BEGIN;

ALTER POLICY "pdkt_mailbox_select_assigned" ON public.pdkt_mailbox_items
  USING (
    (SELECT app_internal.pdkt_practice_open())
    AND (
      lower(btrim((SELECT app_internal.active_profile_role()))) IN ('admin', 'trainer')
      OR user_id = (SELECT auth.uid())
      OR created_by_user_id = (SELECT auth.uid())
      OR simulation_subject_peserta_id = (SELECT app_internal.linked_peserta_id())
      OR (
        (SELECT app_internal.linked_peserta_id()) IS NULL
        AND simulation_subject_type IS DISTINCT FROM 'participant'
      )
    )
  );

DROP FUNCTION IF EXISTS app_internal.is_pdkt_mailbox_monitor();
DROP TABLE IF EXISTS public.pdkt_mailbox_monitors;

COMMIT;
