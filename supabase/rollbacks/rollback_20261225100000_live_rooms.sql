BEGIN;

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
    SELECT a.version INTO v_assignment
      FROM public.simulation_assignments a
      JOIN public.profiler_peserta p ON p.id=a.peserta_id
      WHERE p.akun_id=p_user_id AND a.module='ketik' FOR SHARE OF a;
    IF v_assignment IS NULL THEN
      SELECT version INTO v_assignment FROM public.ketik_configuration_assignments WHERE recipient_id=p_user_id FOR SHARE;
    END IF;
    IF v_assignment IS NULL THEN RAISE EXCEPTION USING ERRCODE='PT412',MESSAGE='Assignment required'; END IF;
    IF v_assignment IS DISTINCT FROM p_assignment_version THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Assignment changed'; END IF;
  END IF;
  INSERT INTO public.ketik_sessions(user_id,start_request_id,snapshot,expires_at,messages)
    VALUES(p_user_id,p_request_id,p_snapshot,clock_timestamp()+((p_snapshot#>>'{config,simulationDuration}')::double precision*interval '1 minute'),
      jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender','system','text','iMessage with '||(p_snapshot#>>'{config,identity,name}'),'timestamp',clock_timestamp())))
    RETURNING * INTO s;
  RETURN to_jsonb(s);
END; $$;

DROP FUNCTION IF EXISTS public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[]);
DROP TABLE IF EXISTS public.live_room_participants;
DROP TABLE IF EXISTS public.live_rooms;

NOTIFY pgrst, 'reload schema';
COMMIT;
