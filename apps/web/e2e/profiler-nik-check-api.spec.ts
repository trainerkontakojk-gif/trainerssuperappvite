import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * `GET /profiler/peserta/nik-check?nik=&year_id=&exclude_id=` (plan
 * `profiler-profile-edit-redesign.md`): form Edit memperingatkan bila NIK OJK
 * juga dipakai peserta lain di tahun yang sama. Kontrak, dibuktikan lewat query
 * yang benar-benar dikirim ke database stub:
 *   - kolom hasil hanya id, nama, batch_name;
 *   - hanya peserta di tahun `year_id` (salinan folder lama di tahun lain wajar
 *     memuat NIK yang sama), dan peserta yang sedang diedit dikecualikan;
 *   - NIK dicocokkan persis setelah spasi di tepi dibuang;
 *   - dibatasi 5 baris; tahun tanpa folder hasilnya kosong;
 *   - hanya penulis (`profiler.write`); input divalidasi; database gagal = 500.
 */

const YEAR = "11111111-1111-4111-8111-111111111111";
const EMPTY_YEAR = "22222222-2222-4222-8222-222222222222";
const SELF = "30000000-0000-4000-8000-000000000001";
const MATCH = {
  id: "30000000-0000-4000-8000-000000000002",
  nama: "Reza Pratiwi",
  batch_name: "Batch Pagi",
};

const OTHER_YEAR_COPY = {
  id: "30000000-0000-4000-8000-000000000003",
  nama: "Reza Pratiwi",
  batch_name: "Batch 2027",
};
const PEOPLE = [
  { ...MATCH, id: SELF, nama: "Peserta Diedit" },
  MATCH,
  OTHER_YEAR_COPY,
  ...Array.from({ length: 6 }, (_, i) => ({
    ...MATCH,
    id: `30000000-0000-4000-8000-00000000001${i}`,
  })),
];
const FOLDERS = [
  { id: "f-1", name: "Batch Pagi", parent_id: null, year_id: YEAR },
  {
    id: "f-2",
    name: "Batch 2027",
    parent_id: null,
    year_id: "55555555-5555-4555-8555-555555555555",
  },
];

let broken = false;
let database: Server;
let profilerRouter: Hono;
const requests: URL[] = [];

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    requests.push(url);
    const json = (body: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET") {
      if (broken)
        return json({ code: "XX000", message: "relation exploded" }, 500);
      switch (url.pathname) {
        case "/rest/v1/profiler_years":
          return json([
            { id: FOLDERS[1]!.year_id, year: 2027, label: "2027" },
            { id: YEAR, year: 2026, label: "2026" },
            { id: EMPTY_YEAR, year: 2024, label: "2024" },
          ]);
        case "/rest/v1/profiler_folders":
          return json(FOLDERS);
        case "/rest/v1/profiler_team_history":
          return json([]);
        case "/rest/v1/profiler_peserta":
          return json(PEOPLE.map((row) => ({ ...row, tim: "Call", exits: [] })));
      }
    }
    json(
      { code: "E2E_DB_UNAVAILABLE", message: "Local gate-only fixture" },
      400,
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

function check(role: string, query: string) {
  const app = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  app.use("*", async (c, next) => {
    c.set("user", { id: "10000000-0000-4000-8000-000000000001" });
    c.set("profile", { role, status: "active", full_name: "NIK E2E" });
    c.set("token", "e2e-only");
    await next();
  });
  app.route("/v1/profiler", profilerRouter as never);
  return app.request(
    `http://local.test/v1/profiler/peserta/nik-check?${query}`,
  );
}

const pesertaQueries = () =>
  requests.filter((url) => url.pathname === "/rest/v1/profiler_peserta");

test("trainer: kolom ringkas, NIK persis, tahun itu saja, diri sendiri dikecualikan", async () => {
  const response = await check(
    "trainer",
    `nik=${encodeURIComponent(" 1572037 ")}&year_id=${YEAR}&exclude_id=${SELF}`,
  );
  expect(response.status).toBe(200);
  const { matches } = (await response.json()).data;
  expect(matches[0]).toEqual(MATCH);
  expect(matches).toHaveLength(5);
  const ids = matches.map((row: { id: string }) => row.id);
  expect(ids).not.toContain(SELF);
  expect(ids).not.toContain(OTHER_YEAR_COPY.id);

  const query = pesertaQueries().find((url) => url.searchParams.has("nik_ojk"));
  expect(query?.searchParams.get("select")?.replace(/\s/g, "")).toBe("id,nama");
  expect(query?.searchParams.get("nik_ojk")).toBe("eq.1572037");
});

test("tanpa exclude_id (peserta baru) tidak menyaring id", async () => {
  const response = await check("admin", `nik=1572037&year_id=${YEAR}`);
  expect((await response.json()).data.matches[0].id).toBe(SELF);
});

test("tahun tanpa folder: kosong", async () => {
  const response = await check("admin", `nik=1572037&year_id=${EMPTY_YEAR}`);
  expect(await response.json()).toEqual({
    success: true,
    data: { matches: [] },
  });
});

test("validasi input; leader dan agent ditolak", async () => {
  for (const query of [
    `nik=&year_id=${YEAR}`,
    `nik=${"9".repeat(51)}&year_id=${YEAR}`,
    "nik=1572037",
    "nik=1572037&year_id=bukan-uuid",
    `nik=1572037&year_id=${YEAR}&exclude_id=bukan-uuid`,
  ]) {
    const response = await check("admin", query);
    expect(response.status, query).toBe(400);
    expect((await response.json()).error?.code).toBe("VALIDATION_ERROR");
  }
  expect(requests).toHaveLength(0);

  for (const role of ["leader", "agent"]) {
    const denied = await check(role, `nik=1572037&year_id=${YEAR}`);
    expect(denied.status, role).toBe(403);
  }
});

test("database gagal: kegagalan, bukan 'tidak ada duplikat'", async () => {
  broken = true;
  const response = await check("admin", `nik=1572037&year_id=${YEAR}`);
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('"success":true');
});
