-- Move participants to another folder from a QA period on (plan:
-- plans/markdown/sidak-riwayat-tim.md, tahap 2). The former team is kept in
-- profiler_team_history up to the period before p_from_year/p_from_month.
-- Without a period the move corrects the folder for every period since the
-- last recorded change. Everyone moves, or nobody does.
create function public.move_profiler_peserta(
  p_peserta_ids uuid[],
  p_folder_id uuid,
  p_tim text,
  p_from_year integer,
  p_from_month integer,
  p_actor uuid
) returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  target record;
  person record;
  until_year integer;
  until_month integer;
  new_tim text;
  moved integer := 0;
begin
  perform app_internal.assert_service_role();

  select f.id, f.name, y.year into target
  from public.profiler_folders f
  left join public.profiler_years y on y.id = f.year_id
  where f.id = p_folder_id
  for share of f;
  if not found then raise exception 'folder_missing'; end if;

  if (p_from_year is null) <> (p_from_month is null)
     or p_from_month not between 1 and 12 then
    raise exception 'invalid_period';
  end if;
  if p_from_year is not null then
    if not exists (select from public.profiler_years where year >= p_from_year) then
      raise exception 'year_missing';
    end if;
    if target.year > p_from_year then raise exception 'folder_too_new'; end if;
    until_year := case when p_from_month = 1 then p_from_year - 1 else p_from_year end;
    until_month := case when p_from_month = 1 then 12 else p_from_month - 1 end;
  end if;

  for person in
    select p.id, p.tim, f.id as folder_id,
      -- First year in the current team: after the last recorded change, else
      -- the year of the folder or of joining, whichever is later.
      coalesce(
        (select h.last_year + h.last_month / 12 from public.profiler_team_history h
         where h.peserta_id = p.id
         order by h.last_year desc, h.last_month desc limit 1),
        greatest(y.year, extract(year from p.bergabung_date)::integer)
      ) as team_since
    from public.profiler_peserta p
    join public.profiler_folders f on f.name = p.batch_name
    left join public.profiler_years y on y.id = f.year_id
    where p.id = any(p_peserta_ids)
    order by p.id
    for update of p
  loop
    moved := moved + 1;
    new_tim := coalesce(nullif(trim(p_tim), ''), person.tim);

    if p_from_year is null then
      if target.year > person.team_since then raise exception 'folder_too_new'; end if;
    else
      -- A later change is already recorded: this one would rewrite it.
      if exists (
        select from public.profiler_team_history h
        where h.peserta_id = person.id
          and (h.last_year, h.last_month) > (until_year, until_month)
      ) then raise exception 'later_move'; end if;
      -- Same starting period again: a correction of that move. Otherwise the
      -- current team ends at the period before.
      if (person.folder_id, person.tim) is distinct from (target.id, new_tim) then
        insert into public.profiler_team_history
          (peserta_id, folder_id, tim, last_year, last_month, recorded_by)
        values (person.id, person.folder_id, person.tim, until_year, until_month, p_actor)
        on conflict (peserta_id, last_year, last_month) do nothing;
      end if;
    end if;

    update public.profiler_peserta
    set batch_name = target.name, tim = new_tim
    where id = person.id;

    -- Moving back to the former team from the same period undoes the move.
    delete from public.profiler_team_history h
    where h.peserta_id = person.id
      and h.folder_id = target.id
      and h.tim is not distinct from new_tim
      and not exists (
        select from public.profiler_team_history later
        where later.peserta_id = person.id
          and (later.last_year, later.last_month) > (h.last_year, h.last_month)
      );
  end loop;

  if moved <> cardinality(array(select distinct unnest(p_peserta_ids))) then
    raise exception 'peserta_missing';
  end if;
  return moved;
end;
$$;

revoke all on function public.move_profiler_peserta(uuid[], uuid, text, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.move_profiler_peserta(uuid[], uuid, text, integer, integer, uuid) to service_role;
