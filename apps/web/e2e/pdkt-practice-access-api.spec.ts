import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Hono } from "hono";
import { tnaApiRequest } from "./helpers/tnaApi";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";

/**
 * Akses email bersama PDKT menurut batas latihan — backend NYATA in-process +
 * Supabase lokal (`plans/markdown/pdkt-simulation-access.md`, opsi A).
 *
 * Batas PDKT 0 berarti latihan belum dibuka: API dan PostgREST dengan JWT
 * pengguna tidak memberi subjek/cuplikan email bersama, dan balasan ditolak.
 * Batas positif yang sudah habis tetap boleh membaca dan membalas.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const SUBJECT = `Tagihan ganda ${ns}`;
const SNIPPET = `Cuplikan email bersama ${ns}`;

type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let trainer: Identity;
let closedAgent: Identity;
let exhaustedAgent: Identity;
const mailboxIds: string[] = [];
const historyIds: string[] = [];

function userClient(token: string): SupabaseClient {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function api(
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {},
) {
  return tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
}

function replyEmail(from: string) {
  return {
    id: `reply-${randomUUID()}`,
    from,
    to: `konsumen-${ns}@mail.test`,
    subject: `Re: ${SUBJECT}`,
    body: "Mohon maaf atas ketidaknyamanannya, kami periksa tagihan Bapak.",
    timestamp: new Date().toISOString(),
    isAgent: true,
  };
}

async function insertMailbox(): Promise<string> {
  const inbound = {
    id: `msg-${randomUUID()}`,
    from: `konsumen-${ns}@mail.test`,
    to: "",
    subject: SUBJECT,
    body: SNIPPET,
    timestamp: new Date().toISOString(),
    isAgent: false,
  };
  const { data, error } = await createAdmin(env)
    .from("pdkt_mailbox_items")
    .insert({
      user_id: trainer.userId,
      created_by_user_id: trainer.userId,
      client_request_id: `e2e-access-${randomUUID()}`,
      status: "open",
      is_shared_copy: false,
      sender_name: "Konsumen",
      sender_email: inbound.from,
      subject: SUBJECT,
      snippet: SNIPPET,
      scenario_snapshot: {},
      config_snapshot: {},
      inbound_email: inbound,
      emails_thread: [inbound],
    })
    .select("id")
    .single();
  if (error) throw error;
  mailboxIds.push(data.id);
  return data.id;
}

async function setPdktLimit(userId: string, limit: number, usedToday = 0) {
  const admin = createAdmin(env);
  const { error } = await admin
    .from("practice_limit_overrides")
    .upsert(
      { user_id: userId, module: "pdkt", daily_limit: limit },
      { onConflict: "user_id,module" },
    );
  if (error) throw error;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  for (let i = 0; i < usedToday; i += 1) {
    const used = await admin.from("practice_usage").insert({
      user_id: userId,
      module: "pdkt",
      usage_date: today,
      request_key: `e2e-access-used-${randomUUID()}`,
    });
    if (used.error) throw used.error;
  }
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

  trainer = await createUserWithJwt(env, "trainer", `pdkt-access-${ns}`);
  closedAgent = await createUserWithJwt(env, "agent", `pdkt-closed-${ns}`);
  exhaustedAgent = await createUserWithJwt(env, "agent", `pdkt-spent-${ns}`);
  await setPdktLimit(closedAgent.userId, 0);
  await setPdktLimit(exhaustedAgent.userId, 1, 1);
  await insertMailbox();

  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  if (historyIds.length)
    await admin.from("pdkt_history").delete().in("id", historyIds);
  if (mailboxIds.length)
    await admin.from("pdkt_mailbox_items").delete().in("id", mailboxIds);
  for (const user of [trainer, closedAgent, exhaustedAgent].filter(Boolean)) {
    const { error } = await admin.auth.admin.deleteUser(user.userId);
    if (error) console.warn("cleanup user gagal:", error.message);
  }
});

test("batas PDKT 0: API menolak daftar, detail, dan balasan email bersama", async () => {
  const [mailboxId] = mailboxIds;

  for (const path of ["/pdkt/mailbox", `/pdkt/mailbox/${mailboxId}`]) {
    const response = await api(path, closedAgent.token);
    const text = await response.text();
    expect(response.status, `${path}: ${text}`).toBe(403);
    expect(JSON.parse(text).error.code).toBe("PRACTICE_NOT_ALLOWED");
    expect(text).not.toContain(SUBJECT);
    expect(text).not.toContain(SNIPPET);
  }

  const reply = await api("/pdkt/mailbox/reply", closedAgent.token, {
    method: "POST",
    body: {
      mailboxId,
      reply: replyEmail(closedAgent.email),
      timeTaken: 30,
    },
  });
  expect(reply.status, await reply.clone().text()).toBe(403);
  expect((await reply.json()).error.code).toBe("PRACTICE_NOT_ALLOWED");
});

test("batas PDKT 0: JWT pengguna tidak membaca atau membalas email bersama di database", async () => {
  const [mailboxId] = mailboxIds;
  const client = userClient(closedAgent.token);

  const rows = await client
    .from("pdkt_mailbox_items")
    .select("id, subject, snippet")
    .eq("id", mailboxId!);
  expect(rows.error).toBeNull();
  expect(rows.data).toEqual([]);

  const reply = await client.rpc("submit_pdkt_mailbox_reply_with_outcome", {
    p_mailbox_id: mailboxId,
    p_agent_reply: replyEmail(closedAgent.email),
    p_time_taken: 30,
  });
  expect(reply.error?.code, JSON.stringify(reply.data)).toBe("42501");

  const { data: item } = await createAdmin(env)
    .from("pdkt_mailbox_items")
    .select("status, history_id")
    .eq("id", mailboxId!)
    .single();
  expect(item).toEqual({ status: "open", history_id: null });
});

test("batas positif yang habis dan tanpa batas tetap membaca serta membalas", async () => {
  const [mailboxId] = mailboxIds;

  for (const identity of [exhaustedAgent, trainer]) {
    const list = await api("/pdkt/mailbox", identity.token);
    expect(list.status).toBe(200);
    const listed = ((await list.json()).data as Array<{ id: string }>).find(
      (row) => row.id === mailboxId,
    );
    expect(listed).toBeTruthy();

    const detail = await api(`/pdkt/mailbox/${mailboxId}`, identity.token);
    expect(detail.status).toBe(200);
    expect((await detail.json()).data.subject).toBe(SUBJECT);

    const rows = await userClient(identity.token)
      .from("pdkt_mailbox_items")
      .select("id, subject")
      .eq("id", mailboxId!);
    expect(rows.data).toEqual([{ id: mailboxId, subject: SUBJECT }]);
  }

  // Balasan lewat fungsi database dengan JWT sendiri tetap diterima.
  const reply = await userClient(exhaustedAgent.token).rpc(
    "submit_pdkt_mailbox_reply_with_outcome",
    {
      p_mailbox_id: mailboxId,
      p_agent_reply: replyEmail(exhaustedAgent.email),
      p_time_taken: 30,
    },
  );
  expect(reply.error).toBeNull();
  const historyId = (reply.data as { history_id: string }).history_id;
  expect(historyId).toBeTruthy();
  historyIds.push(historyId);
});
