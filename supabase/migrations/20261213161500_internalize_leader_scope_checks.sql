-- Only legacy databases have these helpers. Keep policy dependencies (OID),
-- grants, ownership and search_path. Never create a new RPC on clean replay.
DO $repair$
DECLARE
  target record;
  fn regprocedure;
  definition text;
  scope_call constant text := 'app_internal.get_leader_approved_scope_items(';
  old_prefix constant text := 'SELECT EXISTS (';
  new_prefix constant text := 'SELECT COALESCE(app_internal.active_profile_role() = ''leader'', false) AND EXISTS (';
BEGIN
  IF to_regprocedure('app_internal.get_leader_approved_scope_items(uuid,text)') IS NULL
     OR to_regprocedure('app_internal.active_profile_role()') IS NULL
     OR has_schema_privilege('authenticated','app_internal','USAGE')
     OR has_schema_privilege('anon','app_internal','USAGE') THEN
    RAISE EXCEPTION 'Expected private leader scope helpers';
  END IF;

  FOR target IN
    SELECT * FROM (VALUES
      (1, 'leader_can_access_peserta(uuid,text)', 3),
      (2, 'leader_can_access_sidak_temuan(uuid,text)', 2),
      (3, 'leader_has_scope_value(text,text,text)', 1)
    ) AS targets(seq, signature, calls) ORDER BY seq
  LOOP
    fn := to_regprocedure('public.' || target.signature);
    CONTINUE WHEN fn IS NULL;
    definition := pg_get_functiondef(fn);
    IF cardinality(string_to_array(definition, scope_call)) <> target.calls + 1
       OR cardinality(string_to_array(definition, old_prefix)) <> 2
       OR (target.seq = 2 AND strpos(definition, 'public.leader_can_access_peserta(') = 0) THEN
      RAISE EXCEPTION 'Unexpected leader scope definition for %', fn;
    END IF;

    -- SIDAK also calls the first function by name, unlike OID-bound policies.
    IF target.seq = 2 THEN
      definition := replace(definition, 'public.leader_can_access_peserta(', 'app_internal.leader_can_access_peserta(');
    END IF;
    EXECUTE replace(definition, old_prefix, new_prefix);
    EXECUTE format('ALTER FUNCTION public.%s SET SCHEMA app_internal', target.signature);
  END LOOP;
END
$repair$;
