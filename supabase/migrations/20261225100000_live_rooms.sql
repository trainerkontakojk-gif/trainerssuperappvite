BEGIN;

-- Live viewing rooms (plans/markdown/ruang-nonton-live.md): an audience watches
-- the KETIK simulation of up to four official participants. Backend-only: the
-- API checks the capability, then reads and writes with the service role.
-- Nothing is recorded here; the chat stays in ketik_sessions/ketik_history.
CREATE TABLE public.live_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  module text NOT NULL DEFAULT 'ketik' CHECK (module = 'ketik'),
  status text NOT NULL DEFAULT 'persiapan' CHECK (status IN ('persiapan', 'siaran', 'ditutup')),
  entry text NOT NULL CHECK (entry IN ('terbuka', 'kode', 'proyektor')),
  code text,
  guest_token text UNIQUE,
  mask_names boolean NOT NULL DEFAULT true,
  scenario_title text NOT NULL,
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closes_at timestamptz NOT NULL DEFAULT now() + interval '3 hours',
  CHECK (status = 'ditutup' OR (entry = 'kode') = (code IS NOT NULL)),
  -- A closed room keeps no way in.
  CHECK (status <> 'ditutup' OR (code IS NULL AND guest_token IS NULL))
);
CREATE INDEX live_rooms_open_idx ON public.live_rooms (created_at DESC) WHERE status <> 'ditutup';
CREATE INDEX live_rooms_created_by_idx ON public.live_rooms (created_by);

CREATE TABLE public.live_room_participants (
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  peserta_id uuid NOT NULL REFERENCES public.profiler_peserta(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 4),
  on_stage boolean NOT NULL DEFAULT false,
  -- The first simulation this participant starts while the room is open. One
  -- they left without a single reply (state 'discarded') gives the place back.
  session_id uuid UNIQUE REFERENCES public.ketik_sessions(id) ON DELETE SET NULL,
  PRIMARY KEY (room_id, peserta_id),
  UNIQUE (room_id, position)
);
CREATE INDEX live_room_participants_peserta_idx ON public.live_room_participants (peserta_id);

ALTER TABLE public.live_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_room_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_rooms, public.live_room_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_rooms, public.live_room_participants TO service_role;

-- Room and participants in one transaction. A participant can be in one open
-- room at a time, otherwise their next simulation would have two homes.
CREATE FUNCTION public.create_live_room(
  p_created_by uuid, p_name text, p_scenario_title text, p_configuration jsonb,
  p_entry text, p_code text, p_guest_token text, p_mask_names boolean, p_peserta uuid[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  IF COALESCE(cardinality(p_peserta), 0) NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='A room needs 1 to 4 participants';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('live_rooms', 0));
  IF EXISTS (
    SELECT 1 FROM public.live_room_participants lp
    JOIN public.live_rooms r ON r.id = lp.room_id
    WHERE lp.peserta_id = ANY (p_peserta)
      AND r.status <> 'ditutup' AND r.closes_at > pg_catalog.now()
  ) THEN
    RAISE EXCEPTION USING ERRCODE='PT409', MESSAGE='Participant is in another open room';
  END IF;
  INSERT INTO public.live_rooms
      (created_by, name, scenario_title, configuration, entry, code, guest_token, mask_names)
    VALUES (p_created_by, p_name, p_scenario_title, p_configuration, p_entry, p_code, p_guest_token, p_mask_names)
    RETURNING id INTO v_id;
  INSERT INTO public.live_room_participants (room_id, peserta_id, position, on_stage)
    SELECT v_id, t.peserta, t.ord, t.ord = 1
    FROM unnest(p_peserta) WITH ORDINALITY AS t(peserta, ord);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[]) TO service_role;

-- Same function as 20261224160000, plus: a snapshot that names a live room
-- takes the participant's place in it.
CREATE OR REPLACE FUNCTION public.start_ketik_session(p_user_id uuid,p_request_id uuid,p_snapshot jsonb,p_settings_version text,p_assignment_version uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE s public.ketik_sessions%ROWTYPE; v_role text; v_version timestamptz; v_assignment uuid;
  v_room uuid := (p_snapshot->>'liveRoomId')::uuid; v_peserta uuid;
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
  IF v_room IS NOT NULL THEN
    -- The room brings the scenario, so no assignment is needed. Locking the
    -- place and the room keeps a second start or a closing room out.
    v_peserta := COALESCE((p_snapshot#>>'{simulationSubject,participantId}')::uuid,
      (SELECT id FROM public.profiler_peserta WHERE akun_id=p_user_id));
    PERFORM 1 FROM public.live_room_participants lp
      JOIN public.live_rooms r ON r.id=lp.room_id
      WHERE lp.room_id=v_room AND lp.peserta_id=v_peserta
        AND NOT EXISTS (SELECT 1 FROM public.ketik_sessions k WHERE k.id=lp.session_id AND k.state<>'discarded')
        AND r.status<>'ditutup' AND r.closes_at>clock_timestamp()
      FOR UPDATE OF lp FOR SHARE OF r;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Live room changed'; END IF;
  ELSIF v_role IN ('agent','leader') THEN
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
  IF v_room IS NOT NULL THEN
    UPDATE public.live_room_participants SET session_id=s.id
      WHERE room_id=v_room AND peserta_id=v_peserta;
  END IF;
  RETURN to_jsonb(s);
END; $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
