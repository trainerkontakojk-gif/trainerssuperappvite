-- Intentionally no-op. On a clean replay the forward migration ends in the
-- same state it started from: no `read_all`, and `read_admin_trainer` from
-- 015_tighten_sidak_rls.sql on qa_temuan, profiler_peserta and
-- profiler_folders. Recreating `read_all` would reopen every finding and
-- participant row to any signed-in user, which the replayed schema never
-- allowed. On a local database, `supabase db reset --local` is the way back.
SELECT 1;
