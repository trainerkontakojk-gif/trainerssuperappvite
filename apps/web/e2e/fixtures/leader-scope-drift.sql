-- Only in a rolled-back, disposable DB. Replay lacks the three production
-- functions and the leader branches of the two permissive SELECT policies.
SET LOCAL check_function_bodies = off;
CREATE FUNCTION public.leader_can_access_peserta(p_peserta_id uuid, p_module text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiler_peserta pp WHERE pp.id = p_peserta_id AND (
      EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), p_module) s
              WHERE s.field_name = 'peserta_id' AND s.field_value = pp.id::text)
      OR EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), p_module) s
                 WHERE s.field_name = 'batch_name' AND s.field_value = pp.batch_name)
      OR EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), p_module) s
                 WHERE s.field_name = 'tim' AND s.field_value = pp.tim)
    )
  );
$$;
CREATE FUNCTION public.leader_can_access_sidak_temuan(p_peserta_id uuid, p_service_type text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.leader_can_access_peserta(p_peserta_id, 'sidak') peserta_access
    WHERE peserta_access AND (
      p_service_type IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), 'sidak') s
                     WHERE s.field_name = 'service_type')
      OR EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), 'sidak') s
                 WHERE s.field_name = 'service_type' AND s.field_value = p_service_type)
    )
  );
$$;
CREATE FUNCTION public.leader_has_scope_value(p_module text, p_field_name text, p_field_value text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.get_leader_approved_scope_items(auth.uid(), p_module) s
                 WHERE s.field_name = p_field_name AND s.field_value = p_field_value);
$$;
SET LOCAL check_function_bodies = on;
REVOKE EXECUTE ON FUNCTION public.leader_can_access_peserta(uuid,text),
  public.leader_can_access_sidak_temuan(uuid,text), public.leader_has_scope_value(text,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leader_can_access_peserta(uuid,text),
  public.leader_can_access_sidak_temuan(uuid,text), public.leader_has_scope_value(text,text,text)
  TO authenticated, service_role;

CREATE POLICY e2e_leader ON public.profiler_peserta FOR SELECT TO authenticated
  USING (app_internal.active_profile_role() = 'leader' AND public.leader_can_access_peserta(id, 'ktp'));
CREATE POLICY e2e_leader ON public.qa_temuan FOR SELECT TO authenticated
  USING (app_internal.active_profile_role() = 'leader' AND public.leader_can_access_sidak_temuan(peserta_id, service_type));

CREATE TEMP VIEW leader_attributes AS
  SELECT oid, proowner, proacl, prosecdef, proconfig, provolatile FROM pg_proc
  WHERE pronamespace IN ('public'::regnamespace, 'app_internal'::regnamespace)
    AND proname IN ('leader_can_access_peserta','leader_can_access_sidak_temuan','leader_has_scope_value');
CREATE TEMP TABLE before_repair AS SELECT * FROM leader_attributes;

DO $$
DECLARE
  leader_id uuid := gen_random_uuid();
  agent_id uuid := gen_random_uuid();
  group_id uuid;
  req_id uuid;
  allowed uuid;
  denied uuid;
  period uuid;
  indicator uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,email,raw_user_meta_data)
    VALUES (leader_id,leader_id||'@local.test','{"full_name":"Leader"}'),
           (agent_id,agent_id||'@local.test','{"full_name":"Agent"}');
  UPDATE public.profiles SET status='active',role=CASE WHEN id=leader_id THEN 'leader' ELSE 'agent' END
    WHERE id IN (leader_id,agent_id);
  INSERT INTO public.profiler_folders(name) VALUES (leader_id::text);
  INSERT INTO public.profiler_peserta(batch_name,nama,tim,jabatan) VALUES (leader_id::text,'E2E allowed','Call','Agent') RETURNING id INTO allowed;
  INSERT INTO public.profiler_peserta(batch_name,nama,tim,jabatan) VALUES (leader_id::text,'E2E denied','Call','Agent') RETURNING id INTO denied;
  INSERT INTO public.qa_periods(month,year) SELECT m,y FROM generate_series(2050,2100) y,generate_series(1,12) m
    WHERE NOT EXISTS (SELECT 1 FROM public.qa_periods WHERE month=m AND year=y) LIMIT 1 RETURNING id INTO period;
  INSERT INTO public.qa_indicators(id,service_type,name,category,bobot,has_na)
    VALUES (indicator,'call',indicator::text,'non_critical',0.15,false);
  INSERT INTO public.qa_temuan(peserta_id,period_id,indicator_id,service_type,no_tiket,nilai)
    SELECT p,period,indicator,'call',p::text,3 FROM unnest(ARRAY[allowed,denied]) p;
  INSERT INTO public.access_groups(name) VALUES ('E2E '||leader_id) RETURNING id INTO group_id;
  INSERT INTO public.access_group_items(access_group_id,field_name,field_value)
    VALUES (group_id,'peserta_id',allowed::text),(group_id,'service_type','call');
  INSERT INTO public.leader_access_requests(leader_user_id,module,status) VALUES (leader_id,'all','approved') RETURNING id INTO req_id;
  INSERT INTO public.leader_access_request_groups(request_id,access_group_id) VALUES (req_id,group_id);
  PERFORM set_config('e2e.leader',leader_id::text,true), set_config('e2e.agent',agent_id::text,true),
          set_config('e2e.allowed',allowed::text,true), set_config('e2e.denied',denied::text,true);
END $$;
