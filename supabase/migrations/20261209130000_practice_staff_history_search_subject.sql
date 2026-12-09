-- Include the participant (subject_name) in the staff history search text,
-- matching the Monitoring search. Same columns and grants as 20261207071825.
create or replace view public.practice_staff_history
with (security_invoker = true) as
select s.id, s.module, s.user_id, s.scenario_title, s.occurred_at,
       s.actor_name, s.actor_role, s.subject_name, s.score, s.review_status, s.legacy,
       concat_ws(' ', s.scenario_title, s.actor_name, s.subject_name) as search_text
from public.monitoring_sessions s
join public.profiles p on p.id = s.user_id
where p.role in ('admin', 'trainer')
  and p.is_deleted is not true
  and (
    s.module <> 'telefun'
    or s.legacy
    or exists (
      select from public.telefun_history t
      where t.id = s.id and t.status in ('completed', 'failed')
    )
  );

revoke all on public.practice_staff_history from public, anon, authenticated;
grant select on public.practice_staff_history to service_role;
