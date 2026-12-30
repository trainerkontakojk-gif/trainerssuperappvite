import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { personCase } from "./helpers/klasikCases";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Penugasan paket KLASIK ke peserta resmi: rute API nyata + Supabase lokal.
 * Kontrak: plans/markdown/klasik-penugasan.md.
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const batch = `klasik-${ns}`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let admin: Identity;
let agent: Identity;
let budi: string;
let siti: string;
let caseId: string;
let first: string;
let second: string;
/** Akun agen belum lolos rute selama uji coba, jadi aturannya diuji di sini. */
let assignments: typeof import("../../api/src/services/klasik/assignments");

async function api(
  identity: Identity,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await tnaApiRequest(
    app,
    `http://localhost/api/v1/klasik${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${identity.token}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  return { status: response.status, body: await response.json() };
}
const assign = (participantIds: string[], packageId: string) =>
  api(admin, "/assignments", "PUT", { participantIds, packageId });
const packageFor = async (participantId: string) =>
  (await api(admin, `/practice-package?participantId=${participantId}`)).body
    .data;
const mine = async () =>
  (await api(admin, "/assignments")).body.data.filter(
    ({ participantId }: { participantId: string }) =>
      [budi, siti].includes(participantId),
  );
async function newPackage(title: string): Promise<string> {
  const { status, body } = await api(admin, "/packages", "POST", {
    title: `${title} ${ns}`,
    caseIds: [caseId],
  });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.data.id;
}

test.beforeAll(async () => {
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
  admin = await createUserWithJwt(env, "admin", `klasik-tugas-${ns}`);
  agent = await createUserWithJwt(env, "agent", `klasik-tugas-${ns}`);
  const db = createAdmin(env);
  const folder = await db.from("profiler_folders").insert({ name: batch });
  if (folder.error) throw folder.error;
  const { data, error } = await db
    .from("profiler_peserta")
    .insert(
      ["Budi", "Siti"].map((nama) => ({
        nama: `${nama} ${ns}`,
        batch_name: batch,
        tim: "Tim E2E",
        jabatan: "Agent",
        akun_id: nama === "Budi" ? agent.userId : null,
      })),
    )
    .select("id,nama");
  if (error) throw error;
  budi = data.find((row) => row.nama.startsWith("Budi"))!.id;
  siti = data.find((row) => row.nama.startsWith("Siti"))!.id;
  app = (await import("../../api/src/app")).default as unknown as Hono;
  assignments = await import("../../api/src/services/klasik/assignments");
  const saved = await api(admin, "/cases", "POST", personCase());
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  caseId = saved.body.data.id;
  first = await newPackage("Pertama");
  second = await newPackage("Kedua");
});

test.afterAll(async () => {
  const db = createAdmin(env);
  await db.from("klasik_packages").delete().like("title", `%${ns}`);
  if (caseId) await db.from("klasik_cases").delete().eq("id", caseId);
  await db.from("profiler_peserta").delete().eq("batch_name", batch);
  await db.from("profiler_folders").delete().eq("name", batch);
  for (const identity of [admin, agent])
    if (identity) await db.auth.admin.deleteUser(identity.userId);
});

test("tabel tertutup untuk browser dan rutenya hanya untuk pengelola", async () => {
  expect(
    runSql(
      env,
      `SELECT count(*) FROM pg_class c
       CROSS JOIN (VALUES ('anon'), ('authenticated')) r(role)
       CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
       WHERE c.oid = 'public.klasik_assignments'::regclass
         AND (NOT c.relrowsecurity OR has_table_privilege(r.role, c.oid, p.priv))`,
    ),
  ).toBe("0");
  for (const [path, method, body] of [
    ["/assignments", "GET", undefined],
    ["/assignments", "PUT", { participantIds: [budi], packageId: first }],
    ["/assignments/remove", "POST", { participantIds: [budi] }],
  ] as const)
    expect((await api(agent, path, method, body)).status, path).toBe(403);
});

test("satu paket per peserta: ditugaskan, diganti, lalu dilepas", async () => {
  expect(await packageFor(budi)).toBeNull();
  expect((await assign([budi, siti], first)).status).toBe(200);
  expect(await packageFor(budi)).toEqual({
    id: first,
    title: `Pertama ${ns}`,
    caseCount: 1,
  });

  expect((await assign([budi], second)).status).toBe(200);
  const rows = await mine();
  expect(rows).toHaveLength(2);
  expect(rows).toContainEqual({
    participantId: budi,
    scenarios: [{ id: second, title: `Kedua ${ns}` }],
    assignedAt: expect.any(String),
  });

  const removed = await api(admin, "/assignments/remove", "POST", {
    participantIds: [budi],
  });
  expect(removed.status).toBe(200);
  expect(await packageFor(budi)).toBeNull();
  expect((await packageFor(siti)).id).toBe(first);
});

test("akun agen memakai penugasan pesertanya dan tidak bisa memeriksa orang lain", async () => {
  await assign([budi], second);
  const actor = { id: agent.userId, role: "agent" as const };
  expect((await assignments.practicePackage(actor, null))?.id).toBe(second);
  await expect(assignments.practicePackage(actor, siti)).rejects.toMatchObject({
    status: 403,
  });
  // "Diri sendiri" di akun admin mencoba paket pertama yang punya kasus aktif.
  const own = (await api(admin, "/practice-package")).body.data;
  expect(own.caseCount).toBeGreaterThan(0);
});

test("peserta atau paket yang hilang menolak seluruh penugasan", async () => {
  const before = await mine();
  const person = await assign([siti, randomUUID()], second);
  expect(person.status).toBe(404);
  expect(person.body.error.message).toContain("peserta");
  const pack = await assign([siti], randomUUID());
  expect(pack.status).toBe(404);
  expect(pack.body.error.message).toContain("Paket ini sudah dihapus");
  expect(await mine()).toEqual(before);
});

test("menghapus paket melepas penugasannya", async () => {
  expect((await api(admin, `/packages/${second}`, "DELETE")).status).toBe(200);
  expect(await packageFor(budi)).toBeNull();
  expect((await packageFor(siti)).id).toBe(first);
});
