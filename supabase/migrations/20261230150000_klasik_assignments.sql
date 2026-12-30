BEGIN;

-- The case package a trainer gives an official participant for KLASIK
-- verification: plans/markdown/klasik-penugasan.md. One per participant;
-- assigning again replaces it. Backend-only, like simulation_assignments, which
-- holds a copied configuration instead of a reference. Deleting the package or
-- the participant ends the assignment.
CREATE TABLE public.klasik_assignments (
  peserta_id uuid PRIMARY KEY REFERENCES public.profiler_peserta(id) ON DELETE CASCADE,
  package_id uuid NOT NULL REFERENCES public.klasik_packages(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX klasik_assignments_package_idx ON public.klasik_assignments (package_id);
CREATE INDEX klasik_assignments_assigned_by_idx ON public.klasik_assignments (assigned_by);

ALTER TABLE public.klasik_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klasik_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.klasik_assignments TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
