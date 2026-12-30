-- Rollback for 20261230150000_klasik_assignments.sql: every KLASIK package
-- assignment is lost; packages and practice history stay. Revert the API and
-- web first.
BEGIN;

DROP TABLE IF EXISTS public.klasik_assignments;

NOTIFY pgrst, 'reload schema';
COMMIT;
