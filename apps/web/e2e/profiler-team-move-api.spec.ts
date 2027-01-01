import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { tnaApiRequest } from "./helpers/tnaApi";
import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
  sqlOne,
} from "./helpers/sidakRealBackend";

/**
 * Pindah tim mulai periode tertentu dan KTP per tahun (plan
 * `sidak-riwayat-tim.md`, tahap 2).
 *
 * Folder dibuat di tahun lalu (`prev`); tahun ini (`now`) melanjutkannya.
 * Folder A dan C di Tim Call, B di Tim Chat. Real JWT/Hono/PostgREST, loopback.
 */

test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`;
const now = Number(
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }).slice(0, 4),
);
const prev = now - 1;
const name = (key: string) => `e2e-pindah-${key}-${ns}`;

let app: Hono;
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
let leader: Awaited<ReturnType<typeof createUserWithJwt>>;
const created: { years: string[]; periods: string[] } = { years: [], periods: [] };
const yearIds: Record<number, string> = {};
const periodIds: Record<number, string> = {};
const folders: Record<string, string> = {};
const people: Record<string, string> = {};

type Body = Record<string, any>;

async function request(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
  token = trainer.token,
): Promise<{ status: number; body: Body }> {
  const response = await tnaApiRequest(app, `http://localhost/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

async function get(path: string, token?: string): Promise<any> {
  const { status, body } = await request("GET", path, undefined, token);
  expect(status, JSON.stringify(body)).toBe(200);
  return body.data;
}

const move = (
  who: string[],
  folder: string,
  effectiveFrom: { year: number; month: number } | null | undefined,
  tim?: string,
) =>
  request("POST", "/profiler/peserta/move", {
    peserta_ids: who.map((key) => people[key]!),
    target_batch_name: name(folder),
    ...(effectiveFrom === undefined ? {} : { effective_from: effectiveFrom }),
    ...(tim ? { tim } : {}),
  });

/** Nama pendek peserta uji di satu folder, untuk satu tahun KTP. */
async function members(folder: string, year?: number, token?: string) {
  const query = year ? `?year_id=${yearIds[year]}` : "";
  const rows: Body[] = await get(
    `/profiler/peserta/batch/${name(folder)}${query}`,
    token,
  );
  const keyOf = Object.fromEntries(
    Object.entries(people).map(([key, id]) => [id, key]),
  );
  return rows.map((row) => keyOf[row.id]).sort();
}

const history = () =>
  runSql(
    env,
    `SELECT f.name || '|' || coalesce(h.tim, '-') || '|' || h.last_year || '-' || h.last_month
     FROM profiler_team_history h JOIN profiler_folders f ON f.id = h.folder_id
     WHERE h.peserta_id = ${quoted(people.moved!)} ORDER BY h.last_year, h.last_month;`,
  );

function getOrCreate(kind: "years" | "periods", select: string, insert: string) {
  const existing = runSql(env, select);
  if (existing) return existing;
  const id = sqlOne(env, insert);
  created[kind].push(id);
  return id;
}

function addFolder(key: string, parent?: string) {
  folders[key] = sqlOne(
    env,
    `INSERT INTO profiler_folders (name, year_id, parent_id) VALUES (${quoted(name(key))}, ${quoted(yearIds[prev]!)}, ${parent ? quoted(folders[parent]!) : "NULL"}) RETURNING id;`,
  );
}

function addPerson(key: string, folder: string, tim: string, joined = "2020-01-01") {
  people[key] = sqlOne(
    env,
    `INSERT INTO profiler_peserta (batch_name, nama, tim, jabatan, nomor_urut, bergabung_date, nik_ojk)
     VALUES (${quoted(name(folder))}, ${quoted(`${key} ${ns}`)}, ${quoted(tim)}, 'cca', 1, ${quoted(joined)}, ${quoted(`NIK-${key}-${ns}`)}) RETURNING id;`,
  );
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
  trainer = await createUserWithJwt(env, "trainer", `pindah-${ns}`);
  leader = await createUserWithJwt(env, "leader", `pindah-${ns}`);
  for (const year of [prev, now])
    yearIds[year] = getOrCreate(
      "years",
      `SELECT id FROM profiler_years WHERE year=${year};`,
      `INSERT INTO profiler_years (year, label) VALUES (${year}, 'Tahun ${year}') RETURNING id;`,
    );
  for (const month of [1, 2])
    periodIds[month] = getOrCreate(
      "periods",
      `SELECT id FROM qa_periods WHERE year=${now} AND month=${month};`,
      `INSERT INTO qa_periods (month, year) VALUES (${month}, ${now}) RETURNING id;`,
    );
  addFolder("call");
  addFolder("chat");
  addFolder("A", "call");
  addFolder("C", "call");
  addFolder("B", "chat");
  addFolder("kosong", "chat");
  addPerson("moved", "A", "Call");
  addPerson("stay", "A", "Call");
  addPerson("left", "A", "Call");
  addPerson("joined", "A", "Call", `${now}-01-01`);
  addPerson("solo", "C", "Call");
  addPerson("chatter", "B", "Chat");
  runSql(
    env,
    `INSERT INTO profiler_employment_events (peserta_id, actor_id, effective_date, action, expected_version)
     VALUES (${quoted(people.left!)}, ${quoted(trainer.userId)}, '${prev}-12-31', 'schedule', 0);`,
  );

  const groupId = sqlOne(
    env,
    `INSERT INTO access_groups (name, scope_type, is_active) VALUES (${quoted(name("grup"))}, 'union', true) RETURNING id;`,
  );
  const requestId = sqlOne(
    env,
    `INSERT INTO leader_access_requests (leader_user_id, module, status) VALUES (${quoted(leader.userId)}, 'ktp', 'approved') RETURNING id;`,
  );
  runSql(
    env,
    `INSERT INTO access_group_items (access_group_id, field_name, field_value, is_active) VALUES (${quoted(groupId)}, 'batch_name', ${quoted(name("B"))}, true);
     INSERT INTO leader_access_request_groups (request_id, access_group_id) VALUES (${quoted(requestId)}, ${quoted(groupId)});`,
  );

  app = (await import("../../api/src/app")).default as unknown as Hono;
  await resetSidakReferenceCache();
});

test.afterAll(async () => {
  for (const id of Object.values(people))
    runSql(
      env,
      `DELETE FROM profiler_employment_events WHERE peserta_id=${quoted(id)};
       DELETE FROM profiler_resignations WHERE peserta_id=${quoted(id)};
       DELETE FROM profiler_peserta WHERE id=${quoted(id)};`,
    );
  if (leader)
    runSql(
      env,
      `DELETE FROM leader_access_requests WHERE leader_user_id=${quoted(leader.userId)};`,
    );
  runSql(
    env,
    `DELETE FROM access_groups WHERE name=${quoted(name("grup"))};
     DELETE FROM profiler_folders WHERE name LIKE 'e2e-pindah-%-${ns}' AND parent_id IS NOT NULL;
     DELETE FROM profiler_folders WHERE name LIKE 'e2e-pindah-%-${ns}';`,
  );
  if (created.years.length)
    runSql(
      env,
      `DELETE FROM profiler_years WHERE id IN (${created.years.map(quoted).join(",")});`,
    );
  if (created.periods.length)
    runSql(
      env,
      `DELETE FROM qa_periods WHERE id IN (${created.periods.map(quoted).join(",")});`,
    );
  for (const user of [trainer, leader].filter(Boolean)) {
    const { error } = await createAdmin(env).auth.admin.deleteUser(user.userId);
    expect(error).toBeNull();
  }
});

async function folderRows(token?: string): Promise<Record<string, Body>> {
  const rows: Body[] = await get("/profiler/folders", token);
  return Object.fromEntries(
    rows
      .filter((row) => row.name.endsWith(ns))
      .map((row) => [row.name.slice("e2e-pindah-".length, -(ns.length + 1)), row]),
  );
}

test("tahun baru melanjutkan tahun lalu, kecuali yang sudah keluar", async () => {
  expect(await members("A", prev)).toEqual(["left", "moved", "stay"]);
  expect(await members("A", now)).toEqual(["joined", "moved", "stay"]);
  expect(await members("A")).toEqual(["joined", "moved", "stay"]);

  const rows = await folderRows();
  for (const key of ["call", "A", "C", "B", "kosong"])
    expect([...rows[key]!.year_ids].sort(), key).toEqual(
      [yearIds[prev]!, yearIds[now]!].sort(),
    );
  expect(rows.B!.tim).toBe("Chat");
  expect(rows.kosong!.tim).toBe("Chat");

  // Status arsip dihitung per 31 Desember: hari terakhirnya masih bekerja.
  const archived: Body[] = await get(
    `/profiler/peserta/batch/${name("A")}?year_id=${yearIds[prev]}`,
  );
  expect(
    archived.find((row) => row.id === people.left)!.employment.status,
  ).toBe("scheduled");
  const counts = await get(`/profiler/counts?year_id=${yearIds[prev]}`);
  expect(counts[name("A")]).toBe(3);
});

test("periode mulai wajib dipilih dan kesalahan dijelaskan", async () => {
  const missing = await move(["moved"], "B", undefined);
  expect(missing.status).toBe(400);
  expect(missing.body.error.code).toBe("VALIDATION_ERROR");

  const noYear = await move(["moved"], "B", { year: now + 1, month: 1 });
  expect(noYear.status).toBe(400);
  expect(noYear.body.error.message).toContain(`Tambahkan tahun ${now + 1}`);

  const noFolder = await move(["moved"], "tidak-ada", { year: now, month: 2 });
  expect(noFolder.status).toBe(400);
  expect(noFolder.body.error.message).toBe("Folder tujuan tidak ditemukan.");
  expect(history()).toBe("");
});

test.describe("setelah pindah mulai Februari", () => {
  test("susunan tahun lalu tidak berubah, tahun ini memakai tim baru", async () => {
    const result = await move(
      ["moved", "solo"],
      "B",
      { year: now, month: 2 },
      "Chat",
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body.data.moved).toBe(2);
    expect(history()).toBe(`${name("A")}|Call|${now}-1`);

    expect(await members("A", prev)).toEqual(["left", "moved", "stay"]);
    expect(await members("A")).toEqual(["joined", "stay"]);
    expect(await members("B")).toEqual(["chatter", "moved", "solo"]);
    expect(await members("B", prev)).toEqual(["chatter"]);

    const old = (
      await get(`/profiler/peserta/batch/${name("A")}?year_id=${yearIds[prev]}`)
    ).find((row: Body) => row.id === people.moved);
    expect(old).toMatchObject({ batch_name: name("A"), tim: "Call" });

    const rows = await folderRows();
    expect(rows.C!.year_ids).toEqual([yearIds[prev]]);
    expect(rows.kosong!.year_ids).toHaveLength(2);
  });

  test("pencarian dan cek NIK mengikuti tahun yang dipilih", async () => {
    for (const [year, folder] of [[prev, "A"], [now, "B"]] as const) {
      const found = await get(
        `/profiler/peserta/search?q=${encodeURIComponent(`moved ${ns}`)}&year_id=${yearIds[year]}`,
      );
      expect(found.items.map((row: Body) => row.batch_name)).toEqual([
        name(folder),
      ]);
    }
    const nik = (key: string, year: number) =>
      get(
        `/profiler/peserta/nik-check?nik=NIK-${key}-${ns}&year_id=${yearIds[year]}`,
      );
    expect((await nik("left", prev)).matches).toHaveLength(1);
    expect((await nik("left", now)).matches).toHaveLength(0);
  });

  test("leader melihat orangnya di setiap tahun, tanpa orang lain", async () => {
    const years: Body[] = await get("/profiler/years", leader.token);
    expect(years.map((year) => year.id)).toEqual(
      expect.arrayContaining([yearIds[prev], yearIds[now]]),
    );
    const rows = await folderRows(leader.token);
    expect(Object.keys(rows).sort()).toEqual(["A", "B", "C", "call", "chat"]);
    expect(rows.A!.year_ids).toEqual([yearIds[prev]]);
    expect(await members("A", prev, leader.token)).toEqual(["moved"]);
    expect(await members("A", now, leader.token)).toEqual([]);
    const counts = await get(
      `/profiler/counts?year_id=${yearIds[prev]}`,
      leader.token,
    );
    expect(counts[name("A")]).toBe(1);
  });

  test("folder yang masih dipakai riwayat tidak bisa dihapus", async () => {
    const result = await request("DELETE", `/profiler/folders/${folders.C}`);
    expect(result.status).toBe(409);
    expect(result.body.error).toMatchObject({ code: "FOLDER_IN_HISTORY" });
    expect(result.body.error.message).toContain("riwayat");
    expect(
      sqlOne(
        env,
        `SELECT count(*) FROM profiler_folders WHERE id=${quoted(folders.C!)};`,
      ),
    ).toBe("1");
  });

  test("pilihan folder SIDAK mengikuti rentang bulan", async () => {
    const own = (rows: Body[]) =>
      rows
        .filter((row) => row.name.endsWith(ns))
        .map((row) => row.name.slice("e2e-pindah-".length, -(ns.length + 1)))
        .sort();
    for (const [month, expected] of [
      [1, ["A", "B", "C", "call", "chat", "kosong"]],
      [2, ["A", "B", "call", "chat", "kosong"]],
    ] as const) {
      const range = {
        service_type: "call",
        year: String(now),
        startMonth: String(month),
        endMonth: String(month),
      };
      for (const extra of [[], [["folder_ids", folders.B!]]]) {
        const data = await get(
          `/sidak/dashboard?${new URLSearchParams([...Object.entries(range), ...extra])}`,
        );
        expect(own(data.folders)).toEqual(expected);
      }
      const ranking = await get(
        `/sidak/ranking?${new URLSearchParams({ ...range, period: "range", folder: "ALL" })}`,
      );
      expect(own(ranking.folders)).toEqual(expected);
    }
  });

  test("daftar agen input membawa tim per periode yang berbeda", async () => {
    const data = await get(`/sidak/agents?year=${now}`);
    const byId = Object.fromEntries(data.agents.map((a: Body) => [a.id, a]));
    expect(byId[people.moved!]).toMatchObject({ batch_name: name("B") });
    expect(byId[people.moved!].teamByPeriod[periodIds[1]!]).toEqual({
      batch_name: name("A"),
      tim: "Call",
    });
    expect(byId[people.moved!].teamByPeriod[periodIds[2]!]).toBeUndefined();
    expect(byId[people.stay!].teamByPeriod).toBeUndefined();
  });

  test("perpindahan lebih awal dari yang tercatat ditolak", async () => {
    const result = await move(["moved"], "C", { year: now, month: 1 });
    expect(result.status).toBe(400);
    expect(result.body.error.message).toContain("sudah tercatat");
    expect(await members("B")).toContain("moved");
  });

  test("periode yang sama lagi mengoreksi, kembali ke tim awal membatalkan", async () => {
    expect((await move(["moved"], "C", { year: now, month: 2 }, "Call")).status).toBe(200);
    expect(history()).toBe(`${name("A")}|Call|${now}-1`);
    expect(await members("C")).toEqual(["moved"]);

    expect((await move(["moved"], "A", { year: now, month: 2 }, "Call")).status).toBe(200);
    expect(history()).toBe("");
    expect(await members("A")).toEqual(["joined", "moved", "stay"]);
  });

  test("betulkan semua periode mengubah tahun lalu juga", async () => {
    expect((await move(["moved"], "B", null, "Chat")).status).toBe(200);
    expect(history()).toBe("");
    expect(await members("B", prev)).toEqual(["chatter", "moved"]);
  });
});

test("fungsi pindah hanya untuk backend", () => {
  expect(
    runSql(
      env,
      `SELECT string_agg(r.rolname, ',' ORDER BY r.rolname)
       FROM pg_roles r
       WHERE r.rolname IN ('anon','authenticated','service_role')
         AND has_function_privilege(r.rolname, 'public.move_profiler_peserta(uuid[],uuid,text,integer,integer,uuid)', 'EXECUTE');`,
    ),
  ).toBe("service_role");
});
