BEGIN;

-- Live rooms for PDKT (plans/markdown/ruang-nonton-live.md, tahap 2). The room
-- shows the email a participant opens, so it brings no scenario of its own.
-- What the participant is typing stays in the API's memory, never in a table.
ALTER TABLE public.live_rooms
  DROP CONSTRAINT live_rooms_module_check,
  ADD CONSTRAINT live_rooms_module_check CHECK (module IN ('ketik', 'pdkt')),
  ALTER COLUMN scenario_title DROP NOT NULL,
  ALTER COLUMN configuration DROP NOT NULL;
COMMENT ON COLUMN public.live_rooms.scenario_title IS
  'Unused: each participant has its own configuration. Kept for the API running during the deploy.';
COMMENT ON COLUMN public.live_rooms.configuration IS
  'Unused: see live_room_participants.configuration. Kept for the API running during the deploy.';

-- Each KETIK participant brings their own scenario: a copy of their
-- assignment, or one the trainer chose for this room only. NULL in PDKT rooms.
ALTER TABLE public.live_room_participants
  ADD COLUMN configuration jsonb CHECK (jsonb_typeof(configuration) = 'object');
UPDATE public.live_room_participants lp SET configuration = r.configuration
  FROM public.live_rooms r WHERE r.id = lp.room_id;

-- The email on screen. It follows the participant until they answer one.
ALTER TABLE public.live_room_participants
  ADD COLUMN mailbox_item_id uuid REFERENCES public.pdkt_mailbox_items(id) ON DELETE SET NULL;
CREATE INDEX live_room_participants_mailbox_idx ON public.live_room_participants (mailbox_item_id);

-- Same function as 20261225100000 plus the module and one configuration per
-- participant, in the order of p_peserta. The defaults keep the API that is
-- still running during a deploy working: its room configuration goes to all.
DROP FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[]);
CREATE FUNCTION public.create_live_room(
  p_created_by uuid, p_name text, p_scenario_title text, p_configuration jsonb,
  p_entry text, p_code text, p_guest_token text, p_mask_names boolean, p_peserta uuid[],
  p_module text DEFAULT 'ketik', p_configurations jsonb DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  IF COALESCE(cardinality(p_peserta), 0) NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='A room needs 1 to 4 participants';
  END IF;
  IF p_configurations IS NOT NULL
    AND pg_catalog.jsonb_array_length(p_configurations) <> cardinality(p_peserta) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Every participant needs a configuration';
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
      (created_by, name, module, scenario_title, configuration, entry, code, guest_token, mask_names)
    VALUES (p_created_by, p_name, p_module, p_scenario_title, p_configuration, p_entry, p_code, p_guest_token, p_mask_names)
    RETURNING id INTO v_id;
  INSERT INTO public.live_room_participants (room_id, peserta_id, position, on_stage, configuration)
    SELECT v_id, t.peserta, t.ord, t.ord = 1,
      COALESCE(p_configurations -> (t.ord::integer - 1), p_configuration)
    FROM unnest(p_peserta) WITH ORDINALITY AS t(peserta, ord);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[],text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[],text,jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
