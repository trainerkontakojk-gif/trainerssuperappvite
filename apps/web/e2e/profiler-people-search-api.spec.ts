import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * `GET /profiler/peserta/search?q=&year_id=` (plan `profiler-team-switcher-search.md`).
 *
 * Kotak "Cari nama peserta" di workspace Profiler dulu memakai `GET /peserta?search=`:
 * `select *` (KTP, NPWP, rekening, alamat ikut terkirim ke browser untuk setiap hasil),
 * tanpa batas baris, tanpa tahun, dan `%`/`_` dibaca sebagai wildcard. Kontrak endpoint
 * khusus ini, dibuktikan lewat query yang benar-benar dikirim ke database stub:
 *   - kolom hasil hanya id, nama, jabatan, batch_name;
 *   - hanya peserta di tahun `year_id` yang diminta (susunan per tahun, lihat
 *     `profiler-team-move-api.spec.ts`); tahun tanpa folder hasilnya kosong;
 *   - `%`, `_`, `\` pada pencarian dibaca apa adanya, bukan wildcard;
 *   - dibatasi 20 baris dengan total semua yang cocok;
 *   - leader hanya mencari di dalam peserta berizin; scope kosong = hasil kosong;
 *   - q dan year_id divalidasi, role tanpa `profiler.read` ditolak.
 */

const YEAR = "11111111-1111-4111-8111-111111111111";
const EMPTY_YEAR = "22222222-2222-4222-8222-222222222222";
const ADMIN = "10000000-0000-4000-8000-000000000001";
const LEADER = "10000000-0000-4000-8000-000000000002";
const LEADER_EMPTY = "10000000-0000-4000-8000-000000000003";
const SCOPED_PESERTA = "30000000-0000-4000-8000-000000000001";
const ODD_FOLDER = 'Tim "A", (B)\\C';
const FOLDERS = ["Tim Call", "Batch Pagi", ODD_FOLDER].map((name, index) => ({
  id: `40000000-0000-4000-8000-00000000000${index}`,
  name,
  parent_id: null,
  year_id: YEAR,
}));
const person = (index: number, nama: string, batch_name: string) => ({
  id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  nama,
  jabatan: "agent",
  batch_name,
});
/** 25 yang masih bekerja, satu yang sudah berhenti. */
const PEOPLE = [
  ...Array.from({ length: 24 }, (_, i) =>
    person(i + 1, `Dimas ${String(i + 1).padStart(2, "0")}`, "Batch Pagi"),
  ),
  person(25, "Dimas Odd", ODD_FOLDER),
  person(26, "Dimas Resign", "Tim Call"),
];
const LEFT = PEOPLE[25]!.id;

let database: Server;
let profilerRouter: Hono;
const requests: URL[] = [];
let broken = false;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    requests.push(url);
    const json = (body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(200, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    if (
      req.method === "POST" &&
      url.pathname === "/rest/v1/rpc/get_leader_scope_snapshot"
    ) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const leader = JSON.parse(body).p_leader_user_id;
      return json([
        {
          request_ids: ["approved"],
          peserta_ids: leader === LEADER ? [SCOPED_PESERTA] : [],
          service_types: ["call"],
        },
      ]);
    }
    if (req.method === "GET") {
      if (broken) {
        res.writeHead(500, { "content-type": "application/json" });
        return res.end(
          JSON.stringify({ code: "XX000", message: "relation secret_table exploded" }),
        );
      }
      switch (url.pathname) {
        case "/rest/v1/profiler_years":
          return json([
            { id: YEAR, year: 2026, label: "2026" },
            { id: EMPTY_YEAR, year: 2024, label: "2024" },
          ]);
        case "/rest/v1/profiler_folders":
          return json(FOLDERS);
        case "/rest/v1/profiler_team_history":
          return json([]);
        case "/rest/v1/profiler_peserta":
          return json(
            PEOPLE.map((row) => ({
              ...row,
              tim: "Call",
              exits:
                row.id === LEFT
                  ? [
                      {
                        status: "open",
                        last_working_date: "2026-03-31",
                        resumed_on: null,
                        version: 1,
                      },
                    ]
                  : [],
            })),
          );
      }
    }
    res.writeHead(400, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        code: "E2E_DB_UNAVAILABLE",
        message: "Local gate-only fixture",
      }),
    );
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("Missing local stub port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    WFM_SCHEDULE_SUPABASE_URL: "",
    WFM_SCHEDULE_SUPABASE_KEY: "",
    WFM_SCHEDULE_API_ALLOWED_ORIGINS: "",
  });
  const profiler = await import("../../api/src/routes/profiler");
  profilerRouter = profiler.profiler as unknown as Hono;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

test.beforeEach(() => {
  requests.length = 0;
  broken = false;
});

function search(role: string, query: string, id = ADMIN) {
  return request(role, `/peserta/search?${query}`, id);
}

function request(role: string, path: string, id = ADMIN) {
  const app = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  app.use("*", async (c, next) => {
    c.set("user", { id, email: "search@local.test" });
    c.set("profile", { role, status: "active", full_name: "Search E2E" });
    c.set("token", "e2e-only");
    await next();
  });
  app.route("/v1/profiler", profilerRouter as never);
  return app.request(`http://local.test/v1/profiler${path}`);
}

const pesertaQueries = () =>
  requests.filter((url) => url.pathname === "/rest/v1/profiler_peserta");
const nameQuery = () =>
  pesertaQueries().find((url) => url.searchParams.has("nama"));

test("admin: kolom ringkas, hanya yang bekerja di tahun itu, dibatasi 20 baris dengan total", async () => {
  const response = await search("admin", `q=dim&year_id=${YEAR}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    success: true,
    data: { items: PEOPLE.slice(0, 20), total: 25 },
  });
  expect(nameQuery()?.searchParams.get("select")?.replace(/\s/g, "")).toBe(
    "id,nama,jabatan",
  );
  expect(nameQuery()?.searchParams.get("nama")).toBe("ilike.%dim%");

  const resigned = await search(
    "admin",
    `q=dim&employment=resigned&year_id=${YEAR}`,
  );
  expect((await resigned.json()).data.items).toEqual([PEOPLE[25]]);
});

test("wildcard % _ dan \\ pada pencarian dibaca apa adanya", async () => {
  await search("admin", `q=${encodeURIComponent("a_b%c\\d")}&year_id=${YEAR}`);
  expect(nameQuery()?.searchParams.get("nama")).toBe(
    "ilike.%a\\_b\\%c\\\\d%",
  );
});

test("tahun tanpa folder: kosong", async () => {
  const response = await search("admin", `q=dim&year_id=${EMPTY_YEAR}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    success: true,
    data: { items: [], total: 0 },
  });
});

test("leader: hanya peserta berizin; scope kosong tidak membaca tabel peserta", async () => {
  const scoped = await search("leader", `q=dim&year_id=${YEAR}`, LEADER);
  expect(scoped.status).toBe(200);
  expect((await scoped.json()).data).toEqual({ items: [PEOPLE[0]], total: 1 });

  requests.length = 0;
  const empty = await search("leader", `q=dim&year_id=${YEAR}`, LEADER_EMPTY);
  expect(empty.status).toBe(200);
  expect(await empty.json()).toEqual({
    success: true,
    data: { items: [], total: 0 },
  });
  expect(pesertaQueries()).toHaveLength(0);
});

test("q dan year_id divalidasi; agent tanpa profiler.read ditolak", async () => {
  for (const query of [
    `q=d&year_id=${YEAR}`,
    `q=${"x".repeat(101)}&year_id=${YEAR}`,
    "q=dim",
    "q=dim&year_id=bukan-uuid",
    `year_id=${YEAR}`,
  ]) {
    const response = await search("admin", query);
    expect(response.status, query).toBe(400);
    expect((await response.json()).error?.code).toBe("VALIDATION_ERROR");
  }
  expect(requests).toHaveLength(0);

  const denied = await search("agent", `q=dim&year_id=${YEAR}`);
  expect(denied.status).toBe(403);
  expect((await denied.json()).error?.code).toBe("FORBIDDEN");
});

test("nama folder ber-kutip, koma, kurung, dan backslash tidak merusak filter folder", async () => {
  const response = await request(
    "admin",
    `/peserta/batch/${encodeURIComponent(ODD_FOLDER)}?year_id=${YEAR}`,
  );
  expect(response.status).toBe(200);
  expect(
    (await response.json()).data.map((row: { nama: string }) => row.nama),
  ).toEqual(["Dimas Odd"]);
  expect(
    pesertaQueries()
      .map((url) => url.searchParams.get("batch_name"))
      .filter(Boolean),
  ).toEqual(['in.("Tim \\"A\\", (B)\\\\C")']);
});

test("tanda * dibuang dari pencarian; urutan nama lalu id agar stabil", async () => {
  await search("admin", `q=${encodeURIComponent("a*b")}&year_id=${YEAR}`);
  expect(nameQuery()?.searchParams.get("nama")).toBe("ilike.%ab%");
  expect(nameQuery()?.searchParams.get("order")).toBe("nama.asc,id.asc");

  const onlyStars = await search("admin", `q=${encodeURIComponent("**")}&year_id=${YEAR}`);
  expect(onlyStars.status).toBe(400);
});

test("database gagal: kegagalan, bukan hasil kosong yang tampak sukses", async () => {
  broken = true;
  const response = await search("admin", `q=dim&year_id=${YEAR}`);
  expect(response.status).toBe(500);
  const text = await response.text();
  expect(text).not.toContain('"success":true');
});
