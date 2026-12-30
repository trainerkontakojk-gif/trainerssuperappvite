BEGIN;
CREATE TABLE public.klasik_rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 host_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 package_id uuid NOT NULL,
 title text NOT NULL,
 queue jsonb NOT NULL CHECK (jsonb_array_length(queue) BETWEEN 1 AND 50),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','ended'))
);
CREATE UNIQUE INDEX klasik_one_active_room ON public.klasik_rooms(host_id) WHERE status='active';
CREATE INDEX klasik_rooms_host ON public.klasik_rooms(host_id);
ALTER TABLE public.klasik_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klasik_rooms FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.klasik_rooms TO service_role;

ALTER TABLE public.klasik_sessions
 ADD COLUMN room_id uuid REFERENCES public.klasik_rooms(id) ON DELETE RESTRICT,
 DROP CONSTRAINT klasik_sessions_check,
 ADD CONSTRAINT klasik_sessions_entry_count CHECK (
 jsonb_array_length(entries) BETWEEN (CASE WHEN room_id IS NULL THEN 1 ELSE 0 END) AND jsonb_array_length(queue));
CREATE UNIQUE INDEX klasik_room_member ON public.klasik_sessions(room_id,owner_id) WHERE room_id IS NOT NULL;

-- Losing a host closes the room without deleting other users’ decisions.
CREATE FUNCTION public.klasik_close_orphan_room() RETURNS trigger LANGUAGE plpgsql
SET search_path = '' AS $$
BEGIN
 NEW.status := 'ended';
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.klasik_close_orphan_room() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER klasik_host_removed BEFORE UPDATE OF host_id ON public.klasik_rooms
 FOR EACH ROW WHEN (NEW.host_id IS NULL AND OLD.status='active')
 EXECUTE FUNCTION public.klasik_close_orphan_room();

-- Serialize joins and submissions against the host closing the room.
CREATE FUNCTION public.klasik_guard_room() RETURNS trigger LANGUAGE plpgsql
SET search_path = '' AS $$
BEGIN
 PERFORM 1 FROM public.klasik_rooms WHERE id=NEW.room_id AND status='active'
 AND host_id<>NEW.owner_id AND queue=NEW.queue AND package_id=NEW.package_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'room unavailable' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.klasik_guard_room() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.klasik_guard_room() TO service_role;
CREATE TRIGGER klasik_room_open BEFORE INSERT OR UPDATE ON public.klasik_sessions
 FOR EACH ROW WHEN (NEW.room_id IS NOT NULL) EXECUTE FUNCTION public.klasik_guard_room();
NOTIFY pgrst,'reload schema';
COMMIT;
