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
  where p_accessible_ids is null
     or pp.id = any(p_accessible_ids)
  group by pp.batch_name
  order by pp.batch_name;
END;
$function$;
drop trigger check_employment_date on public.qa_temuan;
drop function app_internal.check_employment_date();
drop trigger protect_profiler_history on public.profiler_peserta;
drop function app_internal.protect_profiler_history();
drop table public.profiler_employment_events;
drop function app_internal.change_profiler_employment();
drop table public.profiler_resignations;
