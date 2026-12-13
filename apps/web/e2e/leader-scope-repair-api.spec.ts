import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { readLoopbackEnv } from "./helpers/sidakRealBackend";

const read = (file: string) =>
  readFileSync(new URL(file, import.meta.url), "utf8");
const migration =
  "../../../supabase/migrations/20261213160000_repair_leader_scope_references.sql";

const internalize =
  "../../../supabase/migrations/20261213161500_internalize_leader_scope_checks.sql";

test("leader reads only approved participants and findings after schema move", () => {
  if (!process.env.E2E_SUPABASE_WORKDIR)
    throw new Error("Disposable stack required");
  const env = readLoopbackEnv();
  const probe = (role: "leader" | "agent") => `
    DO $$ BEGIN
      PERFORM set_config('request.jwt.claims', json_build_object(
        'sub',current_setting('e2e.${role}'),'role','authenticated')::text,true);
    END $$;
    SET LOCAL ROLE authenticated;
    WITH ids AS (SELECT current_setting('e2e.allowed')::uuid AS a, current_setting('e2e.denied')::uuid AS d)
    SELECT current_user,
      EXISTS (SELECT 1 FROM public.profiler_peserta WHERE id=a),
      EXISTS (SELECT 1 FROM public.profiler_peserta WHERE id=d),
      EXISTS (SELECT 1 FROM public.qa_temuan WHERE peserta_id=a),
      EXISTS (SELECT 1 FROM public.qa_temuan WHERE peserta_id=d)
    FROM ids;
    RESET ROLE;
    -- Reuse the JWT as owner to exercise even the now-private entry points.
    SELECT app_internal.leader_has_scope_value('sidak','service_type','call'),
      app_internal.leader_can_access_peserta(a,'ktp'),
      app_internal.leader_can_access_sidak_temuan(a,'call'),
      app_internal.leader_can_access_sidak_temuan(a,'email')
    FROM (SELECT current_setting('e2e.allowed')::uuid AS a) ids;`;

  // Never include a connection URL in assertion errors. All DDL and fixtures
  // disappear on rollback, including on an early psql exit.
  const result = spawnSync(
    "psql",
    [env.dbUrl, "-XqAt", "-v", "ON_ERROR_STOP=1"],
    {
      encoding: "utf8",
      input: `BEGIN;
      SET LOCAL lock_timeout = '5s';
      ${read("./fixtures/leader-scope-drift.sql")}
      ${read(migration)}
      ${read(internalize)}
      ${read(migration)}
      ${read(internalize)}
      SELECT count(*), count(*) FILTER (WHERE pronamespace='app_internal'::regnamespace)
        FROM pg_proc WHERE proname IN ('leader_can_access_peserta',
          'leader_can_access_sidak_temuan','leader_has_scope_value');
      SELECT has_schema_privilege('anon','app_internal','USAGE'),
             has_schema_privilege('authenticated','app_internal','USAGE');
      ${probe("leader")}
      ${probe("agent")}
      UPDATE public.profiles SET status='inactive' WHERE id=current_setting('e2e.leader')::uuid;
      ${probe("leader")}
      UPDATE public.profiles SET status='active',role='agent' WHERE id=current_setting('e2e.leader')::uuid;
      ${probe("leader")}
      SELECT EXISTS (SELECT FROM app_internal.get_leader_approved_scope_items(auth.uid(),'sidak')
        WHERE field_name='peserta_id' AND field_value=current_setting('e2e.allowed'));
      SELECT count(*) FROM (TABLE before_repair EXCEPT TABLE leader_attributes) changed;
      ROLLBACK;`,
    },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split("\n")).toEqual([
    "3|3",
    "f|f",
    "authenticated|t|f|t|f",
    "t|t|t|f",
    "authenticated|f|f|f|f",
    "f|f|f|f",
    "authenticated|f|f|f|f",
    "f|f|f|f",
    "authenticated|f|f|f|f",
    "f|f|f|f",
    "t",
    "0",
  ]);
});
