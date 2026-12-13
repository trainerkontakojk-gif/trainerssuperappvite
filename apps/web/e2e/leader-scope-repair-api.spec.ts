import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { readLoopbackEnv } from "./helpers/sidakRealBackend";

const read = (file: string) =>
  readFileSync(new URL(file, import.meta.url), "utf8");
const migration =
  "../../../supabase/migrations/20261213160000_repair_leader_scope_references.sql";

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
    SELECT (SELECT role FROM public.profiles WHERE id = auth.uid()),
      EXISTS (SELECT 1 FROM public.profiler_peserta WHERE id=a),
      EXISTS (SELECT 1 FROM public.profiler_peserta WHERE id=d),
      EXISTS (SELECT 1 FROM public.qa_temuan WHERE peserta_id=a),
      EXISTS (SELECT 1 FROM public.qa_temuan WHERE peserta_id=d),
      public.leader_has_scope_value('sidak','service_type','call'),
      public.leader_can_access_sidak_temuan(a,'email')
    FROM ids;
    RESET ROLE;`;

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
      ${probe("leader")}
      ${probe("agent")}
      SELECT count(*) FROM (TABLE before_repair EXCEPT TABLE leader_attributes) changed;
      ROLLBACK;`,
    },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split("\n")).toEqual([
    "leader|t|f|t|f|t|f",
    "agent|f|f|f|f|f|f",
    "0",
  ]);
});
