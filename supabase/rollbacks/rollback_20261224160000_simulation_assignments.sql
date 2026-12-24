BEGIN;

CREATE OR REPLACE FUNCTION app_internal.guard_pdkt_mailbox_reply()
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

DROP POLICY IF EXISTS "pdkt_mailbox_select_assigned" ON public.pdkt_mailbox_items;
CREATE POLICY "pdkt_mailbox_select_practice_open" ON public.pdkt_mailbox_items
  FOR SELECT TO authenticated
  USING ((SELECT app_internal.pdkt_practice_open()));

DROP FUNCTION IF EXISTS app_internal.linked_peserta_id();

CREATE OR REPLACE FUNCTION public.start_ketik_session(p_user_id uuid,p_request_id uuid,p_snapshot jsonb,p_settings_version text,p_assignment_version uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE s public.ketik_sessions%ROWTYPE; v_role text; v_version timestamptz; v_assignment uuid;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id=p_user_id AND status IN ('active','approved') AND NOT COALESCE(is_deleted,false) FOR SHARE;
  IF v_role IS NULL THEN RAISE EXCEPTION USING ERRCODE='PT404',MESSAGE='Session not found'; END IF;
  -- Serializes initial requests, including the absence of a settings/session row.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text,141400));
  SELECT * INTO s FROM public.ketik_sessions WHERE user_id=p_user_id AND start_request_id=p_request_id FOR UPDATE;
  IF FOUND THEN
    IF (s.snapshot->'simulationSubject'->>'type') IS DISTINCT FROM (p_snapshot->'simulationSubject'->>'type')
      OR (s.snapshot->'simulationSubject'->>'participantId') IS DISTINCT FROM (p_snapshot->'simulationSubject'->>'participantId') THEN
      RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Start request conflict';
    END IF;
    RETURN to_jsonb(s);
  END IF;
  SELECT updated_at INTO v_version FROM public.user_settings WHERE user_id=p_user_id FOR SHARE;
  IF NOT(CASE WHEN p_settings_version='absent' THEN v_version IS NULL ELSE COALESCE(v_version=p_settings_version::timestamptz,false) END) THEN
    RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Settings changed';
  END IF;
  IF v_role IN ('agent','leader') THEN
    SELECT version INTO v_assignment FROM public.ketik_configuration_assignments WHERE recipient_id=p_user_id FOR SHARE;
    IF v_assignment IS NULL THEN RAISE EXCEPTION USING ERRCODE='PT412',MESSAGE='Assignment required'; END IF;
    IF v_assignment IS DISTINCT FROM p_assignment_version THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Assignment changed'; END IF;
  END IF;
  INSERT INTO public.ketik_sessions(user_id,start_request_id,snapshot,expires_at,messages)
    VALUES(p_user_id,p_request_id,p_snapshot,clock_timestamp()+((p_snapshot#>>'{config,simulationDuration}')::double precision*interval '1 minute'),
      jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender','system','text','iMessage with '||(p_snapshot#>>'{config,identity,name}'),'timestamp',clock_timestamp())))
    RETURNING * INTO s;
  RETURN to_jsonb(s);
END; $$;

DROP TABLE IF EXISTS public.simulation_assignments;

COMMIT;
