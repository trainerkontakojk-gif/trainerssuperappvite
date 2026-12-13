-- Only legacy databases have these helpers. Keep policy dependencies (OID),
-- grants, ownership and search_path. Never create a new RPC on clean replay.
DO $repair$
DECLARE
  target record;
  fn regprocedure;
  definition text;
  scope_call constant text := 'app_internal.get_leader_approved_scope_items(';
  new_prefix constant text := 'SELECT EXISTS (';
  old_prefix constant text := 'SELECT COALESCE(app_internal.active_profile_role() = ''leader'', false) AND EXISTS (';
BEGIN
  -- Returns to the preceding migration. Re-exposes checks without active-role guard.
  -- Only run together with rollback of 20261213160000, in the same transaction.

  FOR target IN
    SELECT * FROM (VALUES
      (1, 'leader_can_access_peserta(uuid,text)', 3),
      (2, 'leader_can_access_sidak_temuan(uuid,text)', 2),
      (3, 'leader_has_scope_value(text,text,text)', 1)
    ) AS targets(seq, signature, calls) ORDER BY seq
  LOOP
    fn := to_regprocedure('app_internal.' || target.signature);
    CONTINUE WHEN fn IS NULL;
    definition := pg_get_functiondef(fn);
    IF cardinality(string_to_array(definition, scope_call)) <> target.calls + 1
       OR cardinality(string_to_array(definition, old_prefix)) <> 2
       OR (target.seq = 2 AND strpos(definition, 'app_internal.leader_can_access_peserta(') = 0) THEN
      RAISE EXCEPTION 'Unexpected leader scope definition for %', fn;
    END IF;

    -- SIDAK also calls the first function by name, unlike OID-bound policies.
    IF target.seq = 2 THEN
      definition := replace(definition, 'app_internal.leader_can_access_peserta(', 'public.leader_can_access_peserta(');
    END IF;
    EXECUTE replace(definition, old_prefix, new_prefix);
    EXECUTE format('ALTER FUNCTION app_internal.%s SET SCHEMA public', target.signature);
  END LOOP;
END
$repair$;
