import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";

/**
 * Profiler photos are uploaded through the API, not from the browser
 * (plans/markdown/profiler-photo-backend-upload.md). The API validates type,
 * bytes, and size, then writes `profiler-foto/<peserta id>/…` with the
 * service role and returns a short-lived signed URL.
 */

const env = readLoopbackEnv();
installLoopbackFetchGuard();
const suffix = randomUUID();
const BUCKET = "profiler-foto";
// 1×1 transparent PNG.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG = `data:image/png;base64,${PNG_BASE64}`;
const usedPrefixes: string[] = [];
const participantIds: string[] = [];
const rootPhotos: string[] = [];
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
let agent: Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  trainer = await createUserWithJwt(env, "trainer", suffix);
  agent = await createUserWithJwt(env, "agent", suffix);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  const storage = admin.storage.from(BUCKET);
  if (participantIds.length > 0) {
    const result = await admin.from("profiler_peserta").delete().in("id", participantIds);
    if (result.error) throw new Error("fixture participant cleanup failed");
  }
  for (const prefix of usedPrefixes) {
    const { data } = await storage.list(prefix);
    const paths = (data ?? []).map((item) => `${prefix}/${item.name}`);
    if (paths.length > 0) await storage.remove(paths);
  }
  if (rootPhotos.length > 0) await storage.remove(rootPhotos);
  for (const user of [trainer, agent]) {
    if (!user) continue;
    const result = await createAdmin(env).auth.admin.deleteUser(user.userId);
    if (result.error) throw new Error("fixture auth cleanup failed");
  }
});

function newPesertaId() {
  const id = randomUUID();
  usedPrefixes.push(id);
  return id;
}

function upload(token: string, body: unknown) {
  return app.request("http://localhost/api/v1/profiler/foto", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function objectsUnder(prefix: string) {
  const { data, error } = await createAdmin(env)
    .storage.from(BUCKET)
    .list(prefix);
  expect(error).toBeNull();
  return data ?? [];
}

test("Profiler photo bucket is private", () => {
  expect(runSql(env, `SELECT public FROM storage.buckets WHERE id = '${BUCKET}';`)).toBe("f");
});

test("trainer uploads a photo through the API and gets a signed URL", async () => {
  const pesertaId = newPesertaId();
  const response = await upload(trainer.token, {
    peserta_id: pesertaId,
    image: PNG,
  });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { data: { url: string } };
  const signed = new URL(body.data.url);
  expect(signed.origin).toBe(env.apiUrl);
  expect(signed.pathname).toContain(`/storage/v1/object/sign/${BUCKET}/${pesertaId}/`);
  expect(signed.pathname).toMatch(/\/\d+-[0-9a-f-]{36}\.png$/);
  const token = signed.searchParams.get("token");
  expect(token).toBeTruthy();
  const claims = JSON.parse(Buffer.from(token!.split(".")[1], "base64url").toString());
  expect(claims.exp - claims.iat).toBe(300);

  const stored = await fetch(body.data.url);
  expect(stored.status).toBe(200);
  expect(stored.headers.get("content-type")).toBe("image/png");
  expect(Buffer.from(await stored.arrayBuffer())).toEqual(
    Buffer.from(PNG_BASE64, "base64"),
  );

  const participant = await app.request("http://localhost/api/v1/profiler/peserta", {
    method: "POST",
    headers: {
      authorization: `Bearer ${trainer.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      batch_name: "Batch Januari 2024",
      nama: `E2E foto ${pesertaId}`,
      tim: "Tim Alpha",
      jabatan: "agent",
      foto_url: body.data.url,
    }),
  });
  expect(participant.status).toBe(201);
  const { data: saved } = (await participant.json()) as { data: { id: string; foto_url: string } };
  participantIds.push(saved.id);
  const canonical = await createAdmin(env).from("profiler_peserta")
    .select("foto_url").eq("id", saved.id).single();
  expect(canonical.error).toBeNull();
  expect(canonical.data?.foto_url).toContain(`/object/public/${BUCKET}/${pesertaId}/`);
  expect(canonical.data?.foto_url).not.toContain("token=");
  expect(canonical.data?.foto_url).not.toContain("#");
  const publicResponse = await fetch(canonical.data!.foto_url);
  expect([400, 401, 403, 404]).toContain(publicResponse.status);

  const read = await app.request(`http://localhost/api/v1/profiler/peserta/${saved.id}`, {
    headers: { authorization: `Bearer ${trainer.token}` },
  });
  expect(read.status).toBe(200);
  expect(read.headers.get("cache-control")).toBe("private, no-store");
  const { data: detail } = (await read.json()) as { data: { foto_url: string } };
  expect(new URL(detail.foto_url).pathname).toBe(signed.pathname);
  expect((await fetch(detail.foto_url)).ok).toBe(true);
  const denied = await app.request(`http://localhost/api/v1/profiler/peserta/${saved.id}`, {
    headers: { authorization: `Bearer ${agent.token}` },
  });
  expect(denied.status).toBe(403);

  const legacy = `e2e-photo-${randomUUID()}.png`;
  rootPhotos.push(legacy);
  const storage = createAdmin(env).storage.from(BUCKET);
  const rootUpload = await storage.upload(legacy, Buffer.from(PNG_BASE64, "base64"), {
    contentType: "image/png",
  });
  expect(rootUpload.error).toBeNull();
  const originalUrl = storage.getPublicUrl(legacy).data.publicUrl;
  const attachedBeforeMigration = await createAdmin(env).from("profiler_peserta")
    .update({ foto_url: originalUrl }).eq("id", saved.id);
  expect(attachedBeforeMigration.error).toBeNull();
  const updated = await app.request(`http://localhost/api/v1/profiler/peserta/${saved.id}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${trainer.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ foto_url: originalUrl }),
  });
  expect(updated.status).toBe(200);
  const { data: legacyPhoto } = (await updated.json()) as { data: { foto_url: string } };
  expect(new URL(legacyPhoto.foto_url).pathname).toContain(`/object/sign/${BUCKET}/${legacy}`);
  expect((await fetch(legacyPhoto.foto_url)).ok).toBe(true);

  // Most prod rows still carry the old Supabase project's public address for a
  // file that now lives at the same path in this project's private bucket.
  const oldProjectUrl =
    `https://kkeiiwyyefaofljippnj.supabase.co/storage/v1/object/public/${BUCKET}/${legacy}`;
  const movedProject = await createAdmin(env).from("profiler_peserta")
    .update({ foto_url: oldProjectUrl }).eq("id", saved.id);
  expect(movedProject.error).toBeNull();
  const reread = await app.request(`http://localhost/api/v1/profiler/peserta/${saved.id}`, {
    headers: { authorization: `Bearer ${trainer.token}` },
  });
  expect(reread.status).toBe(200);
  const { data: oldProjectPhoto } = (await reread.json()) as { data: { foto_url: string } };
  const resigned = new URL(oldProjectPhoto.foto_url);
  expect(resigned.origin).toBe(env.apiUrl);
  expect(resigned.pathname).toContain(`/object/sign/${BUCKET}/${legacy}`);
  expect((await fetch(oldProjectPhoto.foto_url)).ok).toBe(true);
});

test("a role without profiler.write cannot upload", async () => {
  const pesertaId = newPesertaId();
  const response = await upload(agent.token, {
    peserta_id: pesertaId,
    image: PNG,
  });
  expect(response.status).toBe(403);
  expect(await objectsUnder(pesertaId)).toEqual([]);
});

const OVERSIZE = `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 1, 1).toString("base64")}`;

for (const [name, image] of [
  [
    "an SVG",
    `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`,
  ],
  [
    "text declared as PNG",
    `data:image/png;base64,${Buffer.from("not an image").toString("base64")}`,
  ],
  ["a PNG declared as JPEG", `data:image/jpeg;base64,${PNG_BASE64}`],
  ["a file over 5 MB", OVERSIZE],
  ["a plain URL instead of a data URL", "https://example.test/avatar.png"],
] as const) {
  test(`rejects ${name} without writing to Storage`, async () => {
    const pesertaId = newPesertaId();
    const response = await upload(trainer.token, {
      peserta_id: pesertaId,
      image,
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toMatch(/foto/i);
    expect(await objectsUnder(pesertaId)).toEqual([]);
  });
}

test("rejects a peserta id that is not a UUID", async () => {
  const response = await upload(trainer.token, {
    peserta_id: "../escape",
    image: PNG,
  });
  expect(response.status).toBe(400);
  expect(await objectsUnder("escape")).toEqual([]);
});
