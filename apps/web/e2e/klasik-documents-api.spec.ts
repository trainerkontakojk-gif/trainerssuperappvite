import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { KlasikCase, KlasikUploadedDocument } from "@trainers/types";
import type { Hono } from "hono";
import { deceasedCase, personCase } from "./helpers/klasikCases";
import { walkinData } from "./helpers/klasikWalkinData";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Berkas kasus KLASIK: API nyata in-process + penyimpanan Supabase lokal.
 * Kontrak: plans/markdown/klasik-pengaturan.md, bagian "Berkas".
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
/** Foto 16x12 dengan lokasi GPS di EXIF-nya, seperti foto dari HP. */
const PHOTO =
  "data:image/jpeg;base64,/9j/4QD+RXhpZgAASUkqAAgAAAAHABIBAwABAAAAAQAAABoBBQABAAAAYgAAABsBBQABAAAAagAAACgBAwABAAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAcgAAACWIBAABAAAAwAAAAAAAAAA4YwAA6AMAADhjAADoAwAABgAAkAcABAAAADAyMTABkQcABAAAAAECAwAAoAcABAAAADAxMDABoAMAAQAAAP//AAACoAQAAQAAABAAAAADoAQAAQAAAAwAAAAAAAAAAgABAAIAAgAAAFMAAAACAAUAAwAAAN4AAAAAAAAABwAAAAEAAAAvAAAAAQAAAAAAAAABAAAA/9sAQwAUDg8SDw0UEhASFxUUGB4yIR4cHB49LC4kMklATEtHQEZFUFpzYlBVbVZFRmSIZW13e4GCgU5gjZeMfZZzfoF8/9sAQwEVFxceGh47ISE7fFNGU3x8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8/8AAEQgADAAQAwEiAAIRAQMRAf/EABUAAQEAAAAAAAAAAAAAAAAAAAAE/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABUBAQEAAAAAAAAAAAAAAAAAAAQF/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AgAIR3//Z";
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n%%EOF").toString("base64")}`;

let app: Hono;
let manager: Awaited<ReturnType<typeof createUserWithJwt>>;
const caseIds: string[] = [];
const files = () => createAdmin(env).storage.from("klasik-documents");

async function api(path: string, method = "GET", body?: unknown) {
  const response = await tnaApiRequest(
    app,
    `http://localhost/api/v1/klasik${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${manager.token}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  return { status: response.status, body: await response.json() };
}
async function upload(dataUrl: string): Promise<KlasikUploadedDocument> {
  const { status, body } = await api("/documents", "POST", { dataUrl });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.data;
}
const exists = async (path: string) =>
  (await files().createSignedUrl(path, 60)).error === null;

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
  manager = await createUserWithJwt(env, "admin", `klasik-berkas-${ns}`);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  await admin.from("klasik_cases").delete().in("id", caseIds);
  if (manager) await admin.auth.admin.deleteUser(manager.userId);
});

test("foto disimpan privat, tanpa lokasi, dan hanya terbuka lewat tautan sementara", async () => {
  const { path, url } = await upload(PHOTO);
  const signed = await fetch(url);
  expect(signed.headers.get("content-type")).toBe("image/jpeg");
  const saved = Buffer.from(await signed.arrayBuffer());
  expect(Buffer.from(PHOTO.split(",")[1], "base64").includes("Exif")).toBe(
    true,
  );
  expect(saved.includes("Exif")).toBe(false);

  const publicUrl = files().getPublicUrl(path).data.publicUrl;
  expect((await fetch(publicUrl)).ok).toBe(false);
  const browser = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${manager.token}` } },
  }).storage.from("klasik-documents");
  expect((await browser.download(path)).error).not.toBeNull();
  expect((await browser.createSignedUrl(path, 60)).error).not.toBeNull();
  expect((await browser.list()).data ?? []).toEqual([]);
  expect((await browser.upload("a.jpg", saved)).error).not.toBeNull();
  await files().remove([path]);
});

test("berkas palsu, jenis lain, dan path karangan ditolak", async () => {
  const encode = (type: string, value: string) =>
    `data:${type};base64,${Buffer.from(value).toString("base64")}`;
  for (const dataUrl of [
    encode("image/jpeg", "bukan gambar"),
    encode("application/pdf", "bukan pdf"),
    encode("image/svg+xml", "<svg/>"),
    "bukan data url",
  ]) {
    const { status, body } = await api("/documents", "POST", { dataUrl });
    expect(status, dataUrl).toBe(400);
    expect(body.error.code).toBe("KLASIK_DOCUMENT_INVALID");
  }
  const save = (documents: Record<string, string>) =>
    api("/cases", "POST", personCase({ documents }));
  expect((await save({ ktp: "../lain/foto.jpg" })).status).toBe(400);
  const missing = await save({ ktp: `${randomUUID()}.jpg` });
  expect(missing.status).toBe(400);
  expect(missing.body.error.code).toBe("KLASIK_DOCUMENT_MISSING");
  // Foto KTP harus gambar; PDF hanya untuk dokumen.
  const pdf = await upload(PDF);
  expect((await save({ ktp: pdf.path })).status).toBe(400);
  await files().remove([pdf.path]);
});

test("berkas menggantikan ilustrasi; yang diganti atau dihapus ikut terhapus", async () => {
  const [ktp, akta] = [await upload(PHOTO), await upload(PDF)];
  const input = deceasedCase({
    title: `Berkas ${ns}`,
    documents: { ktp: ktp.path, "akta-kematian": akta.path },
  });
  const both = await api("/cases", "POST", {
    ...input,
    irregularities: ["akta-kematian-kosong"],
  });
  expect(both.status).toBe(400);
  expect(both.body.error.message).toContain("Akta kematian ditandai tidak ada");

  const created = await api("/cases", "POST", input);
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  const item = created.body.data as KlasikCase;
  caseIds.push(item.id);

  const { body: settings } = await api("/settings");
  expect(settings.data.documentUrls[ktp.path]).toContain("token=");
  const paket = await api("/packages", "POST", {
    title: `Berkas ${ns}`,
    caseIds: [item.id],
  });
  const { body: queue } = await api(
    `/packages/${paket.body.data.id}/applications`,
  );
  const [application] = queue.data;
  expect(application.photos[0]).toMatchObject({
    kind: "upload",
    format: "image",
    label: "Identitas Asli",
  });
  expect(application.photos[0]).not.toHaveProperty("card");
  expect(application.photos[1].kind).toBe("person");
  expect(application.files[0].kind).toBe("sample");
  expect(application.files[1]).toMatchObject({ kind: "upload", format: "pdf" });
  expect((await fetch(application.files[1].url)).status).toBe(200);
  await api(`/packages/${paket.body.data.id}`, "DELETE");

  const next = await upload(PHOTO);
  const saved = await api(`/cases/${item.id}`, "PUT", {
    version: 1,
    input: { ...input, documents: { ...input.documents, ktp: next.path } },
  });
  expect(saved.status).toBe(200);
  expect(await exists(ktp.path)).toBe(false);
  expect(await exists(next.path)).toBe(true);
  expect(await exists(akta.path)).toBe(true);

  await api(`/cases/${item.id}`, "DELETE");
  expect(await exists(next.path)).toBe(false);
  expect(await exists(akta.path)).toBe(false);
});

test("foto Walk-in privat, tanpa lokasi, dan hilang bersama datanya", async () => {
  const id = randomUUID();
  const created = await api(`/walkins/${id}`, "POST", {
    mode: "walk-in",
    participantName: null,
    data: walkinData(),
    photos: { ktp: PHOTO, "foto-ktp": PHOTO, "foto-diri": PHOTO },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  const { body } = await api(`/walkins/${id}`);
  const urls: string[] = body.data.application.photos.map(
    (photo: { url: string }) => photo.url,
  );
  for (const url of urls) {
    const response = await fetch(url);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await response.arrayBuffer()).includes("Exif")).toBe(
      false,
    );
  }
  const photos = createAdmin(env).storage.from("klasik-walkins");
  expect((await photos.list(id)).data).toHaveLength(3);
  expect(
    (await fetch(photos.getPublicUrl(`${id}/ktp.jpg`).data.publicUrl)).ok,
  ).toBe(false);
  const browser = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${manager.token}` } },
  }).storage.from("klasik-walkins");
  expect((await browser.download(`${id}/ktp.jpg`)).error).not.toBeNull();

  expect((await api(`/walkins/${id}`, "DELETE")).status).toBe(200);
  expect((await photos.list(id)).data).toEqual([]);
  // Tautan yang sudah dibuka sebelumnya ikut mati.
  for (const url of urls) expect((await fetch(url)).ok).toBe(false);
});
