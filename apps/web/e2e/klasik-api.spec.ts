import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type {
  KlasikApplication,
  KlasikCase,
  KlasikCaseInput,
  KlasikPackage,
} from "@trainers/types";
import type { Hono } from "hono";
import { companyCase, deceasedCase, personCase } from "./helpers/klasikCases";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
  runSql,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Pengaturan dan latihan KLASIK: API nyata in-process + Supabase lokal.
 * Kontrak: plans/markdown/klasik-pengaturan.md.
 */
test.describe.configure({ mode: "serial" });

const env = readLoopbackEnv();
const ns = randomUUID().slice(0, 8);
type Identity = Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let manager: Identity;
let otherManager: Identity;
const caseIds: string[] = [];
const packageIds: string[] = [];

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

async function addCase(input: KlasikCaseInput): Promise<KlasikCase> {
  const { status, body } = await api(manager, "/cases", "POST", input);
  expect(status, JSON.stringify(body)).toBe(200);
  caseIds.push(body.data.id);
  return body.data;
}
async function addPackage(ids: string[]): Promise<KlasikPackage> {
  const { status, body } = await api(manager, "/packages", "POST", {
    title: `Paket ${ns}`,
    caseIds: ids,
  });
  expect(status, JSON.stringify(body)).toBe(200);
  packageIds.push(body.data.id);
  return body.data;
}
async function openPackage(id: string): Promise<KlasikApplication[]> {
  const { status, body } = await api(manager, `/packages/${id}/applications`);
  expect(status, JSON.stringify(body)).toBe(200);
  return body.data;
}
const dukcapil = (application: KlasikApplication, parameter: string) =>
  application.dukcapil?.find((row) => row.parameter === parameter)?.result;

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
  manager = await createUserWithJwt(env, "admin", `klasik-${ns}`);
  otherManager = await createUserWithJwt(env, "admin", `klasik-lain-${ns}`);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  await admin.from("klasik_packages").delete().in("id", packageIds);
  await admin.from("klasik_cases").delete().in("id", caseIds);
  for (const identity of [manager, otherManager])
    if (identity) await admin.auth.admin.deleteUser(identity.userId);
});

test("tabel kasus dan paket tertutup untuk browser", async () => {
  expect(
    runSql(
      env,
      `SELECT count(*) FROM pg_class c
       CROSS JOIN (VALUES ('anon'), ('authenticated')) r(role)
       CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
       WHERE c.oid IN ('public.klasik_cases'::regclass, 'public.klasik_packages'::regclass)
         AND (has_table_privilege(r.role, c.oid, p.priv) OR NOT c.relrowsecurity)`,
    ),
  ).toBe("0");
  const browser = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${manager.token}` } },
  });
  for (const table of ["klasik_cases", "klasik_packages"])
    expect((await browser.from(table).select("id")).error?.code).toBe("42501");
});

test("daftar bersama: akun lain bisa mengubah, simpanan usang ditolak", async () => {
  const created = await addCase(personCase({ title: `Bersama ${ns}` }));
  expect(created).toMatchObject({ isActive: true, version: 1 });

  const { body: settings } = await api(otherManager, "/settings");
  expect(settings.data.cases).toContainEqual(created);

  const update = (identity: Identity, title: string) =>
    api(identity, `/cases/${created.id}`, "PUT", {
      version: 1,
      input: personCase({ title }),
    });
  const saved = await update(otherManager, `Diubah ${ns}`);
  expect(saved.body.data).toMatchObject({ title: `Diubah ${ns}`, version: 2 });
  const stale = await update(manager, `Usang ${ns}`);
  expect(stale.status).toBe(409);
  expect(stale.body.error.code).toBe("KLASIK_CASE_CHANGED");

  const paket = await addPackage([created.id]);
  const change = (title: string) =>
    api(manager, `/packages/${paket.id}`, "PUT", {
      version: 1,
      input: { title, caseIds: [created.id] },
    });
  expect((await change("Baru")).body.data.version).toBe(2);
  expect((await change("Usang")).status).toBe(409);

  expect((await api(manager, `/cases/${created.id}`, "DELETE")).status).toBe(
    200,
  );
  expect(await openPackage(paket.id)).toEqual([]);
  expect((await update(manager, "Hilang")).status).toBe(404);
});

test("data yang bisa milik orang sungguhan ditolak", async () => {
  const base = personCase();
  const invalid: [Partial<typeof base.data>, RegExp][] = [
    [{ nik: "3404011703930003" }, /diawali 99/],
    [{ phone: "081234567890" }, /diawali 0800/],
    [{ email: "bagas@gmail.com" }, /@example\.com/],
    [{ regency: "Kota Bandung" }, /tidak ada di provinsi/],
    [{ province: "constructor" }, /Pilih provinsi/],
  ];
  for (const [data, message] of invalid) {
    const { status, body } = await api(
      manager,
      "/cases",
      "POST",
      personCase({ data: { ...base.data, ...data } }),
    );
    expect(status).toBe(400);
    expect(body.error.message).toMatch(message);
  }
  const conflict = await api(
    manager,
    "/cases",
    "POST",
    deceasedCase({ irregularities: ["akta-kematian-kosong", "nama-beda"] }),
  );
  expect(conflict.status).toBe(400);
  const unknown = await api(manager, "/packages", "POST", {
    title: "Kasus tidak ada",
    caseIds: [randomUUID()],
  });
  expect(unknown.status).toBe(400);
});

test("antrean mengikuti urutan paket dan tidak membawa kunci jawaban", async () => {
  const secret = `Rahasia ${ns}`;
  const [blurred, off, walkIn, company] = [
    await addCase(
      personCase({
        title: secret,
        irregularities: ["ktp-buram"],
        explanation: secret,
      }),
    ),
    await addCase(personCase()),
    await addCase(personCase({ channel: "WI" })),
    await addCase(companyCase({ irregularities: ["akta-perubahan-kosong"] })),
  ];
  await api(manager, `/cases/${off.id}/active`, "PUT", { isActive: false });
  const paket = await addPackage([company.id, off.id, walkIn.id, blurred.id]);

  const applications = await openPackage(paket.id);
  expect(applications.map(({ id }) => id)).toEqual([company.id, blurred.id]);
  expect(applications[0].registration).toMatch(/^OL\/BU\/DPLK\/\d{6}\/\d{14}$/);
  expect(applications[0].files?.map(({ file }) => file)).toEqual([
    "NPWP badan usaha.pdf",
    "Akta pendirian.pdf",
  ]);
  const sent = JSON.stringify(applications);
  for (const leak of [secret, "irregularities", "explanation", "ktp-buram"])
    expect(sent).not.toContain(leak);

  const { body } = await api(manager, "/packages");
  expect(body.data).toContainEqual({
    id: paket.id,
    title: paket.title,
    caseCount: 2,
  });
});

test("Dukcapil mengikuti data yang diketik; alamat lengkap bernilai 60-80", async () => {
  const base = personCase();
  const [short, full, name, birth] = [
    await addCase(base),
    await addCase(
      personCase({ data: { ...base.data, addressStyle: "lengkap" } }),
    ),
    await addCase(personCase({ irregularities: ["nama-beda"] })),
    await addCase(personCase({ irregularities: ["tanggal-lahir-beda"] })),
  ];
  const [a, b, c, d] = await openPackage(
    (await addPackage([short.id, full.id, name.id, birth.id])).id,
  );

  expect(dukcapil(a, "Alamat")).toBe("Sesuai (100)");
  const score = Number(dukcapil(b, "Alamat")?.match(/\((\d+)\)/)?.[1]);
  expect(score).toBeGreaterThanOrEqual(60);
  expect(score).toBeLessThanOrEqual(80);
  expect(dukcapil(b, "Nama Lengkap")).toBe("Sesuai (100)");
  const address = (item: KlasikApplication) =>
    item.fields.find(({ label }) => label === "Alamat Debitur")?.value;
  expect(address(a)).toBe("JL. KENANGA NO. 21");
  expect(address(b)).toContain("RT/RW 002/004");
  expect(address(b)).toContain("KEC. DEPOK");
  // KTP tetap memisahkan alamat dari RT/RW, kelurahan, dan kecamatan.
  expect(b.photos[0]).toMatchObject({
    card: { street: "JL. KENANGA NO. 21", rtRw: "002/004", district: "DEPOK" },
  });

  expect(dukcapil(c, "Nama Lengkap")).toMatch(/^Tidak Sesuai/);
  expect(c.photos[0]).not.toMatchObject({ card: { name: c.name } });
  expect(dukcapil(d, "Tanggal Lahir")).toBe("Tidak Sesuai");
  expect(dukcapil(d, "Nama Lengkap")).toBe("Sesuai (100)");

  // Nilai alamat yang rendah bukan alasan menolak.
  const review = await api(manager, `/cases/${full.id}/review`, "POST", {
    version: 1,
    decision: "approved",
    dukcapilChecked: true,
    reasons: [],
  });
  expect(review.body.data.passed).toBe(true);
  expect(review.body.data.explanation).toContain("alamat");
});

test("penilaian dihitung server dan menolak kasus yang sudah berubah", async () => {
  const item = await addCase(
    personCase({ irregularities: ["nama-beda", "jari-salah"] }),
  );
  const review = (reasons: string[], extra = {}) =>
    api(manager, `/cases/${item.id}/review`, "POST", {
      version: 1,
      decision: "rejected",
      dukcapilChecked: true,
      reasons,
      ...extra,
    });
  const expected = [
    "Data dan Dokumen Berbeda",
    "Dokumen Tidak Sesuai Ketentuan",
  ];
  const passed = async (...args: Parameters<typeof review>) =>
    (await review(...args)).body.data.passed;
  expect(await passed(expected)).toBe(true);
  expect(await passed([...expected, "Data Tidak Tervalidasi Dukcapil"])).toBe(
    true,
  );
  expect(await passed([expected[0]])).toBe(false);
  expect(await passed([...expected, "Lainnya"])).toBe(false);
  expect(await passed(expected, { dukcapilChecked: false })).toBe(false);
  expect(await passed([], { decision: "approved" })).toBe(false);

  const stale = await review(expected, { version: 2 });
  expect(stale.status).toBe(409);
  expect(stale.body.error.code).toBe("KLASIK_CASE_CHANGED");
});

test("pratinjau tidak menyimpan apa pun", async () => {
  const count = () => runSql(env, "SELECT count(*) FROM public.klasik_cases");
  const before = count();
  const { status, body } = await api(manager, "/cases/preview", "POST", {
    number: null,
    input: deceasedCase({ irregularities: ["hubungan-keluarga-kosong"] }),
  });
  expect(status).toBe(200);
  expect(body.data.registration).toMatch(/^OL\/MD\/DPLK\/\d{6}\/BARU$/);
  expect(body.data.files.map(({ file }: { file: string }) => file)).toEqual([
    "Akta kematian.pdf",
  ]);
  expect(count()).toBe(before);
});

test("migrasi mengisi enam kasus contoh yang lolos aturan sekarang", async () => {
  const { body } = await api(manager, "/settings");
  const { klasikCaseInputSchema } = await import("@trainers/types");
  const samples = (body.data.cases as KlasikCase[]).filter(({ id }) =>
    id.startsWith("5a1c0000-"),
  );
  expect(samples).toHaveLength(6);
  for (const {
    id: _id,
    number: _number,
    isActive: _isActive,
    version: _version,
    createdAt: _createdAt,
    ...input
  } of samples)
    expect(klasikCaseInputSchema.parse(input)).toEqual(input);
  expect(
    (body.data.packages as KlasikPackage[]).filter(({ id }) =>
      id.startsWith("5a1c0000-"),
    ),
  ).toHaveLength(2);
});

test("riwayat privat memulihkan keputusan dan menolak penimpaan", async () => {
  const item = await addCase(personCase());
  const pack = await addPackage([item.id]);
  const id = randomUUID();
  const path = "/sessions/" + id;
  const input = {
    packageId: pack.id,
    participantName: "Peserta A",
    caseId: item.id,
    version: item.version,
    decision: "approved",
    dukcapilChecked: true,
    rejections: [],
  };
  const saved = await api(manager, path, "POST", input);
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect((await api(manager, path, "POST", input)).status).toBe(200);
  expect(
    (await api(manager, path, "POST", { ...input, dukcapilChecked: false }))
      .status,
  ).toBe(409);
  expect((await api(otherManager, path)).status).toBe(404);
  expect((await api(otherManager, "/sessions")).body.data).toEqual([]);
  const result = (await api(manager, path)).body.data;
  expect(result.entries).toHaveLength(1);
  expect(result.entries[0]).toMatchObject({
    caseId: item.id,
    decision: "approved",
  });
  expect(JSON.stringify(result)).not.toMatch(
    /irregularities|explanation|documents/,
  );
  expect((await api(manager, "/sessions")).body.data[0].id).toBe(id);
  expect(
    (
      await api(manager, "/sessions/" + randomUUID(), "POST", {
        ...input,
        caseId: randomUUID(),
      })
    ).status,
  ).toBe(409);
  expect(
    runSql(
      env,
      "select relrowsecurity and not has_table_privilege('anon',oid,'select') and not has_table_privilege('authenticated',oid,'select') from pg_class where oid='public.klasik_sessions'::regclass",
    ),
  ).toBe("t");
});

test("riwayat mengurutkan dua keputusan dan mengunci latihan saat kasus berubah", async () => {
  const first = await addCase(personCase());
  const second = await addCase(personCase({ irregularities: ["ktp-buram"] }));
  const pack = await addPackage([first.id, second.id]);
  const input = {
    packageId: pack.id,
    participantName: null,
    caseId: first.id,
    version: first.version,
    decision: "approved",
    dukcapilChecked: true,
    rejections: [],
  };
  const path = "/sessions/" + randomUUID();
  const other = "/sessions/" + randomUUID();
  for (const target of [path, other])
    expect((await api(manager, target, "POST", input)).status).toBe(200);
  const rejection = {
    ...input,
    caseId: second.id,
    version: second.version,
    decision: "rejected",
    rejections: [{ reason: "Dokumen Tidak Jelas", note: "Foto buram" }],
  };
  expect(
    (await api(manager, path, "POST", { ...rejection, rejections: [] })).status,
  ).toBe(400);
  expect((await api(manager, path, "POST", rejection)).status).toBe(200);
  const result = (await api(manager, path)).body.data;
  expect(result.completed).toBe(2);
  expect(result.entries.map((e: { caseId: string }) => e.caseId)).toEqual(
    pack.caseIds,
  );
  expect(result.entries[1].rejections).toEqual(rejection.rejections);
  expect(
    (
      await api(otherManager, "/cases/" + first.id, "PUT", {
        version: first.version,
        input: personCase({ title: "Versi baru" }),
      })
    ).status,
  ).toBe(200);
  expect((await api(manager, other, "POST", rejection)).status).toBe(409);
  expect((await api(manager, other)).body.data.completed).toBe(1);
  expect(JSON.stringify(result)).not.toMatch(/passed|points|explanation/);
  const report = await api(manager, path + "/report");
  expect(report.status).toBe(200);
  expect(
    report.body.data.map((row: { passed: boolean }) => row.passed),
  ).toEqual([true, true]);
  expect(report.body.data[0].title).toBe(first.title);
  expect((await api(otherManager, path + "/report")).status).toBe(404);
});

test("ruang bersama membatasi monitor dan mengunci keputusan setelah ditutup", async () => {
  const a = await addCase(personCase());
  const b = await addCase(personCase());
  const pack = await addPackage([a.id, b.id]);
  const created = await api(manager, "/rooms", "POST", { packageId: pack.id });
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  const room = created.body.data;
  const path = "/rooms/" + room.id;
  expect((await api(manager, "/rooms")).body.data.id).toBe(room.id);
  expect((await api(otherManager, path)).status).toBe(404);
  expect((await api(manager, path + "/join", "POST")).status).toBe(409);
  const joined = await api(otherManager, path + "/join", "POST");
  expect(joined.status).toBe(200);
  const sessionPath = "/sessions/" + joined.body.data.id;
  expect((await api(otherManager, path + "/join", "POST")).body.data.id).toBe(
    joined.body.data.id,
  );
  expect((await api(otherManager, sessionPath)).body.data.completed).toBe(0);
  expect((await api(manager, path)).body.data.members[0].completed).toBe(0);
  expect((await api(otherManager, path + "/end", "POST")).status).toBe(404);
  const input = {
    packageId: pack.id,
    participantName: joined.body.data.participantName,
    caseId: a.id,
    version: a.version,
    decision: "approved",
    dukcapilChecked: true,
    rejections: [],
  };
  expect((await api(otherManager, sessionPath, "POST", input)).status).toBe(
    200,
  );
  const snapshot = (await api(manager, path)).body.data;
  expect(snapshot.members).toHaveLength(1);
  expect(snapshot.members[0].completed).toBe(1);
  expect(JSON.stringify(snapshot)).not.toMatch(
    /reports|entries|decision|irregularities|explanation|documents/,
  );
  expect((await api(otherManager, sessionPath + "/report")).status).toBe(409);
  expect((await api(otherManager, sessionPath + "/room")).body.data).toBe(
    "active",
  );
  expect((await api(manager, sessionPath + "/room")).status).toBe(404);
  const review = () =>
    api(otherManager, "/cases/" + a.id + "/review", "POST", {
      decision: "approved",
      version: a.version,
      dukcapilChecked: true,
      reasons: [],
    });
  expect((await review()).status).toBe(409);
  expect((await api(manager, sessionPath)).status).toBe(404);
  expect((await api(manager, path + "/end", "POST")).status).toBe(200);
  expect((await review()).status).toBe(200);
  expect((await api(otherManager, sessionPath + "/room")).body.data).toBe(
    "ended",
  );
  expect((await api(otherManager, path + "/join", "POST")).status).toBe(409);
  expect(
    (await api(otherManager, sessionPath, "POST", { ...input, caseId: b.id }))
      .status,
  ).toBe(409);
  expect((await api(otherManager, sessionPath + "/report")).status).toBe(200);
  expect((await api(manager, path)).body.data.status).toBe("ended");
  expect(
    runSql(
      env,
      "select relrowsecurity and not has_table_privilege('anon',oid,'select') and not has_table_privilege('authenticated',oid,'select') from pg_class where oid='public.klasik_rooms'::regclass",
    ),
  ).toBe("t");
});

test("ruang bersama mempertahankan keputusan peserta bila akun pemandu dihapus", async () => {
  const host = await createUserWithJwt(env, "admin", "klasik-host-" + ns);
  const item = await addCase(personCase());
  const pack = await addPackage([item.id]);
  const room = (await api(host, "/rooms", "POST", { packageId: pack.id })).body
    .data;
  const joined = (await api(manager, "/rooms/" + room.id + "/join", "POST"))
    .body.data;
  const path = "/sessions/" + joined.id;
  expect(
    (
      await api(manager, path, "POST", {
        packageId: pack.id,
        participantName: joined.participantName,
        caseId: item.id,
        version: item.version,
        decision: "approved",
        dukcapilChecked: true,
        rejections: [],
      })
    ).status,
  ).toBe(200);
  expect(
    (await createAdmin(env).auth.admin.deleteUser(host.userId)).error,
  ).toBeNull();
  const after = await api(manager, path);
  expect(after.status).toBe(200);
  expect(after.body.data).toMatchObject({ completed: 1, roomStatus: "ended" });
});

test("dua peserta mengerjakan paket bersama tanpa saling membaca sesi", async () => {
  const guest = await createUserWithJwt(env, "admin", "klasik-guest-" + ns);
  try {
    const item = await addCase(personCase());
    const pack = await addPackage([item.id]);
    const room = (await api(manager, "/rooms", "POST", { packageId: pack.id }))
      .body.data;
    const path = "/rooms/" + room.id;
    const first = (await api(otherManager, path + "/join", "POST")).body.data;
    const second = (await api(guest, path + "/join", "POST")).body.data;
    expect(first.id).not.toBe(second.id);
    expect((await api(guest, "/sessions/" + first.id)).status).toBe(404);
    expect((await api(otherManager, "/sessions/" + second.id)).status).toBe(
      404,
    );
    expect(
      (
        await api(guest, "/sessions/" + second.id, "POST", {
          packageId: pack.id,
          participantName: second.participantName,
          caseId: item.id,
          version: item.version,
          decision: "approved",
          dukcapilChecked: true,
          rejections: [],
        })
      ).status,
    ).toBe(200);
    const snapshot = (await api(manager, path)).body.data;
    expect(
      snapshot.members
        .map((row: { completed: number }) => row.completed)
        .sort(),
    ).toEqual([0, 1]);
    expect((await api(manager, path + "/end", "POST")).status).toBe(200);
  } finally {
    await createAdmin(env).auth.admin.deleteUser(guest.userId);
  }
});
