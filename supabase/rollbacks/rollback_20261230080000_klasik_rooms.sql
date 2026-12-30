BEGIN;
DROP TRIGGER klasik_room_open ON public.klasik_sessions;
DROP FUNCTION public.klasik_guard_room();
DELETE FROM public.klasik_sessions WHERE room_id IS NOT NULL AND revision=0;
ALTER TABLE public.klasik_sessions DROP CONSTRAINT klasik_sessions_entry_count,
 DROP COLUMN room_id, ADD CONSTRAINT klasik_sessions_check CHECK (jsonb_array_length(entries) BETWEEN 1 AND jsonb_array_length(queue));
DROP TABLE public.klasik_rooms;
DROP FUNCTION public.klasik_close_orphan_room();
NOTIFY pgrst,'reload schema';
COMMIT;
