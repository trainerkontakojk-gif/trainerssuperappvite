import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * File foto peserta tidak boleh tertinggal di bucket `profiler-foto` setelah
 * tidak dipakai siapa pun: saat peserta dihapus, fotonya diganti atau
 * dikosongkan, dan saat simpan gagal setelah unggah. Peserta salinan berbagi
 * file yang sama, dan banyak baris masih memakai alamat proyek Supabase lama,
 * jadi file yang masih dirujuk dengan alamat apa pun harus tetap ada.
 */

const OLD_PROJECT = "https://kkeiiwyyefaofljippnj.supabase.co";
const ANDI = "a0000000-0000-4000-8000-000000000001";
const BUDI = "a0000000-0000-4000-8000-000000000002";
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

type Row = { id: string; nama: string; batch_name: string; foto_url: string | null };
let rows: Row[] = [];
let files = new Set<string>();
let actions: string[] = [];
let failing = new Set<"delete-row" | "write-row" | "reference-check" | "remove-file">();
let origin = "";
let database: Server;
let profilerRouter: Hono;

const publicUrl = (path: string, host = origin) =>
  `${host}/storage/v1/object/public/profiler-foto/${encodeURI(path)}`;

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

function matches(row: Row, params: URLSearchParams) {
  return (["id", "nama", "batch_name", "foto_url"] as const).every((column) => {
    const filter = params.get(column);
    if (!filter) return true;
    const value = row[column];
    if (filter.startsWith("eq.")) return value === filter.slice(3);
    if (!filter.startsWith("ilike.")) throw new Error(`Unsupported filter ${filter}`);
    const pattern = filter
      .slice(6)
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/[%*]/g, ".*")
      .replace(/_/g, ".");
    return value !== null && new RegExp(`^${pattern}$`, "i").test(value);
  });
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";
    const body = await readBody(req);
    const send = (status: number, value?: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(value === undefined ? undefined : JSON.stringify(value));
    };
    const fail = () => send(500, { code: "XX000", message: "boom" });
    const object = url.pathname.match(/^\/storage\/v1\/object\/(sign\/|info\/)?profiler-foto\/?(.*)$/);
    if (object) {
      const path = decodeURIComponent(object[2]);
      if (method === "DELETE") {
        if (failing.has("remove-file")) return fail();
        const { prefixes } = JSON.parse(body) as { prefixes: string[] };
        const removed = prefixes.filter((name) => files.delete(name));
        return send(200, removed.map((name) => ({ name })));
      }
      if (method === "GET" && object[1] === "info/")
        return files.has(path)
          ? send(200, { name: path })
          : send(404, { code: "NoSuchKey", message: "Object not found" });
      if (method === "POST" && object[1]) {
        const signed = (name: string) => `/object/sign/profiler-foto/${name}?token=e2e`;
        if (path) return send(200, { signedURL: signed(path) });
        const { paths } = JSON.parse(body) as { paths: string[] };
        return send(200, paths.map((name) => ({ path: name, error: null, signedURL: signed(name) })));
      }
      if (method === "POST") {
        files.add(path);
        return send(200, { Id: "1", Key: `profiler-foto/${path}` });
      }
    }
    if (url.pathname === "/rest/v1/activity_logs") {
      actions.push(body);
      return send(201);
    }
    if (url.pathname === "/rest/v1/profiler_peserta") {
      const single = req.headers.accept?.includes("vnd.pgrst.object");
      const reply = (found: Row[]) =>
        single && found.length !== 1
          ? send(406, { code: "PGRST116", message: "no rows", details: "0 rows" })
          : send(200, single ? found[0] : found);
      const found = rows.filter((row) => matches(row, url.searchParams));
      if (method === "GET") {
        if (url.searchParams.has("foto_url") && failing.has("reference-check")) return fail();
        return reply(found);
      }
      if (method === "DELETE") {
        if (failing.has("delete-row")) return send(409, { code: "23503", message: "restrict" });
        rows = rows.filter((row) => !found.includes(row));
        return reply(found);
      }
      if (failing.has("write-row")) return fail();
      if (method === "PATCH") {
        for (const row of found) Object.assign(row, JSON.parse(body));
        return reply(found);
      }
      if (method === "POST") {
        const created = { ...JSON.parse(body), id: `b0000000-0000-4000-8000-00000000000${rows.length}` };
        rows.push(created);
        return reply([created]);
      }
    }
    send(400, { code: "E2E_DB_UNAVAILABLE", message: "fixture" });
  });
  await new Promise<void>((resolve) => database.listen(0, "127.0.0.1", resolve));
  const address = database.address();
  if (!address || typeof address === "string") throw new Error("Missing local stub port");
  origin = `http://127.0.0.1:${address.port}`;
  Object.assign(process.env, {
    NODE_ENV: "test",
    SUPABASE_URL: origin,
    VITE_SUPABASE_URL: origin,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    WFM_SCHEDULE_SUPABASE_URL: "",
    WFM_SCHEDULE_SUPABASE_KEY: "",
    WFM_SCHEDULE_API_ALLOWED_ORIGINS: "",
  });
  profilerRouter = (await import("../../api/src/routes/profiler")).profiler as unknown as Hono;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

test.beforeEach(() => {
  failing = new Set();
  actions = [];
  files = new Set(["andi foto.jpg", "budi.jpg"]);
  rows = [
    { id: ANDI, nama: "Andi", batch_name: "Batch 1", foto_url: publicUrl("andi foto.jpg", OLD_PROJECT) },
    { id: BUDI, nama: "Budi", batch_name: "Batch 1", foto_url: publicUrl("budi.jpg") },
  ];
});

function call(method: string, path: string, body?: unknown) {
  const app = new Hono<{ Variables: { user: unknown; profile: unknown; token: string } }>();
  app.use("*", async (c, next) => {
    c.set("user", { id: "10000000-0000-4000-8000-000000000001", email: "t@local.test" });
    c.set("profile", { role: "trainer", status: "active", full_name: "Foto E2E" });
    c.set("token", "e2e-only");
    await next();
  });
  app.route("/v1/profiler", profilerRouter as never);
  return app.request(`http://local.test/v1/profiler${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function upload(pesertaId: string) {
  const response = await call("POST", "/foto", { peserta_id: pesertaId, image: PNG });
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { url: string } }).data.url;
}

const uploaded = () => [...files].filter((name) => name.includes("/"));

test("menghapus peserta ikut menghapus fotonya, juga yang beralamat proyek lama", async () => {
  expect((await call("DELETE", `/peserta/${ANDI}`)).status).toBe(200);
  expect(rows.map((row) => row.id)).toEqual([BUDI]);
  expect([...files]).toEqual(["budi.jpg"]);
  expect(actions.join()).not.toContain("belum terhapus");
});

test("foto yang masih dipakai peserta salinan dipertahankan sampai salinan terakhir dihapus", async () => {
  const salinan = "a0000000-0000-4000-8000-000000000003";
  rows.push({ id: salinan, nama: "Andi", batch_name: "Batch 2", foto_url: publicUrl("andi foto.jpg") });
  expect((await call("DELETE", `/peserta/${ANDI}`)).status).toBe(200);
  expect(files.has("andi foto.jpg")).toBe(true);
  expect((await call("DELETE", `/peserta/${salinan}`)).status).toBe(200);
  expect(files.has("andi foto.jpg")).toBe(false);
});

test("peserta yang ditolak dihapus tetap memiliki fotonya", async () => {
  failing.add("delete-row");
  expect((await call("DELETE", `/peserta/${ANDI}`)).status).toBe(400);
  expect(files.has("andi foto.jpg")).toBe(true);
});

for (const failure of ["reference-check", "remove-file"] as const) {
  test(`foto yang gagal dibersihkan (${failure}) tercatat di log aktivitas`, async () => {
    failing.add(failure);
    expect((await call("DELETE", `/peserta/${ANDI}`)).status).toBe(200);
    expect(files.has("andi foto.jpg")).toBe(true);
    expect(actions.join()).toContain("file foto belum terhapus");
  });
}

test("mengganti atau mengosongkan foto menghapus file sebelumnya saja", async () => {
  const url = await upload(ANDI);
  expect((await call("PUT", `/peserta/${ANDI}`, { foto_url: url })).status).toBe(200);
  expect(files.has("andi foto.jpg")).toBe(false);
  expect(uploaded()).toHaveLength(1);
  expect(files.has("budi.jpg")).toBe(true);

  const current = rows[0].foto_url;
  expect((await call("PUT", `/peserta/${ANDI}`, { foto_url: current })).status).toBe(200);
  expect(uploaded()).toHaveLength(1);

  expect((await call("PUT", `/peserta/${ANDI}`, { nama: "Andi B" })).status).toBe(200);
  expect(uploaded()).toHaveLength(1);

  expect((await call("PUT", `/peserta/${ANDI}`, { foto_url: "" })).status).toBe(200);
  expect(uploaded()).toHaveLength(0);
});

test("simpan yang gagal membuang foto baru dan mempertahankan foto lama", async () => {
  const replacement = await upload(ANDI);
  failing.add("write-row");
  expect((await call("PUT", `/peserta/${ANDI}`, { foto_url: replacement })).status).toBe(400);
  expect(uploaded()).toHaveLength(0);
  expect(files.has("andi foto.jpg")).toBe(true);

  failing.clear();
  const duplicate = await upload("c0000000-0000-4000-8000-000000000001");
  const created = await call("POST", "/peserta", {
    batch_name: "Batch 1", nama: "Andi", tim: "Tim A", jabatan: "agent", foto_url: duplicate,
  });
  expect(created.status).toBeGreaterThanOrEqual(400);
  expect(uploaded()).toHaveLength(0);
});

test("peserta baru yang tersimpan mempertahankan fotonya", async () => {
  const url = await upload("c0000000-0000-4000-8000-000000000002");
  const created = await call("POST", "/peserta", {
    batch_name: "Batch 1", nama: "Citra", tim: "Tim A", jabatan: "agent", foto_url: url,
  });
  expect(created.status).toBe(201);
  expect(uploaded()).toHaveLength(1);
});
