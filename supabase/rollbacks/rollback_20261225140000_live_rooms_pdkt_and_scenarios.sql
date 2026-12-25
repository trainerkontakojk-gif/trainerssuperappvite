BEGIN;

-- PDKT rooms cannot exist without this migration; emails and replies stay.
DELETE FROM public.live_rooms WHERE module = 'pdkt';

-- Back to one scenario per room: the first participant's.
UPDATE public.live_rooms r
  SET configuration = lp.configuration,
      scenario_title = lp.configuration #>> '{scenarios,0,title}'
  FROM public.live_room_participants lp
  WHERE lp.room_id = r.id AND lp.position = 1 AND r.configuration IS NULL;
-- A room whose first participant was removed from the app has no copy left.
DELETE FROM public.live_rooms WHERE configuration IS NULL;

ALTER TABLE public.live_room_participants
  DROP COLUMN mailbox_item_id,
  DROP COLUMN configuration;
COMMENT ON COLUMN public.live_rooms.scenario_title IS NULL;
COMMENT ON COLUMN public.live_rooms.configuration IS NULL;
ALTER TABLE public.live_rooms
  ALTER COLUMN scenario_title SET NOT NULL,
  ALTER COLUMN configuration SET NOT NULL,
  DROP CONSTRAINT live_rooms_module_check,
  ADD CONSTRAINT live_rooms_module_check CHECK (module = 'ketik');

DROP FUNCTION public.create_live_room(uuid,text,text,jsonb,text,text,text,boolean,uuid[],text,jsonb);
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

NOTIFY pgrst, 'reload schema';
COMMIT;
