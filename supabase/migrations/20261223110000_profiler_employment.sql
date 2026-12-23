create table public.profiler_resignations (
 id uuid primary key default gen_random_uuid(),
 peserta_id uuid not null references public.profiler_peserta(id) on delete restrict,
 last_working_date date not null,
 resignation_note text check(length(resignation_note)<=500),
 resignation_recorded_by uuid not null,
 resignation_recorded_at timestamptz not null default clock_timestamp(),
 resumed_on date check(resumed_on>last_working_date),
 status text not null check(status in ('open','resumed','cancelled')),
 version integer not null,
 check ((status='resumed')=(resumed_on is not null)),
 unique(peserta_id,version)
);
create unique index profiler_one_open_exit on public.profiler_resignations(peserta_id) where status='open';
alter table public.profiler_resignations enable row level security;
revoke all on public.profiler_resignations from public,anon,authenticated,service_role;
grant select on public.profiler_resignations to service_role;

-- Each accepted action is an immutable audit event. Only the trigger writes the projection.
create table public.profiler_employment_events (
  peserta_id uuid not null references public.profiler_peserta(id) on delete restrict,
  action text not null check(action in ('schedule','change','cancel','resume','correct')),
  effective_date date,
  note text check(length(note)<=500),
  actor_id uuid not null,
  expected_version integer not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (peserta_id, expected_version)
);
alter table public.profiler_employment_events enable row level security;
revoke all on public.profiler_employment_events from public,anon,authenticated,service_role;
grant insert,select on public.profiler_employment_events to service_role;

create function app_internal.change_profiler_employment()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 p_id uuid := new.peserta_id;
 p_action text := new.action;
 p_date date := new.effective_date;
 p_note text := new.note;
 p_actor uuid := new.actor_id;
 p_version integer := new.expected_version;
 previous public.profiler_resignations;
 today date := (now() at time zone 'Asia/Jakarta')::date;
begin
 perform 1 from public.profiler_peserta where id=p_id for update;
 if not found then raise exception 'missing'; end if;
 select * into previous from public.profiler_resignations where peserta_id=p_id order by version desc limit 1;
 if coalesce(previous.version,0) is distinct from p_version then raise exception 'conflict'; end if;
 if p_action in ('schedule','change') then
   if p_date is null or exists(select from public.profiler_resignations where peserta_id=p_id and resumed_on>p_date) then raise exception 'invalid_date'; end if;
   -- Undated legacy rows stay in their QA period. A later whole period
   -- requires review before applying a retroactive departure.
   if exists (
     select from public.qa_temuan t
     join public.qa_periods q on q.id=t.period_id
     where t.peserta_id=p_id and (
       t.tanggal_layanan>p_date or
       (case when q.month=1 then make_date(q.year-1,12,16)
             else make_date(q.year,q.month,1) end)>p_date
     )
   ) then raise exception 'existing_audits'; end if;
 end if;
 if p_action='schedule' and previous.status is distinct from 'open' then
   insert into public.profiler_resignations(peserta_id,last_working_date,resignation_note,resignation_recorded_by,status,version)
   values(p_id,p_date,p_note,p_actor,'open',p_version+1);
   return new;
 end if;
 if previous.status is distinct from 'open' or not (
   (p_action in ('cancel','change') and previous.last_working_date>=today)
   or (p_action='correct' and previous.last_working_date<today and coalesce(trim(p_note),'')<>'')
   or (p_action='resume' and p_date is not null and p_date>previous.last_working_date and p_date<=today)
 ) then raise exception 'invalid_transition'; end if;
 update public.profiler_resignations set
   last_working_date=case when p_action='change' then p_date else last_working_date end,
   resumed_on=case when p_action='resume' then p_date end,
   status=case when p_action='resume' then 'resumed' when p_action='change' then 'open' else 'cancelled' end,
   version=version+1
 where id=previous.id and status='open' and version=p_version;
 if not found then raise exception 'conflict'; end if;
 return new;
end $$;
revoke all on function app_internal.change_profiler_employment() from public,anon,authenticated;
create trigger apply_employment_event before insert on public.profiler_employment_events
for each row execute function app_internal.change_profiler_employment();

create function app_internal.protect_profiler_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.qa_temuan where peserta_id=old.id) then raise exception 'existing_audits'; end if;
 return old;
end $$;
revoke all on function app_internal.protect_profiler_history() from public,anon,authenticated;
create trigger protect_profiler_history before delete on public.profiler_peserta for each row execute function app_internal.protect_profiler_history();

-- Serialize with resignation changes even when an import was previewed earlier.
create function app_internal.check_employment_date() returns trigger language plpgsql security definer set search_path='' as $$
declare
 period_start date;
 period_end date;
begin
 perform 1 from public.profiler_peserta where id=new.peserta_id for key share;
 if not exists(select from public.profiler_resignations where peserta_id=new.peserta_id and status<>'cancelled') then return new; end if;
 select case when month=1 then make_date(year-1,12,16) else make_date(year,month,1) end,
 case when month=12 then make_date(year,12,15) else (make_date(year,month,1)+interval '1 month - 1 day')::date end
 into period_start,period_end from public.qa_periods where id=new.period_id;
 if exists (
   select from public.profiler_resignations r
   where r.peserta_id=new.peserta_id and r.status<>'cancelled' and (
     daterange(r.last_working_date+1,r.resumed_on,'[)') @> daterange(period_start,period_end,'[]')
     or daterange(r.last_working_date+1,r.resumed_on,'[)') &&
        daterange(coalesce(new.tanggal_layanan,period_start),coalesce(new.tanggal_layanan,period_end),'[]')
   )
 ) then
   raise exception 'outside_employment';
 end if;
 return new;
end $$;
revoke all on function app_internal.check_employment_date() from public,anon,authenticated;
create trigger check_employment_date before insert or update of peserta_id,period_id,tanggal_layanan on public.qa_temuan for each row execute function app_internal.check_employment_date();
CREATE OR REPLACE FUNCTION public.get_profiler_folder_counts(p_accessible_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(batch_name text, peserta_count bigint)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
BEGIN
  PERFORM app_internal.assert_service_role();
  RETURN QUERY
  select
    pp.batch_name,
    count(*)::bigint as peserta_count
  from public.profiler_peserta pp
  where (p_accessible_ids is null
     or pp.id = any(p_accessible_ids)) and not exists (select from public.profiler_resignations r where r.peserta_id=pp.id and r.status='open' and r.last_working_date < (now() at time zone 'Asia/Jakarta')::date)
  group by pp.batch_name
  order by pp.batch_name;
END;
$function$;
