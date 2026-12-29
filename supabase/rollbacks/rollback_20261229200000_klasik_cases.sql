-- Rollback for 20261229200000_klasik_cases.sql: drops both tables, so every
-- case and package is lost. The private klasik-documents bucket stays, because
-- Supabase does not allow deleting stored files with SQL: empty and delete it
-- in the dashboard. Revert the API and web first; they read these tables.
BEGIN;

DROP TABLE IF EXISTS public.klasik_packages;
DROP TABLE IF EXISTS public.klasik_cases;

NOTIFY pgrst, 'reload schema';
COMMIT;
