-- Removes the move function only; recorded team history stays.
drop function if exists public.move_profiler_peserta(uuid[], uuid, text, integer, integer, uuid);
