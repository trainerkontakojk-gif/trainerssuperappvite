import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * Daftar tahun SIDAK dibaca tanpa mengunduh semua temuan. Backend nyata
 * in-process; Supabase tiruan menjalankan filter, urutan, dan batas 1.000
 * baris PostgREST, serta mencatat jumlah permintaan dan baris yang dikirim.
 */

const uuid = (group: number, n: number) =>
  `6000000${group}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const agentA = uuid(1, 1);
const agentB = uuid(1, 2);
// 2024 hanya milik B, 2023 tidak punya temuan, dan satu baris tanpa tahun.
const rows = [
  ...Array.from({ length: 2500 }, () => ({ tahun: 2026, peserta_id: agentA })),
  ...Array.from({ length: 1500 }, () => ({ tahun: 2025, peserta_id: agentA })),
  { tahun: 2024, peserta_id: agentB },
  { tahun: 2022, peserta_id: agentA },
  { tahun: null, peserta_id: agentA },
].map((row, i) => ({ id: uuid(2, i + 1), ...row }));

let database: Server;
let app: Hono;
let role = "trainer";
let failing = false;
let teamIds: string[] = [];
let requests = 0;
let rowsSent = 0;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const table = url.pathname.replace("/rest/v1/", "");
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (table === "rpc/get_leader_scope_snapshot")
      return send(200, [
        {
          request_ids: [uuid(3, 1)],
          peserta_ids: teamIds,
          batch_names: [],
          tims: [],
          service_types: ["call"],
        },
      ]);
    if (table !== "qa_temuan")
      return send(400, { message: `Unexpected fixture request: ${table}` });
    requests += 1;
    if (failing) return send(400, { message: "relation qa_temuan broke" });
    const passes = (key: "tahun" | "peserta_id", value: string | number | null) =>
      url.searchParams.getAll(key).every((f) => {
        if (f === "not.is.null") return value !== null;
        if (f.startsWith("lt."))
          return value !== null && Number(value) < Number(f.slice(3));
        if (f.startsWith("in.("))
          return f
            .slice(4, -1)
            .replaceAll('"', "")
            .split(",")
            .includes(String(value));
        throw new Error(`Unexpected filter: ${key}=${f}`);
      });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
    const page = rows
      .filter(
        (r) => passes("tahun", r.tahun) && passes("peserta_id", r.peserta_id),
      )
      .sort((a, b) => Number(b.tahun) - Number(a.tahun))
      .slice(offset, offset + limit);
    rowsSent += page.length;
    send(200, page.map(({ tahun }) => ({ tahun })));
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("Missing loopback fixture port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
  });
  const { sidakDashboard } = await import(
    "../../api/src/routes/sidak/dashboard"
  );
  const root = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  root.use("*", async (c, next) => {
    c.set("user", { id: uuid(9, 1) });
    c.set("profile", { role, status: "active" });
    c.set("token", "e2e-only");
    await next();
  });
  root.route("/sidak", sidakDashboard as unknown as Hono);
  app = root as unknown as Hono;
});

test.beforeEach(() => {
  role = "trainer";
  failing = false;
  teamIds = [];
  requests = 0;
  rowsSent = 0;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

const load = async () => {
  const response = await app.request("/sidak/dashboard/available-years");
  return { status: response.status, body: await response.json() };
};

test("Daftar tahun lengkap tanpa mengunduh semua temuan", async () => {
  const { status, body } = await load();
  expect(status).toBe(200);
  expect(body.data).toEqual([2026, 2025, 2024, 2022]);
  // Satu baris per tahun, ditambah satu permintaan penutup yang kosong.
  expect(rowsSent).toBe(4);
  expect(requests).toBe(5);
});

test("Leader hanya melihat tahun milik timnya", async () => {
  role = "leader";
  teamIds = [agentB];
  expect((await load()).body.data).toEqual([2024]);
});

test("Kegagalan database menjadi pesan yang ramah, bukan daftar kosong", async () => {
  failing = true;
  const { status, body } = await load();
  expect(status).toBe(500);
  expect(body.success).toBe(false);
  expect(JSON.stringify(body)).not.toContain("qa_temuan");
});
