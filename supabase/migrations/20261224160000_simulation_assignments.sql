BEGIN;

-- Scenario assignments attached to an official participant (peserta resmi)
-- instead of to an account or a device: plans/markdown/penugasan-peserta-resmi.md.
-- Backend-only table: the API checks the capability, then writes and reads it
-- with the service role. One row per participant and module; assigning again
-- replaces it. A session that already started keeps its own snapshot.
CREATE TABLE public.simulation_assignments (
  peserta_id uuid NOT NULL REFERENCES public.profiler_peserta(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('ketik', 'telefun')),
  -- Scenario ids and titles for the trainer's list, so it never loads the
  -- full configuration of every participant.
  scenarios jsonb NOT NULL CHECK (
    jsonb_typeof(scenarios) = 'array' AND jsonb_array_length(scenarios) > 0
  ),
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  version uuid NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (peserta_id, module)
);
CREATE INDEX simulation_assignments_assigned_by_idx
  ON public.simulation_assignments (assigned_by);

ALTER TABLE public.simulation_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.simulation_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.simulation_assignments TO service_role;

-- Same function as 20261015140000, except where an agent or leader gets the
-- scenario from: the assignment of the linked participant wins, then the older
-- account assignment.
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

-- The participant linked to the caller, or NULL.
CREATE FUNCTION app_internal.linked_peserta_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM public.profiler_peserta WHERE akun_id = (SELECT auth.uid());
$$;
REVOKE ALL ON FUNCTION app_internal.linked_peserta_id() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_internal.linked_peserta_id() TO authenticated;

-- An email belongs to the participant it was made for. Admins and trainers see
-- every email. Everyone else sees emails they made and emails for their linked
-- participant; an account without a linked participant also keeps the shared
-- emails that name no participant. 'participant' with a NULL id (participant
-- deleted) stays with admins and trainers.
DROP POLICY "pdkt_mailbox_select_practice_open" ON public.pdkt_mailbox_items;
CREATE POLICY "pdkt_mailbox_select_assigned" ON public.pdkt_mailbox_items
  FOR SELECT TO authenticated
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

-- Same rule for the reply RPCs, which read the row without RLS.
CREATE OR REPLACE FUNCTION app_internal.guard_pdkt_mailbox_reply()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_peserta uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT app_internal.pdkt_practice_open() THEN
    RAISE EXCEPTION 'PDKT practice is not open for this account'
      USING ERRCODE = '42501';
  END IF;
  IF lower(btrim(coalesce(app_internal.active_profile_role(), ''))) IN ('admin', 'trainer')
    OR OLD.user_id = v_uid OR OLD.created_by_user_id = v_uid THEN
    RETURN NEW;
  END IF;
  v_peserta := app_internal.linked_peserta_id();
  IF OLD.simulation_subject_peserta_id = v_peserta
    OR (v_peserta IS NULL AND OLD.simulation_subject_type IS DISTINCT FROM 'participant') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'PDKT email is assigned to another participant'
    USING ERRCODE = '42501';
END;
$$;

COMMIT;
