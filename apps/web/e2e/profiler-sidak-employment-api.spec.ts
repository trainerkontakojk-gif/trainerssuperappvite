import { randomUUID } from "node:crypto";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

import { test, expect } from "@playwright/test";
import { readLoopbackEnv, runSql } from "./helpers/sidakRealBackend";
test("riwayat resign terisolasi dan aktivasi menjaga jeda kerja", () => {
  const env = readLoopbackEnv();
  expect(
    runSql(env, "select to_regclass('public.profiler_resignations')"),
  ).toBe("profiler_resignations");
  expect(
    runSql(
      env,
      `select has_table_privilege('anon','public.profiler_resignations','select'),has_table_privilege('authenticated','public.profiler_resignations','insert'),has_table_privilege('service_role','public.profiler_resignations','select')`,
    ),
  ).toBe("f|f|t");
  const id = randomUUID();
  const transition = (action: string, date: string, version: number) =>
    `insert into public.profiler_employment_events(peserta_id,action,effective_date,note,actor_id,expected_version) values ('${id}','${action}','${date}',null,'a1b2c3d4-e5f6-7890-abcd-ef1234567802',${version});`;
  expect(
    runSql(
      env,
      `begin;
insert into profiler_years(year,label) values (2026,'2026') on conflict(year) do nothing;
insert into profiler_folders(name,year_id) select 'Employment-${id}',id from profiler_years where year=2026;
insert into profiler_peserta(id,nama,batch_name,tim,jabatan,nomor_urut) values ('${id}','Agen ${id}','Employment-${id}','Call','Agent',91);
set local role service_role;
${transition("schedule", "2025-12-31", 0)}
${transition("resume", "2026-03-01", 1)}
select last_working_date,resumed_on,status,version from public.profiler_resignations where peserta_id='${id}'; rollback;`,
    ),
  ).toContain("2025-12-31|2026-03-01|resumed|2");
});

test("profil, laporan historis, periode parsial dan penolakan lintas masa kerja", async () => {
  test.slow();
  const env = readLoopbackEnv();
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  const app = (await import("../../api/src/app")).default;
  const id = randomUUID();
  const trainer = await createUserWithJwt(env, "trainer", id);
  const agent = await createUserWithJwt(env, "agent", id);
  const request = (path: string, body?: object, token = trainer.token) =>
    tnaApiRequest(app, "http://localhost/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const change = (body: object, token?: string) =>
    request("profiler/peserta/" + id + "/employment", body, token);
  const report = async () => {
    const res = await request("sidak/reports/management", {
      serviceType: "call",
      year: 2026,
      startMonth: 1,
      endMonth: 12,
      pesertaId: id,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const { data } = await res.json();
    return {
      agents: data.agents,
      monthly: data.monthly,
      teams: data.teams,
      coverage: data.coverage,
    };
  };
  const period = randomUUID();
  const january = randomUUID();
  const indicator = randomUUID();
  const fixtureYear = randomUUID();
  const folder = "Employment-" + id;
  try {
    runSql(
      env,
      `insert into qa_indicators(id,service_type,name,bobot) values ('${indicator}','call','Employment ${indicator}',0.1);
 insert into profiler_years(id,year,label) values ('${fixtureYear}',2026,'2026') on conflict(year) do nothing;
 insert into profiler_folders(name,year_id) select '${folder}',id from profiler_years where year=2026;
 insert into profiler_peserta(id,nama,batch_name,tim,jabatan,nomor_urut,akun_id) values ('${id}','Agen ${id}','${folder}','Call','Agent',91,'${agent.userId}');
 insert into qa_periods(id,year,month) values ('${period}',2026,12),('${january}',2027,1) on conflict do nothing;`,
    );
    const pid = runSql(
      env,
      "select id from qa_periods where year=2026 and month=12 limit 1",
    );
    runSql(
      env,
      `insert into qa_temuan(peserta_id,period_id,indicator_id,service_type,no_tiket,nilai,tahun,tanggal_layanan) select '${id}','${pid}',id,'call','${id}',2,2026,'2026-12-12' from qa_indicators where service_type='call' and is_active limit 1`,
    );
    const dashboard = async () => {
      const result = await request(
        "sidak/dashboard?service_type=call&year=2026&startMonth=1&endMonth=12",
      );
      expect(result.status).toBe(200);
      const { data } = await result.json();
      return { summary: data.summary, agents: data.topAgents };
    };
    const beforeDashboard = await dashboard();
    expect(
      beforeDashboard.agents.some((a: { agentId: string }) => a.agentId === id),
    ).toBe(true);
    const before = await report();
    expect(before.agents).toHaveLength(1);
    const schedule = { action: "schedule", version: 0, date: "2026-12-31" };
    expect((await change(schedule, agent.token)).status).toBe(403);
    const saved = await change(schedule);
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect((await change(schedule)).status).toBe(409);
    runSql(
      env,
      `update profiles set status='inactive' where id='${agent.userId}'`,
    );
    expect(await report()).toEqual(before);
    expect(await dashboard()).toEqual(beforeDashboard);
    const directory = await request("sidak/agents?year=2027");
    const record = (await directory.json()).data.agents.find(
      (a: { id: string }) => a.id === id,
    );
    expect(record.excludedMonths).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(record.partialPeriods).toEqual([
      runSql(env, "select id from qa_periods where year=2027 and month=1"),
    ]);
    // A participant with QA findings cannot be deleted, so the history stays.
    const removal = await tnaApiRequest(
      app,
      "http://localhost/api/v1/profiler/peserta/" + id,
      { method: "DELETE", headers: { Authorization: "Bearer " + trainer.token } },
    );
    expect(removal.ok).toBe(false);
    expect(await removal.text()).toContain("Tandai Resign");
    const jan = await request("sidak/reports/management", {
      serviceType: "call",
      year: 2027,
      startMonth: 1,
      endMonth: 1,
      pesertaId: id,
    });
    expect(jan.status, await jan.clone().text()).toBe(200);
    const data = (await jan.json()).data;
    expect(data.coverage.monthly[0].activeAgents).toBe(0);
    expect(data.coverage.agents[0].partialMonths).toEqual([1]);
    const janId = runSql(
      env,
      "select id from qa_periods where year=2027 and month=1 limit 1",
    );
    const perfect = (date?: string) =>
      request("sidak/temuan/perfect-session", {
        peserta_id: id,
        period_id: janId,
        service_type: "call",
        tanggal_layanan: date,
      });
    const missing = await perfect();
    expect(await missing.text()).toContain("Isi tanggal layanan");
    const late = await perfect("2027-01-01");
    expect(await late.text()).toContain("di luar masa kerja");
    const batch = {
      peserta_id: id,
      period_id: janId,
      service_type: "call",
      items: [
        {
          indicator_id: indicator,
          nilai: 2,
          no_tiket: "test-previous",
          tanggal_layanan: "2026-12-31",
        },
        {
          indicator_id: indicator,
          nilai: 1,
          no_tiket: "test-late",
          tanggal_layanan: "2027-01-01",
        },
      ],
    };
    for (const url of ["sidak/temuan/batch/preview", "sidak/temuan/batch"]) {
      const response = await request(url, batch);
      expect(await response.text()).toContain(
        "Baris 2 berada di luar masa kerja",
      );
    }
    expect(
      runSql(
        env,
        `select count(*) from qa_temuan where peserta_id='${id}' and period_id='${janId}'`,
      ),
    ).toBe("0");
    const allowed = await perfect("2026-12-31");
    expect(allowed.ok, await allowed.clone().text()).toBeTruthy();
    const yearSearch = await request(`profiler/peserta/batch/${folder}`);
    expect(
      (await yearSearch.json()).data.find((x: { id: string }) => x.id === id)
        .employment.lastWorkingDate,
    ).toBe("2026-12-31");
    const past =
      runSql(
        env,
        "select (now() at time zone 'Asia/Jakarta')::date > date '2026-12-31'",
      ) === "t";
    expect(
      (
        await change({
          action: past ? "correct" : "cancel",
          note: "Koreksi fixture",
          version: 1,
        })
      ).status,
    ).toBe(200);
    // Remove only the synthetic January input before checking an earlier effective exit.
    runSql(
      env,
      `delete from qa_temuan where peserta_id='${id}' and period_id='${janId}'`,
    );
    expect(
      (await change({ action: "schedule", date: "2026-12-15", version: 2 }))
        .status,
    ).toBe(200);
    expect(await report()).toEqual(before);
    expect(await dashboard()).toEqual(beforeDashboard);
    const yearId = runSql(
      env,
      `select year_id from profiler_folders where name='${folder}'`,
    );
    const listed = async (status: string) => {
      const response = await request(
        `profiler/peserta/search?q=&year_id=${yearId}&employment=${status}`,
      );
      expect(response.status, await response.clone().text()).toBe(200);
      return (await response.json()).data.items.map(
        (item: { id: string }) => item.id,
      );
    };
    expect(await listed("resigned")).toContain(id);
    // The default search hides people whose last working day has passed.
    const defaultSearch = await request(
      `profiler/peserta/search?q=${id}&year_id=${yearId}`,
    );
    expect(defaultSearch.status, await defaultSearch.clone().text()).toBe(200);
    expect((await defaultSearch.json()).data).toEqual({ items: [], total: 0 });
    const members = await request(`profiler/peserta?batch_name=${folder}`);
    expect(members.status, await members.clone().text()).toBe(200);
    expect(
      (await members.json()).data.items.map((x: { id: string }) => x.id),
    ).not.toContain(id);
    expect(
      (await change({ action: "resume", date: "2026-12-20", version: 3 }))
        .status,
    ).toBe(200);
    expect(await listed("resigned")).not.toContain(id);
    expect(await report()).toEqual(before);
  } finally {
    runSql(
      env,
      `delete from qa_temuan where peserta_id='${id}';delete from profiler_employment_events where peserta_id='${id}';delete from profiler_resignations where peserta_id='${id}';delete from profiler_peserta where id='${id}';delete from profiler_folders where name='${folder}';delete from profiler_years where id='${fixtureYear}';delete from qa_indicators where id='${indicator}';delete from qa_periods where id in ('${period}','${january}');`,
    );
    for (const u of [agent, trainer])
      await createAdmin(env).auth.admin.deleteUser(u.userId);
  }
});
