-- Rollback for 20261230130000_klasik_walkins.sql: every saved Walk-in and its
-- verification is lost. Empty and delete the private klasik-walkins bucket in
-- the dashboard first: the photos may show real people, and Supabase does not
-- allow deleting stored files with SQL. Revert the API and web before this.
BEGIN;

DROP TABLE IF EXISTS public.klasik_walkins;

NOTIFY pgrst, 'reload schema';
COMMIT;
