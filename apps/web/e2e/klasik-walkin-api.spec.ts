import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Role } from "@trainers/types";
import type { Hono } from "hono";
import { walkinData } from "./helpers/klasikWalkinData";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Penyimpanan Walk-in KLASIK: rute API nyata + database Supabase lokal.
 * Storage ditiru di memori karena CI tidak menjalankannya; Storage nyata diuji
 * di `klasik-documents-api.spec.ts`. Kontrak: plans/markdown/klasik-alur-walkin.md.
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let owner: Identity;
let manager: Identity;
/**
 * Aturan pemilik diuji di layanannya: selama uji coba, semua akun yang lolos
 * pemeriksaan rute adalah pengelola.
 */
let walkins: typeof import("../../api/src/services/klasik/walkins");

const files = new Set<string>();
let failRemove = false;
function installMemoryStorage() {
  const real = globalThis.fetch;
  const prefix = "/storage/v1/object/";
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!url.pathname.startsWith(prefix)) return real(input, init);
    const [first, ...rest] = url.pathname.slice(prefix.length).split("/");
    if (init?.method === "DELETE") {
      if (failRemove) return Response.json({ message: "x" }, { status: 500 });
      const { prefixes } = JSON.parse(String(init.body)) as {
        prefixes: string[];
      };
      return Response.json(
        prefixes.filter((name) => files.delete(name)).map((name) => ({ name })),
      );
    }
    if (first === "sign") {
      const { paths } = JSON.parse(String(init?.body)) as { paths: string[] };
      return Response.json(
        paths.map((path) =>
          files.has(path)
            ? { path, signedURL: `/object/sign/${path}?token=e2e`, error: null }
            : { path, signedURL: null, error: "not found" },
        ),
      );
    }
    files.add(rest.join("/"));
    return Response.json({ Id: "e2e", Key: `${first}/${rest.join("/")}` });
  };
}

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const form = (change: Record<string, unknown> = {}) => ({
  mode: "alur",
  participantName: `Peserta ${ns}`,
  data: walkinData(),
  photos: { ktp: PNG, "foto-ktp": PNG, "foto-diri": PNG },
  ...change,
});
const REJECT = {
  decision: "rejected",
  dukcapilChecked: true,
  rejections: [{ reason: "Dokumen Tidak Jelas", note: "Foto KTP buram." }],
};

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
async function save(change?: Record<string, unknown>, id = randomUUID()) {
  const { status, body } = await api(
    owner,
    `/walkins/${id}`,
    "POST",
    form(change),
  );
  expect(status, JSON.stringify(body)).toBe(200);
  return { id, item: body.data };
}
const filesOf = (id: string) =>
  [...files].filter((path) => path.startsWith(`${id}/`)).sort();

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
  installMemoryStorage();
  owner = await createUserWithJwt(env, "admin", `walkin-${ns}`);
  manager = await createUserWithJwt(env, "admin", `walkin-lain-${ns}`);
  app = (await import("../../api/src/app")).default as unknown as Hono;
  walkins = await import("../../api/src/services/klasik/walkins");
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  await admin
    .from("klasik_walkins")
    .delete()
    .eq("participant_name", `Peserta ${ns}`);
  for (const identity of [owner, manager])
    if (identity) await admin.auth.admin.deleteUser(identity.userId);
});

test("tabel dan bucket tertutup untuk browser", async () => {
  expect(
    runSql(
      env,
      `SELECT count(*) FROM pg_class c
       CROSS JOIN (VALUES ('anon'), ('authenticated')) r(role)
       CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
       WHERE c.oid = 'public.klasik_walkins'::regclass
         AND (has_table_privilege(r.role, c.oid, p.priv) OR NOT c.relrowsecurity)`,
    ),
  ).toBe("0");
  expect(
    runSql(env, "SELECT public FROM storage.buckets WHERE id='klasik-walkins'"),
  ).toBe("f");
  const browser = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${owner.token}` } },
  });
  expect((await browser.from("klasik_walkins").select("id")).error?.code).toBe(
    "42501",
  );
});

test("isian lengkap tersimpan dan kirim ulang tidak menggandakannya", async () => {
  const { id, item } = await save();
  expect(item.registration).toMatch(/^WI\/PS\/DPLK\/\d{6}\/\d{14}$/);
  expect(filesOf(id)).toEqual([
    `${id}/foto-diri.jpg`,
    `${id}/foto-ktp.jpg`,
    `${id}/ktp.jpg`,
  ]);
  const again = await save(undefined, id);
  expect(again.item).toEqual(item);

  const { body } = await api(owner, `/walkins/${id}`);
  const fields = Object.fromEntries(
    body.data.application.fields.map((f: { label: string; value: string }) => [
      f.label,
      f.value,
    ]),
  );
  expect(fields).toMatchObject({
    "Nomor Identitas Debitur": "3201010101900001",
    "Nama Lengkap Debitur": "Rudi Hartono",
    "Tanggal Lahir Debitur": "15-01-1990",
    "Nama Ibu Kandung Debitur": "Sari Contoh",
  });
  expect(body.data.application.photos).toHaveLength(3);
  for (const photo of body.data.application.photos)
    expect(photo.url).toContain("token=");

  const invalid = await api(
    owner,
    `/walkins/${randomUUID()}`,
    "POST",
    form({ photos: { ktp: PNG, "foto-ktp": PNG, "foto-diri": "bukan foto" } }),
  );
  expect(invalid.status).toBe(400);
  expect(invalid.body.error.code).toBe("KLASIK_DOCUMENT_INVALID");
});

test("hanya pemilik dan pengelola yang melihat datanya", async () => {
  const { id } = await save();
  const seen = await api(manager, `/walkins/${id}`);
  expect(seen.body.data).toMatchObject({ isOwner: false });
  expect(
    (await api(manager, "/walkins")).body.data.items.map(
      (row: { id: string }) => row.id,
    ),
  ).toContain(id);

  const mine = { id: owner.userId, manages: false };
  const other = { id: manager.userId, manages: false };
  expect(await walkins.getWalkin(mine, id)).toMatchObject({ isOwner: true });
  await expect(walkins.getWalkin(other, id)).rejects.toMatchObject({
    code: "KLASIK_WALKIN_MISSING",
  });
  expect((await walkins.listWalkins(other)).items).toEqual([]);
  // An id that belongs to someone else is not overwritten.
  const taken = await api(manager, `/walkins/${id}`, "POST", form());
  expect(taken.status).toBe(409);
});

test("keputusan disimpan sekali, hanya oleh pemilik alur lengkap", async () => {
  const { id } = await save();
  const verify = (who: Identity, target: string, body: unknown = REJECT) =>
    api(who, `/walkins/${target}/verification`, "POST", body);
  expect((await verify(manager, id)).status).toBe(404);
  expect((await verify(owner, id, { ...REJECT, rejections: [] })).status).toBe(
    400,
  );

  const saved = await Promise.all([verify(owner, id), verify(owner, id)]);
  expect(saved.map(({ status }) => status)).toEqual([200, 200]);
  expect(saved[0].body.data).toMatchObject(REJECT);
  expect(saved[1].body).toEqual(saved[0].body);
  const changed = await verify(owner, id, {
    decision: "approved",
    dukcapilChecked: true,
    rejections: [],
  });
  expect(changed.status).toBe(409);
  const { body } = await api(owner, `/walkins/${id}`);
  expect(body.data.status).toBe("verified");
  expect(body.data.verification).toEqual(saved[0].body.data);

  const only = await save({ mode: "walk-in" });
  expect((await verify(owner, only.id)).status).toBe(404);
});

test("menghapus membuang data dan foto bersama; bila foto gagal, data tetap ada", async () => {
  const { id } = await save();
  failRemove = true;
  const failed = await api(manager, `/walkins/${id}`, "DELETE");
  failRemove = false;
  expect(failed.status).toBe(502);
  expect((await api(owner, `/walkins/${id}`)).status).toBe(200);

  expect((await api(manager, `/walkins/${id}`, "DELETE")).status).toBe(200);
  expect(filesOf(id)).toEqual([]);
  expect((await api(owner, `/walkins/${id}`)).status).toBe(404);
  expect(
    runSql(env, `SELECT count(*) FROM klasik_walkins WHERE id='${id}'`),
  ).toBe("0");
});

test("daftar berhalaman, dan data tetap ada bila akunnya dihapus", async () => {
  const leaver = await createUserWithJwt(env, "admin", `walkin-pergi-${ns}`);
  runSql(
    env,
    `INSERT INTO klasik_walkins (id, owner_id, participant_name, mode, registration, data, created_at)
     SELECT gen_random_uuid(), '${leaver.userId}', 'Peserta ${ns}', 'walk-in', 'WI/${ns}/' || n,
       '${JSON.stringify(walkinData())}'::jsonb, now() - n * interval '1 minute'
     FROM generate_series(1, 35) n`,
  );
  const viewer = { id: leaver.userId, manages: false };
  const first = await walkins.listWalkins(viewer);
  expect(first.items).toHaveLength(30);
  const second = await walkins.listWalkins(viewer, first.next!);
  expect(second.items).toHaveLength(5);
  expect(second.next).toBeNull();
  const ids = new Set([...first.items, ...second.items].map(({ id }) => id));
  expect(ids.size).toBe(35);

  await createAdmin(env).auth.admin.deleteUser(leaver.userId);
  const { body } = await api(manager, `/walkins/${first.items[0].id}`);
  expect(body.data).toMatchObject({ ownerName: null, isOwner: false });
});

test("peran lain belum bisa membuka Walk-in selama uji coba", async () => {
  for (const role of ["trainer", "agent"] satisfies Role[]) {
    const user = await createUserWithJwt(env, role, `walkin-${role}-${ns}`);
    expect((await api(user, "/walkins")).status).toBe(403);
    expect((await api(user, `/walkins/${randomUUID()}`, "DELETE")).status).toBe(
      403,
    );
    await createAdmin(env).auth.admin.deleteUser(user.userId);
  }
});
