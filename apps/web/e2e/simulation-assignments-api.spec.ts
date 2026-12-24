import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Penugasan ke peserta resmi: backend NYATA in-process + Supabase lokal.
 * Kontrak: plans/markdown/penugasan-peserta-resmi.md.
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const batch = `penugasan-${ns}`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let trainer: Identity;
let linkedAgent: Identity;
let looseAgent: Identity;
let otherTrainer: Identity;
let budi: string;
let siti: string;

const scenario = (id: string, isActive: boolean) => ({
  id: `${ns}-${id}`,
  category: "E2E",
  title: `Skenario ${id} ${ns}`,
  description: "Skenario penugasan E2E.",
  isActive,
});
const TRAINER_SETTINGS = {
  ...structuredClone(DEFAULT_KETIK_SETTINGS),
  // Hanya "umum" yang aktif di akun trainer; "khusus" ditugaskan.
  scenarios: [
    ...DEFAULT_KETIK_SETTINGS.scenarios.map((item) => ({
      ...item,
      isActive: false,
    })),
    scenario("umum", true),
    scenario("khusus", false),
  ],
  simulationDuration: 7,
  identitySettings: {
    displayName: "Privat trainer",
    signatureName: "Privat",
    city: "Privat",
    phoneNumber: "080000001",
    nik: "",
    email: "",
  },
};
const TELEFUN = {
  scenarios: [
    {
      id: `${ns}-tel`,
      title: `Telepon ${ns}`,
      instruction: "Tanyakan status aduan.",
      isActive: false,
    },
  ],
  consumerTypes: [
    { id: "calm", name: "Tenang", gender: "random", description: "Tenang" },
  ],
  preferredConsumerTypeId: "random",
  maxCallDuration: 5,
  responsePacingMode: "realistic",
  telefunModelId: "gemini-3.1-flash-live-preview",
};

async function api(
  identity: Identity,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${identity.token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

const participant = (participantId: string) => ({
  type: "participant" as const,
  participantId,
});
const start = (identity: Identity, simulationSubject: unknown) =>
  api(identity, "/ketik/sessions", "POST", {
    requestId: randomUUID(),
    simulationSubject,
  });
const assignKetik = (participantIds: string[], scenarioIds: string[]) =>
  api(trainer, "/simulation-assignments/ketik", "PUT", {
    participantIds,
    scenarioIds,
  });

function newEmail(subject: string, extra: Record<string, unknown>) {
  return api(trainer, "/pdkt/session/create", "POST", {
    client_request_id: randomUUID(),
    scenarioDraft: {
      id: `${ns}-mail`,
      category: "Pinjaman",
      title: `Email ${ns}`,
      description: "Konsumen mengirim keluhan.",
      isActive: true,
      alwaysUseSampleEmail: true,
      sampleEmailTemplate: { subject, body: `Isi rahasia ${subject}` },
    },
    consumerTypeId: "calm",
    consumerTypeDraft: { id: "calm", name: "Tenang", description: "Tenang" },
    identity: {
      name: "Hendra",
      bodyName: "Hendra",
      city: "Bandung",
      email: `hendra-${ns}@mail.test`,
    },
    selectedModel: "gemini-3.8-flash",
    enableImageGeneration: false,
    ...extra,
  });
}

const reply = (mailboxId: string) => ({
  id: `reply-${randomUUID()}`,
  from: "ojk@kontak157.go.id",
  to: `hendra-${ns}@mail.test`,
  subject: `Re: ${mailboxId}`,
  body: "Terima kasih, kami periksa laporan Bapak.",
  timestamp: new Date().toISOString(),
  isAgent: true,
});

function direct(identity: Identity) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${identity.token}` } },
  });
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
  trainer = await createUserWithJwt(env, "trainer", `tugas-${ns}`);
  linkedAgent = await createUserWithJwt(env, "agent", `tugas-${ns}`);
  looseAgent = await createUserWithJwt(env, "agent", `tugas-lepas-${ns}`);

  otherTrainer = await createUserWithJwt(env, "trainer", `tugas-lain-${ns}`);

  const admin = createAdmin(env);
  const must = <T extends { error: unknown }>(result: T) => {
    if (result.error) throw result.error;
    return result;
  };
  must(await admin.from("profiler_folders").insert({ name: batch }));
  const { data } = must(
    await admin
      .from("profiler_peserta")
      .insert(
        ["Budi", "Siti"].map((nama) => ({
          nama: `${nama} ${ns}`,
          batch_name: batch,
          tim: "Tim E2E",
          jabatan: "Agent",
          akun_id: nama === "Budi" ? linkedAgent.userId : null,
        })),
      )
      .select("id,nama"),
  );
  budi = data!.find((row) => row.nama.startsWith("Budi"))!.id;
  siti = data!.find((row) => row.nama.startsWith("Siti"))!.id;
  must(
    await admin.from("user_settings").insert({
      user_id: trainer.userId,
      settings: { ketik: TRAINER_SETTINGS },
    }),
  );
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  const ids = [trainer, linkedAgent, looseAgent, otherTrainer]
    .filter(Boolean)
    .map((user) => user.userId);
  await admin.from("pdkt_history").delete().in("user_id", ids);
  await admin.from("pdkt_mailbox_items").delete().in("user_id", ids);
  await admin.from("profiler_peserta").delete().eq("batch_name", batch);
  await admin.from("profiler_folders").delete().eq("name", batch);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
});

test("hanya admin/trainer yang menugaskan, dan tabelnya tertutup untuk akun", async () => {
  for (const [path, method, body] of [
    ["/participants", "GET", undefined],
    ["/ketik", "GET", undefined],
    ["/ketik", "PUT", { participantIds: [budi], scenarioIds: ["x"] }],
    ["/ketik/remove", "POST", { participantIds: [budi] }],
  ] as const) {
    const denied = await api(
      linkedAgent,
      `/simulation-assignments${path}`,
      method,
      body,
    );
    expect(denied.status, `${method} ${path}`).toBe(403);
  }
  const table = await direct(trainer)
    .from("simulation_assignments")
    .select("peserta_id");
  expect(table.error?.code).toBe("42501");

  const people = await api(trainer, "/simulation-assignments/participants");
  expect(people.status).toBe(200);
  expect(people.body.data).toContainEqual({
    id: budi,
    nama: `Budi ${ns}`,
    tim: "Tim E2E",
    batch_name: batch,
  });
});

test("KETIK memakai skenario yang melekat ke peserta, bukan pengaturan akun", async () => {
  // Tanpa penugasan, akun trainer memakai pengaturannya sendiri.
  const before = await start(trainer, participant(budi));
  expect(before.status).toBe(200);
  expect(before.body.data.scenario.id).toBe(`${ns}-umum`);
  // Akun agen tanpa penugasan apa pun tetap ditolak.
  expect((await start(linkedAgent, { type: "self" })).status).toBe(409);

  expect((await assignKetik([budi], [`${ns}-khusus`])).status).toBe(200);
  const list = await api(trainer, "/simulation-assignments/ketik");
  expect(
    list.body.data.find(
      (row: { participantId: string }) => row.participantId === budi,
    ).scenarios,
  ).toEqual([{ id: `${ns}-khusus`, title: `Skenario khusus ${ns}` }]);

  const picked = await start(trainer, participant(budi));
  expect(picked.status).toBe(200);
  expect(picked.body.data.scenario.id).toBe(`${ns}-khusus`);
  expect(picked.body.data.config.simulationDuration).toBe(7);

  // Peserta lain dan "Diri sendiri" tidak terpengaruh.
  for (const subject of [participant(siti), { type: "self" }]) {
    const other = await start(trainer, subject);
    expect(other.body.data.scenario.id).toBe(`${ns}-umum`);
  }

  // Akun agen yang tertaut mendapat skenario yang sama tanpa identitas trainer.
  const own = await start(linkedAgent, { type: "self" });
  expect(own.status).toBe(200);
  expect(own.body.data.scenario.id).toBe(`${ns}-khusus`);
  expect(JSON.stringify(own.body)).not.toContain("Privat trainer");
  expect((await start(looseAgent, { type: "self" })).status).toBe(409);
});

test("status hanya memberi tahu siap atau belum, dan akun agen tidak bisa memeriksa orang lain", async () => {
  const path = "/simulation-assignments/ketik/status";
  const picked = await api(trainer, `${path}?participantId=${budi}`);
  expect(picked.body.data).toEqual({ assigned: true });
  const none = await api(trainer, `${path}?participantId=${siti}`);
  expect(none.body.data).toEqual({ assigned: false });
  expect((await api(trainer, path)).body.data).toEqual({ assigned: false });
  expect((await api(linkedAgent, path)).body.data).toEqual({ assigned: true });
  expect((await api(looseAgent, path)).body.data).toEqual({ assigned: false });
  expect((await api(linkedAgent, `${path}?participantId=${siti}`)).status).toBe(
    403,
  );
});

test("skenario atau peserta yang hilang menolak seluruh penugasan", async () => {
  const missingScenario = await assignKetik([siti], [`${ns}-hilang`]);
  expect(missingScenario.status).toBe(409);
  const missingPerson = await assignKetik(
    [siti, randomUUID()],
    [`${ns}-khusus`],
  );
  expect(missingPerson.status).toBe(404);
  expect(missingPerson.body.error.message).toContain("Muat ulang");
  const status = await api(
    trainer,
    `/simulation-assignments/ketik/status?participantId=${siti}`,
  );
  expect(status.body.data).toEqual({ assigned: false });
});

test("Telefun mengirim konfigurasi peserta dan bisa dilepas", async () => {
  const saved = await api(trainer, "/simulation-assignments/telefun", "PUT", {
    participantIds: [budi],
    configuration: TELEFUN,
  });
  expect(saved.status).toBe(200);
  const path = "/simulation-assignments/telefun/configuration";
  const picked = await api(trainer, `${path}?participantId=${budi}`);
  expect(picked.body.data).toMatchObject({
    maxCallDuration: 5,
    scenarios: [{ id: `${ns}-tel`, isActive: true }],
  });
  expect((await api(linkedAgent, path)).body.data.maxCallDuration).toBe(5);
  expect((await api(trainer, path)).body.data).toBeNull();
  expect((await api(linkedAgent, `${path}?participantId=${budi}`)).status).toBe(
    403,
  );

  await api(trainer, "/simulation-assignments/telefun/remove", "POST", {
    participantIds: [budi],
  });
  expect((await api(linkedAgent, path)).body.data).toBeNull();
  // Modul lain tidak ikut terlepas.
  const ketik = await api(linkedAgent, "/simulation-assignments/ketik/status");
  expect(ketik.body.data).toEqual({ assigned: true });
});

test("PDKT: email hanya terbuka untuk pesertanya", async () => {
  const subjects = {
    both: `Untuk berdua ${ns}`,
    siti: `Untuk Siti ${ns}`,
    none: `Tanpa peserta ${ns}`,
  };
  const both = await newEmail(subjects.both, { participantIds: [budi, siti] });
  expect(both.status).toBe(200);
  expect(both.body.data).toMatchObject({ createdCount: 2, failedNames: [] });
  const onlySiti = await newEmail(subjects.siti, {
    simulationSubject: participant(siti),
  });
  expect(onlySiti.status).toBe(200);
  const sitiMail: string = onlySiti.body.data.id;
  const shared = await newEmail(subjects.none, {});
  const sharedMail: string = shared.body.data.id;

  const seen = async (identity: Identity, query = "") =>
    (await api(identity, `/pdkt/mailbox${query}`)).body.data
      .map((row: { subject: string }) => row.subject)
      .filter((subject: string) => subject.includes(ns))
      .sort();

  // Perangkat trainer: "Diri sendiri" melihat semua, peserta hanya miliknya.
  expect(await seen(trainer)).toEqual(
    [subjects.none, subjects.both, subjects.both, subjects.siti].sort(),
  );
  expect(await seen(trainer, `?peserta=${budi}`)).toEqual([subjects.both]);

  const locked = await api(trainer, `/pdkt/mailbox/locked?peserta=${budi}`);
  expect(locked.status).toBe(200);
  expect(locked.body.data).toContainEqual({
    id: sitiMail,
    participantName: `Siti ${ns}`,
  });
  expect(locked.body.data).toContainEqual({
    id: sharedMail,
    participantName: null,
  });
  for (const secret of [subjects.siti, subjects.none, "Hendra", "Isi rahasia"])
    expect(JSON.stringify(locked.body)).not.toContain(secret);

  for (const id of [sitiMail, sharedMail]) {
    const detail = await api(trainer, `/pdkt/mailbox/${id}?peserta=${budi}`);
    expect(detail.status).toBe(404);
    const wrong = await api(trainer, "/pdkt/mailbox/reply", "POST", {
      mailboxId: id,
      reply: reply(id),
      timeTaken: 10,
      simulationSubject: participant(budi),
    });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.message).toBe("Email ini untuk peserta lain.");
  }

  // Akun agen sendiri dibatasi RLS, juga saat melewati API.
  expect(await seen(linkedAgent)).toEqual([subjects.both]);
  expect(await seen(looseAgent)).toEqual([subjects.none]);
  expect((await api(linkedAgent, `/pdkt/mailbox?peserta=${siti}`)).status).toBe(
    403,
  );
  const rows = await direct(linkedAgent)
    .from("pdkt_mailbox_items")
    .select("subject")
    .in("id", [sitiMail, sharedMail]);
  expect(rows.data).toEqual([]);
  for (const id of [sitiMail, sharedMail]) {
    const rpc = await direct(linkedAgent).rpc(
      "submit_pdkt_mailbox_reply_with_outcome",
      { p_mailbox_id: id, p_agent_reply: reply(id), p_time_taken: 10 },
    );
    expect(rpc.error?.code).toBe("42501");
  }

  // Email miliknya tetap bisa dibuka dan dibalas.
  const mine = (await api(linkedAgent, "/pdkt/mailbox")).body.data.find(
    (row: { subject: string }) => row.subject === subjects.both,
  ).id;
  expect((await api(linkedAgent, `/pdkt/mailbox/${mine}`)).status).toBe(200);
  const answered = await direct(linkedAgent).rpc(
    "submit_pdkt_mailbox_reply_with_outcome",
    { p_mailbox_id: mine, p_agent_reply: reply(mine), p_time_taken: 10 },
  );
  expect(answered.error).toBeNull();
});

test("izin pantau PDKT: akun QA membaca semua email, tetapi tidak menjawab milik peserta", async () => {
  const subject = `Dipantau ${ns}`;
  const created = await newEmail(subject, {
    simulationSubject: participant(siti),
  });
  expect(created.status).toBe(200);
  const mailId: string = created.body.data.id;
  const path = `/admin/users/${looseAgent.userId}`;
  const open = async () =>
    (await api(looseAgent, `/pdkt/mailbox/${mailId}`)).status;
  const setMonitor = (identity: Identity, enabled: boolean, userId?: string) =>
    api(
      identity,
      `/admin/users/${userId ?? looseAgent.userId}/pdkt-monitor`,
      "PUT",
      { enabled },
    );

  expect(await open()).toBe(404);
  expect((await api(trainer, path)).body.data.pdkt_monitor).toBe(false);
  // Akun tidak bisa memberi izin sendiri, lewat API maupun langsung.
  expect((await setMonitor(looseAgent, true)).status).toBe(403);
  const self = await direct(looseAgent)
    .from("pdkt_mailbox_monitors")
    .insert({ user_id: looseAgent.userId });
  expect(self.error?.code).toBe("42501");
  expect((await setMonitor(trainer, true, otherTrainer.userId)).status).toBe(
    400,
  );

  expect((await setMonitor(trainer, true)).status).toBe(200);
  expect((await setMonitor(trainer, true)).status).toBe(200);
  const detail = (await api(trainer, path)).body.data;
  expect(detail.pdkt_monitor).toBe(true);
  // Mengizinkan dua kali hanya tercatat sekali.
  expect(
    detail.history.filter((row: { action: string }) =>
      row.action.startsWith("Memberi izin pantau"),
    ),
  ).toHaveLength(1);

  const list = (await api(looseAgent, "/pdkt/mailbox")).body.data;
  const row = list.find((item: { id: string }) => item.id === mailId);
  expect(row.subject).toBe(subject);
  expect(row.permissions).toEqual({ can_delete: false, can_reply: false });
  const mail = await api(looseAgent, `/pdkt/mailbox/${mailId}`);
  expect(mail.status).toBe(200);
  expect(JSON.stringify(mail.body)).toContain(`Isi rahasia ${subject}`);

  const answer = await api(looseAgent, "/pdkt/mailbox/reply", "POST", {
    mailboxId: mailId,
    reply: reply(mailId),
    timeTaken: 10,
  });
  expect(answer.status).toBe(403);
  const removed = await api(looseAgent, `/pdkt/mailbox/${mailId}`, "DELETE");
  expect(removed.status).not.toBe(200);
  // Izin satu akun tidak membuka email untuk akun lain.
  expect((await api(linkedAgent, `/pdkt/mailbox/${mailId}`)).status).toBe(404);

  expect((await setMonitor(trainer, false)).status).toBe(200);
  expect(await open()).toBe(404);
});
