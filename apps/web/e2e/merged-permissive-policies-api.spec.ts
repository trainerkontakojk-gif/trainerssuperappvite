import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

/**
 * Guard penggabungan policy permissive
 * (plans/markdown/merge-permissive-policies.md). Supabase lokal disposable.
 *
 * Supabase advisor (lint 0006 multiple_permissive_policies) melaporkan 98
 * kasus di prod: satu tabel punya dua policy permissive untuk peran dan aksi
 * yang sama, sehingga Postgres mengevaluasi keduanya per baris. Migration
 * 20261212073000 menggabungkannya menjadi satu policy per aksi tanpa
 * mengubah siapa boleh apa.
 *
 * Kontrak:
 * - di schema public tidak ada tabel dengan lebih dari satu policy
 *   permissive untuk peran (anon/authenticated) dan aksi yang sama;
 * - akses tetap sama: anon tidak melihat profil, hanya kegiatan trainer yang
 *   dipublikasi; agent hanya melihat dan mengubah profilnya sendiri, trainer
 *   melihat semua profil, hanya admin yang mengubah profil orang lain;
 *   leader hanya mengajukan dan melihat permintaan aksesnya sendiri, trainer
 *   dan admin mengelola semuanya; tabel SIDAK hanya ditulis trainer/admin.
 */

const env = readLoopbackEnv();
const ns = `merge-pol-${randomUUID().slice(0, 8)}`;
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;

const people = {} as Record<
  "agent" | "leaderA" | "leaderB" | "trainer" | "admin",
  Identity
>;
const seeded = {
  publishedActivityId: "",
  draftActivityId: "",
  accessGroupId: "",
};

function asUser(who: Identity | null) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    ...(who
      ? { global: { headers: { Authorization: `Bearer ${who.token}` } } }
      : {}),
  });
}

async function visibleIds(
  who: Identity | null,
  table: string,
  ids: string[],
): Promise<string[]> {
  const read = await asUser(who).from(table).select("id").in("id", ids);
  // anon has no table grant on some of these tables: a 42501 is "sees nothing".
  if (read.error?.code === "42501") return [];
  expect(read.error, table).toBeNull();
  return (read.data ?? []).map((row) => row.id as string).sort();
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  people.agent = await createUserWithJwt(env, "agent", `${ns}-agent`);
  people.leaderA = await createUserWithJwt(env, "leader", `${ns}-la`);
  people.leaderB = await createUserWithJwt(env, "leader", `${ns}-lb`);
  people.trainer = await createUserWithJwt(env, "trainer", `${ns}-trainer`);
  people.admin = await createUserWithJwt(env, "admin", `${ns}-admin`);

  const activity = (title: string, published: boolean) =>
    sqlOne(
      env,
      `INSERT INTO trainer_activities(year, program, kind, title, image_url, drive_url, is_published, created_by)
       VALUES (2099, 'sobat', 'foto', ${quoted(title)}, 'https://example.test/a.jpg',
               'https://drive.google.com/e2e', ${published}, ${quoted(people.trainer.userId)})
       RETURNING id;`,
    );
  seeded.publishedActivityId = activity(`Published ${ns}`, true);
  seeded.draftActivityId = activity(`Draft ${ns}`, false);
  seeded.accessGroupId = sqlOne(
    env,
    `INSERT INTO access_groups(name) VALUES (${quoted(`E2E ${ns}`)}) RETURNING id;`,
  );
});

test.afterAll(async () => {
  runSql(
    env,
    `DELETE FROM trainer_activities WHERE title IN (${quoted(`Published ${ns}`)}, ${quoted(`Draft ${ns}`)});
     DELETE FROM access_groups WHERE name = ${quoted(`E2E ${ns}`)};
     DELETE FROM profiler_folders WHERE name LIKE ${quoted(`E2E ${ns}%`)};`,
  );
  for (const who of Object.values(people)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(who.userId);
    expect(error).toBeNull();
  }
});

test("tiap tabel punya paling banyak satu policy permissive per peran dan aksi", () => {
  const duplicates = runSql(
    env,
    `SELECT coalesce(string_agg(format('%s %s %s: %s', tablename, role_name, action, names), E'\\n'), '')
     FROM (
       SELECT p.tablename, r.role_name, a.action,
         string_agg(p.policyname, ', ' ORDER BY p.policyname) AS names
       FROM pg_policies p
       CROSS JOIN LATERAL unnest(CASE WHEN p.cmd = 'ALL'
         THEN ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] ELSE ARRAY[p.cmd] END) AS a(action)
       CROSS JOIN LATERAL unnest(ARRAY['anon', 'authenticated']) AS r(role_name)
       WHERE p.schemaname = 'public' AND p.permissive = 'PERMISSIVE'
         AND (r.role_name::name = ANY (p.roles) OR 'public'::name = ANY (p.roles))
       GROUP BY p.tablename, r.role_name, a.action
       HAVING count(*) > 1
     ) d;`,
  );
  expect(duplicates).toBe("");
});

test("anon tidak melihat profil dan hanya melihat kegiatan trainer yang dipublikasi", async () => {
  expect(
    await visibleIds(null, "profiles", [
      people.agent.userId,
      people.admin.userId,
    ]),
  ).toEqual([]);
  expect(
    await visibleIds(null, "trainer_activities", [
      seeded.publishedActivityId,
      seeded.draftActivityId,
    ]),
  ).toEqual([seeded.publishedActivityId]);
});

test("profil: agent hanya diri sendiri, trainer melihat semua, hanya admin mengubah profil orang lain", async () => {
  const ids = [people.agent.userId, people.trainer.userId].sort();
  expect(await visibleIds(people.agent, "profiles", ids)).toEqual([
    people.agent.userId,
  ]);
  expect(await visibleIds(people.trainer, "profiles", ids)).toEqual(ids);
  expect(await visibleIds(people.admin, "profiles", ids)).toEqual(ids);

  const rename = async (who: Identity, target: string, name: string) => {
    const result = await asUser(who)
      .from("profiles")
      .update({ full_name: name })
      .eq("id", target)
      .select("id");
    expect(result.error).toBeNull();
    return (result.data ?? []).length;
  };
  expect(await rename(people.agent, people.agent.userId, `Agent ${ns}`)).toBe(
    1,
  );
  expect(
    await rename(people.agent, people.trainer.userId, `Hacked ${ns}`),
  ).toBe(0);
  expect(
    await rename(people.trainer, people.agent.userId, `Hacked ${ns}`),
  ).toBe(0);
  expect(await rename(people.admin, people.agent.userId, `Admin ${ns}`)).toBe(
    1,
  );
  expect(
    sqlOne(
      env,
      `SELECT full_name FROM profiles WHERE id=${quoted(people.agent.userId)};`,
    ),
  ).toBe(`Admin ${ns}`);
  expect(
    sqlOne(
      env,
      `SELECT full_name FROM profiles WHERE id=${quoted(people.trainer.userId)};`,
    ),
  ).toBe("E2E trainer");
});

test("kegiatan trainer: agent hanya yang dipublikasi, trainer melihat draf juga", async () => {
  const ids = [seeded.publishedActivityId, seeded.draftActivityId].sort();
  expect(await visibleIds(people.agent, "trainer_activities", ids)).toEqual([
    seeded.publishedActivityId,
  ]);
  expect(await visibleIds(people.trainer, "trainer_activities", ids)).toEqual(
    ids,
  );
});

test("permintaan akses leader: hanya milik sendiri, trainer dan admin mengelola", async () => {
  const leaderA = asUser(people.leaderA);
  const created = await leaderA
    .from("leader_access_requests")
    .insert({ leader_user_id: people.leaderA.userId, module: "ktp" })
    .select("id")
    .single();
  expect(created.error).toBeNull();
  const requestId = created.data!.id as string;

  // Not for someone else, not approved up front, not by a non-leader.
  const forOther = await leaderA
    .from("leader_access_requests")
    .insert({ leader_user_id: people.leaderB.userId, module: "ktp" });
  expect(forOther.error?.code).toBe("42501");
  const preApproved = await leaderA
    .from("leader_access_requests")
    .insert({
      leader_user_id: people.leaderA.userId,
      module: "sidak",
      status: "approved",
    });
  expect(preApproved.error?.code).toBe("42501");
  const byAgent = await asUser(people.agent)
    .from("leader_access_requests")
    .insert({ leader_user_id: people.agent.userId, module: "ktp" });
  expect(byAgent.error?.code).toBe("42501");

  expect(
    await visibleIds(people.leaderA, "leader_access_requests", [requestId]),
  ).toEqual([requestId]);
  expect(
    await visibleIds(people.leaderB, "leader_access_requests", [requestId]),
  ).toEqual([]);
  expect(
    await visibleIds(people.trainer, "leader_access_requests", [requestId]),
  ).toEqual([requestId]);

  // Group links: trainer adds, the requesting leader sees, nobody else does.
  const leaderLink = await leaderA
    .from("leader_access_request_groups")
    .insert({ request_id: requestId, access_group_id: seeded.accessGroupId });
  expect(leaderLink.error?.code).toBe("42501");
  const link = await asUser(people.trainer)
    .from("leader_access_request_groups")
    .insert({ request_id: requestId, access_group_id: seeded.accessGroupId })
    .select("id")
    .single();
  expect(link.error).toBeNull();
  const linkId = link.data!.id as string;
  expect(
    await visibleIds(people.leaderA, "leader_access_request_groups", [linkId]),
  ).toEqual([linkId]);
  expect(
    await visibleIds(people.leaderB, "leader_access_request_groups", [linkId]),
  ).toEqual([]);

  const approve = async (who: Identity) => {
    const result = await asUser(who)
      .from("leader_access_requests")
      .update({ status: "approved" })
      .eq("id", requestId)
      .select("id");
    expect(result.error).toBeNull();
    return (result.data ?? []).length;
  };
  expect(await approve(people.leaderA)).toBe(0);
  expect(await approve(people.trainer)).toBe(1);

  const remove = async (who: Identity) => {
    const result = await asUser(who)
      .from("leader_access_requests")
      .delete()
      .eq("id", requestId)
      .select("id");
    expect(result.error).toBeNull();
    return (result.data ?? []).length;
  };
  expect(await remove(people.leaderA)).toBe(0);
  expect(await remove(people.admin)).toBe(1);
});

test("tabel SIDAK hanya ditulis trainer dan admin", async () => {
  const agentRead = await asUser(people.agent)
    .from("qa_periods")
    .select("id")
    .limit(1);
  expect(agentRead.error).toBeNull();
  const agentWrite = await asUser(people.agent)
    .from("profiler_folders")
    .insert({ name: `E2E ${ns} agent` });
  expect(agentWrite.error?.code).toBe("42501");

  for (const role of ["trainer", "admin"] as const) {
    const db = asUser(people[role]);
    const created = await db
      .from("profiler_folders")
      .insert({ name: `E2E ${ns} ${role}` })
      .select("id")
      .single();
    expect(created.error, role).toBeNull();
    const id = created.data!.id as string;
    const renamed = await db
      .from("profiler_folders")
      .update({ name: `E2E ${ns} ${role} renamed` })
      .eq("id", id)
      .select("id");
    expect(renamed.error, role).toBeNull();
    expect(renamed.data, role).toHaveLength(1);
    const removed = await db
      .from("profiler_folders")
      .delete()
      .eq("id", id)
      .select("id");
    expect(removed.error, role).toBeNull();
    expect(removed.data, role).toHaveLength(1);
  }
});
