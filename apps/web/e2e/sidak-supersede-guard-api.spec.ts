import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  createAdmin,
  createRealSidakApp,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

// Router and database are real; all fixture rows and the temporary trigger are
// uniquely owned by this run. The helper fails closed on non-loopback URLs.
test.describe.configure({ mode: "serial" });
const env = readLoopbackEnv();
installLoopbackFetchGuard();
const run = randomUUID().replaceAll("-", "");
const period = randomUUID();
const versions = Array.from({ length: 4 }, () => randomUUID());
const trigger = `e2e_supersede_${run}`;
const q = (value: string) => `'${value.replaceAll("'", "''")}'`;
let trainerId = "";
let app: Awaited<ReturnType<typeof createRealSidakApp>>;

async function supersede(id: string, changeReason?: string) {
  return app.request(`/v1/sidak/rule-versions/${id}/supersede`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      changeReason === undefined ? {} : { change_reason: changeReason },
    ),
  });
}

function errorOf(res: { bodyText: string }) {
  const body = JSON.parse(res.bodyText) as {
    success: boolean;
    error?: { code?: string; message?: string };
  };
  return body.error ?? {};
}

const rowOf = (id: string) =>
  sqlOne(
    env,
    `SELECT status || '|' || coalesce(change_reason, '-') FROM qa_service_rule_versions WHERE id=${q(id)}`,
  );

test.beforeAll(async () => {
  const year = sqlOne(
    env,
    `SELECT y FROM generate_series(2000,2100) y WHERE NOT EXISTS (SELECT 1 FROM qa_periods WHERE year=y AND month=1) ORDER BY y LIMIT 1`,
  );
  const trainer = await createUserWithJwt(env, "trainer", run);
  trainerId = trainer.userId;
  app = await createRealSidakApp(env, {
    userId: trainer.userId,
    email: trainer.email,
    token: trainer.token,
    role: "trainer",
    fullName: "E2E trainer",
  });
  runSql(
    env,
    `
    INSERT INTO qa_periods(id,month,year) VALUES (${q(period)},1,${year});
    INSERT INTO qa_service_rule_versions(id,service_type,effective_period_id,status,version_number,created_by) VALUES
      (${q(versions[0]!)},'chat',${q(period)},'published',1,${q(trainerId)}),
      (${q(versions[1]!)},'call',${q(period)},'draft',1,${q(trainerId)}),
      (${q(versions[2]!)},'email',${q(period)},'published',1,${q(trainerId)}),
      (${q(versions[3]!)},'cso',${q(period)},'published',1,${q(trainerId)});
    CREATE FUNCTION public.${trigger}() RETURNS trigger LANGUAGE plpgsql AS $body$
    BEGIN
      IF NEW.id = ${q(versions[0]!)}::uuid AND NEW.status = 'superseded' THEN
        PERFORM pg_sleep(0.4);
      END IF;
      IF NEW.id = ${q(versions[3]!)}::uuid AND NEW.status = 'superseded' THEN
        RAISE EXCEPTION 'injected supersede failure';
      END IF;
      RETURN NEW;
    END $body$;
    CREATE TRIGGER ${trigger} BEFORE UPDATE ON public.qa_service_rule_versions FOR EACH ROW EXECUTE FUNCTION public.${trigger}();
  `,
  );
});

test.afterAll(async () => {
  runSql(
    env,
    `
    DROP TRIGGER IF EXISTS ${trigger} ON public.qa_service_rule_versions;
    DROP FUNCTION IF EXISTS public.${trigger}();
    DELETE FROM activity_logs WHERE user_id=${q(trainerId || randomUUID())};
    DELETE FROM qa_service_rule_versions WHERE id IN (${versions.map(q).join(",")});
    DELETE FROM qa_periods WHERE id=${q(period)};
  `,
  );
  if (trainerId) {
    const result = await createAdmin(env).auth.admin.deleteUser(trainerId);
    if (result.error) throw new Error("fixture auth cleanup failed");
  }
});

test("superseding the same version twice accepts only one transition", async () => {
  const results = await Promise.all([
    supersede(versions[0]!, "first"),
    supersede(versions[0]!, "second"),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = results.find((r) => r.status === 200)!;
  const loser = results.find((r) => r.status === 409)!;
  expect(await errorOf(loser)).toEqual({
    code: "CONFLICT",
    message: "Hanya versi published yang bisa di-supersede",
  });
  const winnerReason = (
    JSON.parse(winner.bodyText) as { data: { change_reason: string } }
  ).data.change_reason;
  // The losing request must not overwrite the winner's transition data.
  expect(rowOf(versions[0]!)).toBe(`superseded|${winnerReason}`);
});

test("a draft cannot be superseded", async () => {
  const res = await supersede(versions[1]!);
  expect(res.status).toBe(409);
  expect(await errorOf(res)).toEqual({
    code: "CONFLICT",
    message: "Hanya versi published yang bisa di-supersede",
  });
  expect(rowOf(versions[1]!)).toBe("draft|-");
});

test("superseding an unknown version answers not found", async () => {
  const res = await supersede(randomUUID());
  expect(res.status).toBe(404);
  expect(await errorOf(res)).toEqual({
    code: "NOT_FOUND",
    message: "Versi aturan tidak ditemukan",
  });
});

test("a database failure reaches the client as a generic message", async () => {
  const res = await supersede(versions[3]!);
  expect(res.status).toBe(500);
  expect(await errorOf(res)).toEqual({
    code: "INTERNAL_ERROR",
    message: "Gagal menonaktifkan versi aturan. Coba lagi beberapa saat lagi.",
  });
  expect(rowOf(versions[3]!)).toBe("published|-");
});

test("a published version is superseded once", async () => {
  const res = await supersede(versions[2]!, "E2E reason");
  expect(res.status).toBe(200);
  expect(
    sqlOne(
      env,
      `SELECT status || '|' || change_reason || '|' || superseded_by::text || '|' || (superseded_at IS NOT NULL)::text FROM qa_service_rule_versions WHERE id=${q(versions[2]!)}`,
    ),
  ).toBe(`superseded|E2E reason|${trainerId}|true`);
});
