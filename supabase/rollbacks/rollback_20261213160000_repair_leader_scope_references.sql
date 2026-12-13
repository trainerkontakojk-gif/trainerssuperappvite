-- These three SQL functions exist only on databases with the legacy leader
-- policies. Do not install new public RPCs on a clean replay.
DO $repair$
DECLARE
  previous_check text := current_setting('check_function_bodies');
  target record;
  fn regprocedure;
  definition text;
  old_call constant text := 'app_internal.get_leader_approved_scope_items(';
  new_call constant text := 'public.get_leader_approved_scope_items(';
BEGIN
  -- Restore the previous dangling references only for an explicit rollback.
  -- Leader reads will again fail with 42883 until the helper exists there.
  PERFORM set_config('check_function_bodies', 'off', true);

  FOR target IN
    SELECT * FROM (VALUES
      ('public.leader_can_access_peserta(uuid,text)', 3),
      ('public.leader_can_access_sidak_temuan(uuid,text)', 2),
      ('public.leader_has_scope_value(text,text,text)', 1)
    ) AS targets(signature, calls)
  LOOP
    fn := to_regprocedure(target.signature);
    CONTINUE WHEN fn IS NULL;
    definition := pg_get_functiondef(fn);
    CONTINUE WHEN strpos(definition, old_call) = 0
      AND cardinality(string_to_array(definition, new_call)) = target.calls + 1;
    IF cardinality(string_to_array(definition, old_call)) <> target.calls + 1
       OR strpos(definition, new_call) > 0 THEN
      RAISE EXCEPTION 'Unexpected leader scope definition for %', fn;
    END IF;
    -- CREATE OR REPLACE keeps ownership and ACLs. Preserve all other clauses.
    EXECUTE replace(definition, old_call, new_call);
  END LOOP;
  PERFORM set_config('check_function_bodies', previous_check, true);
END
$repair$;
