BEGIN;

DROP POLICY IF EXISTS profiler_photos_backend_only ON storage.objects;
UPDATE storage.buckets SET public = true WHERE id = 'profiler-foto';

COMMIT;
