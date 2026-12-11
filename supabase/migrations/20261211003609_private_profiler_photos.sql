BEGIN;

UPDATE storage.buckets SET public = false WHERE id = 'profiler-foto';

-- The API uploads and signs photos. This restrictive policy also neutralizes
-- older permissive policies on this bucket without affecting other buckets.
CREATE POLICY profiler_photos_backend_only ON storage.objects
AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id IS DISTINCT FROM 'profiler-foto')
WITH CHECK (bucket_id IS DISTINCT FROM 'profiler-foto');

COMMIT;
