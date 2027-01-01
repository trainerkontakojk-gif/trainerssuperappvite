-- Former teams of a participant, per QA period (plan: plans/markdown/sidak-riwayat-tim.md).
-- `profiler_peserta.batch_name` / `tim` stay the latest team. A row here says:
-- "up to and including QA period last_year-last_month this person was in
-- folder_id". Without rows, every period belongs to the latest team.
create table public.profiler_team_history (
  id uuid primary key default gen_random_uuid(),
  peserta_id uuid not null references public.profiler_peserta(id) on delete cascade,
  folder_id uuid not null references public.profiler_folders(id) on delete restrict,
  tim text,
  last_year integer not null check (last_year between 2000 and 2100),
  last_month integer not null check (last_month between 1 and 12),
  recorded_by uuid,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (peserta_id, last_year, last_month)
);
create index idx_profiler_team_history_folder on public.profiler_team_history(folder_id);

-- Backend only. Writes arrive with the "Berlaku mulai" move (stage 2).
alter table public.profiler_team_history enable row level security;
revoke all on public.profiler_team_history from public, anon, authenticated, service_role;
grant select on public.profiler_team_history to service_role;
