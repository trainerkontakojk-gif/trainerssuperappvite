import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

/**
 * `DELETE /profiler/folders/:id` dan `DELETE /profiler/years/:id` (keputusan
 * Fajar 2026-12-09: folder berisi peserta tidak bisa dihapus).
 *
 * `profiler_peserta.batch_name` ber-`ON DELETE CASCADE` ke folder, dan
 * `qa_temuan` ber-cascade ke peserta, jadi menghapus folder (atau tim/tahun di
 * atasnya) dulu ikut menghapus peserta dan seluruh temuan QA mereka. Kontrak:
 *   - folder, tim (lewat subfolder), atau tahun yang masih berisi peserta
 *     ditolak 409 FOLDER_NOT_EMPTY dan tidak ada DELETE yang dikirim;
 *   - yang kosong dihapus, tanpa pernah menghapus baris peserta;
 *   - yang masih dipakai riwayat perpindahan tim ditolak 409 FOLDER_IN_HISTORY
 *     (tahap 2 `sidak-riwayat-tim.md`); riwayat yang gagal dibaca = gagal;
 *   - folder tak dikenal 404; hitungan peserta gagal = gagal, bukan dihapus.
 */

const YEAR_FULL = "11111111-1111-4111-8111-111111111111";
const YEAR_EMPTY = "22222222-2222-4222-8222-222222222222";
const YEAR_BROKEN = "33333333-3333-4333-8333-333333333333";
const TEAM_FULL = "a0000000-0000-4000-8000-000000000001";
const BATCH_FULL = "a0000000-0000-4000-8000-000000000002";
const BATCH_EMPTY = "a0000000-0000-4000-8000-000000000003";
const TEAM_EMPTY = "a0000000-0000-4000-8000-000000000004";
const TEAM_OTHER_YEAR = "a0000000-0000-4000-8000-000000000005";
const BATCH_BROKEN = "a0000000-0000-4000-8000-000000000006";
const BATCH_FORMER = "a0000000-0000-4000-8000-000000000007";
const BATCH_HISTORY_BROKEN = "a0000000-0000-4000-8000-000000000008";
const UNKNOWN = "a0000000-0000-4000-8000-0000000000ff";

const FOLDERS = [
  { id: TEAM_FULL, name: "Tim Call", parent_id: null, year_id: YEAR_FULL },
  {
    id: BATCH_FULL,
    name: "Batch Isi",
    parent_id: TEAM_FULL,
    year_id: YEAR_FULL,
  },
  {
    id: BATCH_EMPTY,
    name: "Batch Kosong",
    parent_id: TEAM_FULL,
    year_id: YEAR_FULL,
  },
  { id: TEAM_EMPTY, name: "Tim Email", parent_id: null, year_id: YEAR_FULL },
  {
    id: TEAM_OTHER_YEAR,
    name: "Tim Lama",
    parent_id: null,
    year_id: YEAR_EMPTY,
  },
  {
    id: BATCH_BROKEN,
    name: "Batch Rusak",
    parent_id: null,
    year_id: YEAR_BROKEN,
  },
  {
    id: BATCH_FORMER,
    name: "Batch Lama",
    parent_id: null,
    year_id: YEAR_BROKEN,
  },
  {
    id: BATCH_HISTORY_BROKEN,
    name: "Batch Riwayat Rusak",
    parent_id: null,
    year_id: YEAR_BROKEN,
  },
];

let database: Server;
let profilerRouter: Hono;
const requests: Array<{ method: string; url: URL }> = [];

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";
    requests.push({ method, url });
    if (method === "GET" && url.pathname === "/rest/v1/profiler_folders") {
      res.writeHead(200, {
        "content-type": "application/json",
        "content-range": `0-${FOLDERS.length - 1}/${FOLDERS.length}`,
      });
      return res.end(JSON.stringify(FOLDERS));
    }
    if (
      (method === "HEAD" || method === "GET") &&
      url.pathname === "/rest/v1/profiler_peserta"
    ) {
      const filter = url.searchParams.get("batch_name") ?? "";
      if (filter.includes('"Batch Rusak"')) {
        res.writeHead(500, { "content-type": "application/json" });
        return res.end(JSON.stringify({ code: "XX000", message: "boom" }));
      }
      const count = filter.includes('"Batch Isi"') ? 3 : 0;
      res.writeHead(200, {
        "content-type": "application/json",
        "content-range": `*/${count}`,
      });
      return res.end(method === "HEAD" ? undefined : "[]");
    }
    if (method === "HEAD" && url.pathname === "/rest/v1/profiler_team_history") {
      const filter = url.searchParams.get("folder_id") ?? "";
      if (filter.includes(BATCH_HISTORY_BROKEN)) {
        res.writeHead(500, { "content-type": "application/json" });
        return res.end();
      }
      res.writeHead(200, {
        "content-type": "application/json",
        "content-range": `*/${filter.includes(BATCH_FORMER) ? 2 : 0}`,
      });
      return res.end();
    }
    if (
      method === "DELETE" &&
      (url.pathname === "/rest/v1/profiler_folders" ||
        url.pathname === "/rest/v1/profiler_years")
    ) {
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ code: "E2E_DB_UNAVAILABLE", message: "fixture" }));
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
});

function remove(path: string) {
  const app = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  app.use("*", async (c, next) => {
    c.set("user", {
      id: "10000000-0000-4000-8000-000000000001",
      email: "t@local.test",
    });
    c.set("profile", {
      role: "trainer",
      status: "active",
      full_name: "Hapus E2E",
    });
    c.set("token", "e2e-only");
    await next();
  });
  app.route("/v1/profiler", profilerRouter as never);
  return app.request(`http://local.test/v1/profiler${path}`, {
    method: "DELETE",
  });
}

const deletes = () => requests.filter((r) => r.method === "DELETE");
const countFilter = () =>
  requests
    .find((r) => r.url.pathname === "/rest/v1/profiler_peserta")
    ?.url.searchParams.get("batch_name");

test("folder berisi peserta ditolak 409 dan tidak ada yang dihapus", async () => {
  const response = await remove(`/folders/${BATCH_FULL}`);
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body.error.code).toBe("FOLDER_NOT_EMPTY");
  expect(body.error.message).toContain("3 peserta");
  expect(deletes()).toHaveLength(0);
});

test("tim yang subfoldernya berisi peserta ditolak; hitungan mencakup tim dan semua subfolder", async () => {
  const response = await remove(`/folders/${TEAM_FULL}`);
  expect(response.status).toBe(409);
  expect(countFilter()).toBe('in.("Tim Call","Batch Isi","Batch Kosong")');
  expect(deletes()).toHaveLength(0);
});

test("folder dan tim kosong dihapus tanpa pernah menghapus baris peserta", async () => {
  for (const id of [BATCH_EMPTY, TEAM_EMPTY]) {
    requests.length = 0;
    const response = await remove(`/folders/${id}`);
    expect(response.status, id).toBe(200);
    expect(deletes().map((r) => r.url.pathname)).toEqual([
      "/rest/v1/profiler_folders",
    ]);
    expect(deletes()[0]?.url.searchParams.get("id")).toBe(`eq.${id}`);
  }
});

test("tahun berisi peserta ditolak; tahun tanpa peserta dihapus", async () => {
  const full = await remove(`/years/${YEAR_FULL}`);
  expect(full.status).toBe(409);
  expect((await full.json()).error.code).toBe("FOLDER_NOT_EMPTY");
  expect(deletes()).toHaveLength(0);

  requests.length = 0;
  const empty = await remove(`/years/${YEAR_EMPTY}`);
  expect(empty.status).toBe(200);
  expect(deletes().map((r) => r.url.pathname)).toEqual([
    "/rest/v1/profiler_years",
  ]);
});

test("folder tak dikenal 404; hitungan gagal tidak berubah jadi penghapusan", async () => {
  const unknown = await remove(`/folders/${UNKNOWN}`);
  expect(unknown.status).toBe(404);
  expect(deletes()).toHaveLength(0);

  requests.length = 0;
  const broken = await remove(`/folders/${BATCH_BROKEN}`);
  expect(broken.status).toBeGreaterThanOrEqual(500);
  expect(await broken.text()).not.toContain('"success":true');
  expect(deletes()).toHaveLength(0);
});

test("folder yang masih dipakai riwayat perpindahan ditolak 409", async () => {
  const former = await remove(`/folders/${BATCH_FORMER}`);
  expect(former.status).toBe(409);
  expect((await former.json()).error.code).toBe("FOLDER_IN_HISTORY");

  const broken = await remove(`/folders/${BATCH_HISTORY_BROKEN}`);
  expect(broken.status).toBeGreaterThanOrEqual(500);
  expect(deletes()).toHaveLength(0);
});
