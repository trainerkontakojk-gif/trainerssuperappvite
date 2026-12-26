import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";

/**
 * Hapus email PDKT lewat RPC langsung — Supabase lokal nyata.
 *
 * Akun yang belum disetujui, dihapus, atau habis masa aktifnya tidak boleh
 * menghapus email, walaupun kolom role-nya trainer. Pendaftar bisa memilih
 * role trainer sendiri, jadi role saja bukan bukti izin.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const admin = createAdmin(env);

type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let owner: Identity;
let trainer: Identity;
let agent: Identity;
const mailboxIds: string[] = [];

async function insertMailbox(userId: string): Promise<string> {
  const email = {
    id: `msg-${randomUUID()}`,
    from: "budi@mail.test",
    to: "",
    subject: "Uji hapus",
    body: "Uji hapus email.",
    timestamp: "2026-12-01T00:00:00.000Z",
    isAgent: false,
  };
  const { data, error } = await admin
    .from("pdkt_mailbox_items")
    .insert({
      user_id: userId,
      created_by_user_id: userId,
      client_request_id: `e2e-delete-${randomUUID()}`,
      status: "open",
      is_shared_copy: false,
      sender_name: "Budi",
      sender_email: email.from,
      subject: email.subject,
      snippet: email.body,
      scenario_snapshot: {},
      config_snapshot: {},
      inbound_email: email,
      emails_thread: [email],
    })
    .select("id")
    .single();
  if (error) throw error;
  mailboxIds.push(data.id);
  return data.id;
}

async function setProfile(userId: string, patch: Record<string, unknown>) {
  const { error } = await admin.from("profiles").update(patch).eq("id", userId);
  if (error) throw error;
}

function softDelete(identity: Identity, id: string) {
  return createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${identity.token}` } },
  }).rpc("soft_delete_pdkt_mailbox_item", { p_mailbox_id: id });
}

async function statusOf(id: string) {
  const { data, error } = await admin
    .from("pdkt_mailbox_items")
    .select("status")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data.status;
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  owner = await createUserWithJwt(env, "agent", `pdkt-del-owner-${ns}`);
  trainer = await createUserWithJwt(env, "trainer", `pdkt-del-${ns}`);
  agent = await createUserWithJwt(env, "agent", `pdkt-del-${ns}`);
});

test.afterAll(async () => {
  if (mailboxIds.length)
    await admin.from("pdkt_mailbox_items").delete().in("id", mailboxIds);
  for (const user of [owner, trainer, agent].filter(Boolean)) {
    const { error } = await admin.auth.admin.deleteUser(user.userId);
    if (error) console.warn("cleanup user gagal:", error.message);
  }
});

const INACTIVE = [
  { label: "belum disetujui", patch: { status: "pending" } },
  { label: "dihapus", patch: { is_deleted: true } },
  { label: "habis masa aktif", patch: { active_until: "2020-01-01" } },
];
const ACTIVE = { status: "active", is_deleted: false, active_until: null };

for (const { label, patch } of INACTIVE) {
  test(`trainer ${label} tidak bisa menghapus email siapa pun`, async () => {
    const others = await insertMailbox(owner.userId);
    const own = await insertMailbox(trainer.userId);
    await setProfile(trainer.userId, patch);
    try {
      for (const id of [others, own]) {
        const { error } = await softDelete(trainer, id);
        expect(error?.code).toBe("42501");
        expect(await statusOf(id)).toBe("open");
      }
    } finally {
      await setProfile(trainer.userId, ACTIVE);
    }
  });
}

test("akun aktif tetap bisa menghapus sesuai aturan lama", async () => {
  const others = await insertMailbox(owner.userId);
  const denied = await softDelete(agent, others);
  expect(denied.error).not.toBeNull();
  expect(await statusOf(others)).toBe("open");

  expect((await softDelete(trainer, others)).error).toBeNull();
  expect(await statusOf(others)).toBe("deleted");

  const own = await insertMailbox(agent.userId);
  expect((await softDelete(agent, own)).error).toBeNull();
  expect(await statusOf(own)).toBe("deleted");
});
