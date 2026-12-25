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
 * Ruang nonton live: backend NYATA in-process + Supabase lokal.
 * Kontrak: plans/markdown/ruang-nonton-live.md.
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const batch = `nonton-${ns}`;
const IMAGE = "https://example.test/bukti.png";
const SECRET_IMAGE = "https://example.test/belum-dikirim.png";
const HELD = `Balasan tertahan ${ns}`;
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
type Peserta = {
  id: string;
  name: string;
  state: string;
  turn: string | null;
  messages: { sender: string; text: string }[];
  attachments: { index: number; src: string }[];
};
let app: Hono;
let trainer: Identity;
let otherTrainer: Identity;
let budiAgent: Identity;
let viewer: Identity;
let budi: string;
let siti: string;
const rooms: string[] = [];

const scenario = (id: string, isActive: boolean) => ({
  id: `${ns}-${id}`,
  category: "E2E",
  title: `Skenario ${id} ${ns}`,
  description: "Skenario ruang nonton E2E.",
  isActive,
  ...(id === "ruang" ? { images: [IMAGE, SECRET_IMAGE] } : {}),
});

async function request(
  path: string,
  init: {
    token?: string;
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const response = await tnaApiRequest(app, `http://localhost/api${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      "Content-Type": "application/json",
      ...init.headers,
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  return { status: response.status, body: await response.json() };
}
const api = (
  identity: Identity,
  path: string,
  method = "GET",
  body?: unknown,
  headers?: Record<string, string>,
) => request(`/v1${path}`, { token: identity.token, method, body, headers });

/** KETIK: semua peserta memakai skenario "ruang", kecuali disebut lain. */
async function createRoom({
  participantIds = [budi, siti],
  scenarioIds = {},
  ...extra
}: {
  participantIds?: string[];
  scenarioIds?: Record<string, string | null>;
} & Record<string, unknown> = {}) {
  const created = await api(trainer, "/live-rooms", "POST", {
    name: `Ruang ${ns}`,
    module: "ketik",
    ...(extra.module === "pdkt"
      ? { participantIds }
      : {
          participants: participantIds.map((id) => ({
            id,
            scenarioId: id in scenarioIds ? scenarioIds[id] : `${ns}-ruang`,
          })),
        }),
    entry: "terbuka",
    guestLink: false,
    maskNames: true,
    ...extra,
  });
  if (created.status === 200) rooms.push(created.body.data.id);
  return created;
}
const control = async (id: string) =>
  (await api(trainer, `/live-rooms/${id}/control`)).body.data;
const change = (id: string, action: string, identity = trainer) =>
  api(identity, `/live-rooms/${id}/status`, "POST", { action });
const watch = (id: string, identity = viewer, code?: string, version = "") =>
  api(
    identity,
    `/live-rooms/${id}/watch${version ? `?versi=${version}` : ""}`,
    "GET",
    undefined,
    code ? { "x-room-code": code } : {},
  );
const guest = (token: string, guestId = randomUUID()) =>
  request("/public/live-rooms/watch", {
    headers: { "x-guest-token": token, "x-guest-id": guestId },
  });
const start = (identity: Identity, simulationSubject: unknown) =>
  api(identity, "/ketik/sessions", "POST", {
    requestId: randomUUID(),
    simulationSubject,
  });
const participant = (participantId: string) => ({
  type: "participant" as const,
  participantId,
});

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
  trainer = await createUserWithJwt(env, "trainer", `nonton-${ns}`);
  otherTrainer = await createUserWithJwt(env, "trainer", `nonton-lain-${ns}`);
  budiAgent = await createUserWithJwt(env, "agent", `nonton-budi-${ns}`);
  viewer = await createUserWithJwt(env, "agent", `nonton-tamu-${ns}`);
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
        ["Budi", "Siti", "Penonton"].map((nama) => ({
          nama: `${nama} ${ns}`,
          batch_name: batch,
          tim: "Tim E2E",
          jabatan: "Agent",
          akun_id:
            nama === "Budi"
              ? budiAgent.userId
              : nama === "Penonton"
                ? viewer.userId
                : null,
        })),
      )
      .select("id,nama"),
  );
  budi = data!.find((row) => row.nama.startsWith("Budi"))!.id;
  siti = data!.find((row) => row.nama.startsWith("Siti"))!.id;
  must(
    await admin.from("user_settings").insert({
      user_id: trainer.userId,
      settings: {
        ketik: {
          ...structuredClone(DEFAULT_KETIK_SETTINGS),
          // Skenario bawaan selalu ikut termuat; matikan supaya hasilnya pasti.
          scenarios: [
            ...DEFAULT_KETIK_SETTINGS.scenarios.map((item) => ({
              ...item,
              isActive: false,
            })),
            scenario("umum", true),
            scenario("ruang", false),
            scenario("tugas", false),
          ],
          simulationDuration: 7,
        },
      },
    }),
  );
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  await admin.from("live_rooms").delete().in("id", rooms);
  await admin.from("pdkt_mailbox_items").delete().eq("user_id", trainer.userId);
  await admin.from("profiler_peserta").delete().eq("batch_name", batch);
  await admin.from("profiler_folders").delete().eq("name", batch);
  for (const user of [trainer, otherTrainer, budiAgent, viewer].filter(Boolean))
    await admin.auth.admin.deleteUser(user.userId);
});

test("hanya admin/trainer yang membuat ruang, dan tabelnya tertutup untuk akun", async () => {
  const denied = await api(viewer, "/live-rooms", "POST", {});
  expect(denied.status).toBe(403);
  const direct = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${trainer.token}` } },
  });
  for (const table of ["live_rooms", "live_room_participants"])
    expect((await direct.from(table).select("*")).error?.code).toBe("42501");
  const rpc = await direct.rpc("create_live_room", {
    p_created_by: trainer.userId,
    p_name: "x",
    p_scenario_title: "x",
    p_configuration: {},
    p_entry: "terbuka",
    p_code: null,
    p_guest_token: null,
    p_mask_names: true,
    p_peserta: [budi],
  });
  expect(rpc.error?.code).toBe("42501");

  const missing = await createRoom({ participantIds: [randomUUID()] });
  expect(missing.status).toBe(404);
  const noScenario = await createRoom({ scenarioIds: { [siti]: "hilang" } });
  expect(noScenario.status).toBe(409);
  expect((await createRoom({ participantIds: [] })).status).toBe(400);
});

test("simulasi pertama peserta masuk ke ruang, dan tampil hanya setelah siaran dimulai", async () => {
  // Akun agen tanpa penugasan belum bisa mulai; ruang membawa skenarionya.
  expect((await start(budiAgent, { type: "self" })).status).toBe(409);
  const created = await createRoom({ guestLink: true });
  expect(created.status).toBe(200);
  const id: string = created.body.data.id;
  const status = await api(budiAgent, "/simulation-assignments/ketik/status");
  expect(status.body.data).toEqual({ assigned: true });
  // Satu peserta tidak bisa berada di dua ruang terbuka.
  expect((await createRoom({ participantIds: [siti] })).status).toBe(409);

  const first = await start(budiAgent, { type: "self" });
  expect(first.status).toBe(200);
  expect(first.body.data.scenario.id).toBe(`${ns}-ruang`);
  expect(first.body.data.config.simulationDuration).toBe(7);
  const onDevice = await start(trainer, participant(siti));
  expect(onDevice.body.data.scenario.id).toBe(`${ns}-ruang`);
  // Simulasi kedua Siti tidak lagi memakai ruang.
  const second = await start(trainer, participant(siti));
  expect(second.body.data.scenario.id).toBe(`${ns}-umum`);

  const session: string = first.body.data.id;
  const sent = await api(
    budiAgent,
    `/ketik/sessions/${session}/messages`,
    "POST",
    {
      requestId: randomUUID(),
      expectedAgentVersion: 0,
      text: `Selamat pagi ${ns}`,
    },
  );
  expect(sent.status).toBe(200);

  const before = await control(id);
  expect(before.view.status).toBe("persiapan");
  expect(before.view.participants.map((p: Peserta) => p.state)).toEqual([
    "berlangsung",
    "berlangsung",
  ]);
  const waiting = await watch(id);
  expect(waiting.status).toBe(200);
  expect(waiting.body.data.view).toMatchObject({
    status: "persiapan",
    participants: [],
  });
  expect((await guest(before.guestToken)).body.data.view.participants).toEqual(
    [],
  );
  expect(JSON.stringify(waiting.body)).not.toContain("Selamat pagi");

  // Balasan konsumen yang masih ditahan dan lampiran yang belum terkirim.
  const admin = createAdmin(env);
  const held = await admin.from("ketik_session_responses").insert({
    session_id: session,
    request_id: randomUUID(),
    status: "held",
    context_agent_version: 1,
    held_messages: [
      {
        id: randomUUID(),
        sender: "consumer",
        text: HELD,
        timestamp: new Date().toISOString(),
      },
    ],
    typing_chars: 10,
    closing: false,
  });
  expect(held.error).toBeNull();

  expect((await change(id, "mulai", otherTrainer)).status).toBe(403);
  expect((await change(id, "mulai")).status).toBe(200);
  expect((await change(id, "mulai")).status).toBe(409);

  const live = await watch(id);
  const people: Peserta[] = live.body.data.view.participants;
  expect(people.map((p) => p.name)).toEqual([`Budi ${ns}`, `Siti ${ns}`]);
  expect(people[0].turn).toBe("konsumen");
  expect(people[0].messages.map((m) => m.text)).toEqual([`Selamat pagi ${ns}`]);
  for (const audience of [live.body, await control(id)])
    for (const secret of [HELD, SECRET_IMAGE])
      expect(JSON.stringify(audience)).not.toContain(secret);

  // Tidak ada perubahan: isi tidak dikirim ulang.
  const same = await watch(id, viewer, undefined, live.body.data.version);
  expect(same.body.data.view).toBeNull();
  expect(same.body.data.version).toBe(live.body.data.version);

  // Peserta di ruang itu belum boleh menonton lawannya.
  const own = await watch(id, budiAgent);
  expect(own.status).toBe(403);
  expect(own.body.error.code).toBe("LIVE_ROOM_OWN_TURN");
  const finished = await api(
    budiAgent,
    `/ketik/sessions/${session}/finish`,
    "POST",
    {},
  );
  expect(finished.status).toBe(200);
  await expect.poll(async () => (await watch(id, budiAgent)).status).toBe(200);
  const after = await watch(id);
  expect(after.body.data.view.participants[0]).toMatchObject({
    state: "selesai",
    turn: null,
    messages: [{ text: `Selamat pagi ${ns}` }],
  });
  const viewers = (await control(id)).viewers;
  expect(viewers).toContainEqual({ group: batch, count: 2 });
});

test("tamu hanya melihat yang dipasang trainer, namanya disamarkan, dan tautannya mati", async () => {
  const id = rooms.at(-1)!;
  const token: string = (await control(id)).guestToken;
  expect((await guest("x".repeat(32))).status).toBe(404);

  const first = await guest(token);
  expect(first.status).toBe(200);
  expect(first.body.data.view.participants).toMatchObject([
    { id: "peserta-1", name: "Peserta 1" },
  ]);
  const leaked = JSON.stringify(first.body);
  for (const secret of [budi, siti, `Budi ${ns}`, `Siti ${ns}`])
    expect(leaked).not.toContain(secret);

  const stage = (participantIds: string[]) =>
    api(trainer, `/live-rooms/${id}/stage`, "PUT", { participantIds });
  expect((await stage([randomUUID()])).status).toBe(404);
  expect((await stage([siti])).status).toBe(200);
  expect(
    (await guest(token)).body.data.view.participants.map((p: Peserta) => p.id),
  ).toEqual(["peserta-2"]);
  // Memilih layar tidak melepas simulasi yang sudah masuk.
  expect((await control(id)).view.participants[0].state).toBe("selesai");

  expect(
    (await api(trainer, `/live-rooms/${id}/guest-link`, "POST")).status,
  ).toBe(200);
  expect((await guest(token)).status).toBe(404);
  const renewed: string = (await control(id)).guestToken;
  expect(renewed).not.toBe(token);
  expect((await guest(renewed)).status).toBe(200);

  expect((await change(id, "tutup")).status).toBe(200);
  expect((await guest(renewed)).status).toBe(404);
  expect((await watch(id)).body.data.view).toMatchObject({
    status: "ditutup",
    participants: [],
  });
  const closed = await control(id);
  expect([closed.guestToken, closed.code]).toEqual([null, null]);
  expect((await change(id, "mulai")).status).toBe(409);
  expect(
    (await api(trainer, `/live-rooms/${id}/guest-link`, "POST")).status,
  ).toBe(404);
});

test("lampiran tampil hanya setelah konsumen mengirimnya", async () => {
  const id: string = (await createRoom({ participantIds: [siti] })).body.data
    .id;
  const session = (await start(trainer, participant(siti))).body.data.id;
  await change(id, "mulai");
  const admin = createAdmin(env);
  const update = await admin
    .from("ketik_sessions")
    .update({
      messages: [
        {
          id: randomUUID(),
          sender: "consumer",
          text: "Ini buktinya [SEND_IMAGE: 0]",
          timestamp: new Date().toISOString(),
        },
      ],
    })
    .eq("id", session);
  expect(update.error).toBeNull();
  await expect
    .poll(
      async () => (await watch(id)).body.data.view.participants[0].attachments,
    )
    .toMatchObject([{ index: 0, src: IMAGE }]);
  expect(JSON.stringify((await watch(id)).body)).not.toContain(SECRET_IMAGE);
  await change(id, "tutup");
});

test("tiap peserta punya skenarionya sendiri, dan Penugasan tidak berubah", async () => {
  // Belum punya Penugasan, jadi tidak bisa "Sesuai Penugasan".
  const none = await createRoom({ scenarioIds: { [budi]: null } });
  expect(none.status).toBe(409);
  expect(none.body.error.code).toBe("LIVE_ROOM_ASSIGNMENT_MISSING");

  const assign = (scenarioId: string) =>
    api(trainer, "/simulation-assignments/ketik", "PUT", {
      participantIds: [budi, siti],
      scenarioIds: [scenarioId],
    });
  expect((await assign(`${ns}-tugas`)).status).toBe(200);
  const id: string = (await createRoom({ scenarioIds: { [budi]: null } })).body
    .data.id;
  // Ruang yang sudah terbuka tidak ikut berubah.
  expect((await assign(`${ns}-umum`)).status).toBe(200);

  const started = async (identity: Identity, subject: unknown) =>
    (await start(identity, subject)).body.data.scenario.id;
  expect(await started(budiAgent, { type: "self" })).toBe(`${ns}-tugas`);
  expect(await started(trainer, participant(siti))).toBe(`${ns}-ruang`);
  // Sesudah tempatnya di ruang terpakai, Penugasan berlaku lagi.
  expect(await started(trainer, participant(siti))).toBe(`${ns}-umum`);

  await change(id, "tutup");
  const removed = await api(
    trainer,
    "/simulation-assignments/ketik/remove",
    "POST",
    { participantIds: [budi, siti] },
  );
  expect(removed.status).toBe(200);
});

test("cara masuk: kode, proyektor saja, dan daftar ruang", async () => {
  const id: string = (await createRoom({ entry: "kode" })).body.data.id;
  const { code } = await control(id);
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  expect((await watch(id)).body.error.code).toBe("LIVE_ROOM_CODE_WRONG");
  expect((await watch(id, viewer, "SALAH1")).status).toBe(403);
  expect((await watch(id, viewer, code)).status).toBe(200);
  const listed = (await api(viewer, "/live-rooms")).body.data.find(
    (row: { id: string }) => row.id === id,
  );
  expect(listed).toEqual({
    id,
    module: "ketik",
    name: `Ruang ${ns}`,
    status: "persiapan",
    entry: "kode",
    participantCount: 2,
    canManage: false,
  });
  // Trainer lain menonton seperti orang lain dan tidak bisa mengendalikan.
  expect((await watch(id, otherTrainer)).status).toBe(403);
  expect((await api(otherTrainer, `/live-rooms/${id}/control`)).status).toBe(
    403,
  );
  await change(id, "tutup");

  const projector: string = (await createRoom({ entry: "proyektor" })).body.data
    .id;
  expect((await watch(projector)).body.error.code).toBe(
    "LIVE_ROOM_PROJECTOR_ONLY",
  );
  expect((await watch(projector, trainer)).status).toBe(200);
  const seen = async (identity: Identity) =>
    (await api(identity, "/live-rooms")).body.data.some(
      (row: { id: string }) => row.id === projector,
    );
  expect(await seen(viewer)).toBe(false);
  expect(await seen(trainer)).toBe(true);

  // Lewat batas waktu, ruang dibaca sebagai ditutup dan pesertanya bebas.
  await createAdmin(env)
    .from("live_rooms")
    .update({ closes_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", projector);
  await expect
    .poll(async () => (await watch(projector, trainer)).body.data.view.status)
    .toBe("ditutup");
  expect((await start(budiAgent, { type: "self" })).status).toBe(409);
  expect((await createRoom()).status).toBe(200);
});

test("ruang penuh menolak penonton baru, dan tamu satu Wi-Fi tidak saling memblokir", async () => {
  const id = rooms.at(-1)!;
  await api(trainer, `/live-rooms/${id}/guest-link`, "POST");
  const token: string = (await control(id)).guestToken;
  const guests = Array.from({ length: 50 }, () => randomUUID());
  // 250 permintaan dari satu alamat IP dalam satu menit, di atas batas per IP.
  for (let round = 0; round < 5; round += 1)
    for (const guestId of guests)
      expect((await guest(token, guestId)).status).toBe(200);
  const extra = await guest(token);
  expect(extra.status).toBe(409);
  expect(extra.body.error.code).toBe("LIVE_ROOM_FULL");
  // Satu tamu tetap punya batasnya sendiri.
  let last = 200;
  for (let i = 0; i < 100 && last === 200; i += 1)
    last = (await guest(token, guests[0])).status;
  expect(last).toBe(429);
  expect((await guest(token, guests[1])).status).toBe(200);
  // Tautan yang salah tetap dihitung per IP.
  let wrong = 404;
  for (let i = 0; i < 210 && wrong === 404; i += 1)
    wrong = (await guest("y".repeat(32))).status;
  expect(wrong).toBe(429);
  await change(id, "tutup");
});

test("PDKT: email yang dibuka peserta tampil, drafnya terlihat, lalu terkunci setelah dibalas", async () => {
  const admin = createAdmin(env);
  for (const id of rooms) await change(id, "tutup");
  const mail = async (subject: string, pesertaId: string) => {
    const inbound = {
      body: `Isi ${subject}`,
      attachments: [IMAGE],
      to: "rahasia@example.test",
    };
    const { data, error } = await admin
      .from("pdkt_mailbox_items")
      .insert({
        user_id: trainer.userId,
        created_by_user_id: trainer.userId,
        sender_name: "Hendra Wijaya",
        sender_email: "hendra@example.test",
        subject,
        snippet: "",
        scenario_snapshot: { rahasia: "kunci jawaban" },
        config_snapshot: {},
        inbound_email: inbound,
        emails_thread: [inbound],
        simulation_subject_type: "participant",
        simulation_subject_peserta_id: pesertaId,
        simulation_subject_name: "Peserta",
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id as string;
  };
  const [first, second, late, sitiMail] = [
    await mail("Email pertama", budi),
    await mail("Email kedua", budi),
    await mail("Email ketiga", budi),
    await mail("Email Siti", siti),
  ];
  const report = async (
    mailboxId: string,
    activity: unknown = null,
    identity = budiAgent,
    participantId: string | null = null,
  ) => {
    const sent = await api(identity, "/live-rooms/activity", "POST", {
      mailboxId,
      participantId,
      activity,
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    return sent.body.data.live;
  };
  const doing = (step: string, text = "", section: number | null = null) => ({
    step,
    text,
    section,
  });

  // Form ruang tahu berapa email yang menunggu, tanpa isinya.
  const waiting = await api(trainer, "/live-rooms/waiting-emails");
  expect(waiting.body.data).toMatchObject({ [budi]: 3, [siti]: 1 });
  expect(JSON.stringify(waiting.body)).not.toContain("Email pertama");

  // Tanpa ruang tidak ada yang menonton.
  expect(await report(first, doing("menulis", "draf bocor"))).toBe(false);

  const id = (await createRoom({ module: "pdkt" })).body.data.id;
  // Ruang PDKT tidak mengubah KETIK peserta yang sama.
  const ketik = await start(trainer, participant(budi));
  expect(ketik.status).toBe(200);
  expect((await control(id)).view.participants[0].state).toBe("menunggu");

  await change(id, "mulai");
  expect(await report(first)).toBe(true);
  expect(await report(second, doing("membaca", "", 2))).toBe(true);
  // Email orang lain tidak bisa dibawa ke tempat Budi.
  expect(await report(sitiMail, doing("membaca"))).toBe(false);
  // Akun agen selalu memakai tautannya sendiri.
  expect(await report(sitiMail, doing("membaca"), budiAgent, siti)).toBe(false);
  expect(await report(sitiMail, doing("membaca"), trainer, siti)).toBe(true);

  const seen = async () =>
    (await watch(id, otherTrainer)).body.data.view.participants[0];
  expect(await seen()).toMatchObject({
    state: "berlangsung",
    pdkt: {
      email: {
        subject: "Email kedua",
        senderName: "Hendra Wijaya",
        body: "Isi Email kedua",
        attachments: [IMAGE],
      },
      step: "membaca",
      section: 2,
      text: "",
    },
  });
  const since = (await seen()).pdkt.since;
  await report(second, doing("membaca", "", 3));
  expect((await seen()).pdkt).toMatchObject({ section: 3, since });
  await report(second, doing("menulis", "Yth. Bapak Hendra"));
  const live = await watch(id, otherTrainer);
  expect(live.body.data.view.participants[0].pdkt).toMatchObject({
    step: "menulis",
    text: "Yth. Bapak Hendra",
  });
  expect(JSON.stringify(live.body)).not.toMatch(/rahasia|kunci jawaban/);
  // Peserta di ruang itu belum boleh menonton.
  expect((await watch(id, budiAgent)).body.error.code).toBe(
    "LIVE_ROOM_OWN_TURN",
  );

  const answered = await createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${budiAgent.token}` } },
  }).rpc("submit_pdkt_mailbox_reply_with_outcome", {
    p_mailbox_id: second,
    p_agent_reply: { isAgent: true, body: "Balasan akhir Budi" },
    p_time_taken: 10,
  });
  expect(answered.error).toBeNull();
  await expect
    .poll(async () => (await seen()).pdkt)
    .toMatchObject({ step: "terkirim", text: "Balasan akhir Budi" });
  expect((await seen()).state).toBe("selesai");
  // Satu ruang satu jawaban: email berikutnya tidak menggantikannya.
  expect(await report(late, doing("menulis", "draf lain"))).toBe(false);
  expect((await seen()).pdkt.email.subject).toBe("Email kedua");
  expect((await watch(id, budiAgent)).status).toBe(200);

  await change(id, "tutup");
  expect(await report(sitiMail, doing("menulis", "x"), trainer, siti)).toBe(
    false,
  );
});
