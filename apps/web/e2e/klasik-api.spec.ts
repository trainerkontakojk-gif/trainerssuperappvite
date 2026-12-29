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
let trainer: Identity;
let otherTrainer: Identity;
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
  const { status, body } = await api(trainer, "/cases", "POST", input);
  expect(status, JSON.stringify(body)).toBe(200);
  caseIds.push(body.data.id);
  return body.data;
}
async function addPackage(ids: string[]): Promise<KlasikPackage> {
  const { status, body } = await api(trainer, "/packages", "POST", {
    title: `Paket ${ns}`,
    caseIds: ids,
  });
  expect(status, JSON.stringify(body)).toBe(200);
  packageIds.push(body.data.id);
  return body.data;
}
async function openPackage(id: string): Promise<KlasikApplication[]> {
  const { status, body } = await api(trainer, `/packages/${id}/applications`);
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
  trainer = await createUserWithJwt(env, "trainer", `klasik-${ns}`);
  otherTrainer = await createUserWithJwt(env, "trainer", `klasik-lain-${ns}`);
  app = (await import("../../api/src/app")).default as unknown as Hono;
});

test.afterAll(async () => {
  const admin = createAdmin(env);
  await admin.from("klasik_packages").delete().in("id", packageIds);
  await admin.from("klasik_cases").delete().in("id", caseIds);
  for (const identity of [trainer, otherTrainer])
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
    global: { headers: { Authorization: `Bearer ${trainer.token}` } },
  });
  for (const table of ["klasik_cases", "klasik_packages"])
    expect((await browser.from(table).select("id")).error?.code).toBe("42501");
});

test("daftar bersama: trainer lain bisa mengubah, simpanan usang ditolak", async () => {
  const created = await addCase(personCase({ title: `Bersama ${ns}` }));
  expect(created).toMatchObject({ isActive: true, version: 1 });

  const { body: settings } = await api(otherTrainer, "/settings");
  expect(settings.data.cases).toContainEqual(created);

  const update = (identity: Identity, title: string) =>
    api(identity, `/cases/${created.id}`, "PUT", {
      version: 1,
      input: personCase({ title }),
    });
  const saved = await update(otherTrainer, `Diubah ${ns}`);
  expect(saved.body.data).toMatchObject({ title: `Diubah ${ns}`, version: 2 });
  const stale = await update(trainer, `Usang ${ns}`);
  expect(stale.status).toBe(409);
  expect(stale.body.error.code).toBe("KLASIK_CASE_CHANGED");

  const paket = await addPackage([created.id]);
  const change = (title: string) =>
    api(trainer, `/packages/${paket.id}`, "PUT", {
      version: 1,
      input: { title, caseIds: [created.id] },
    });
  expect((await change("Baru")).body.data.version).toBe(2);
  expect((await change("Usang")).status).toBe(409);

  expect((await api(trainer, `/cases/${created.id}`, "DELETE")).status).toBe(
    200,
  );
  expect(await openPackage(paket.id)).toEqual([]);
  expect((await update(trainer, "Hilang")).status).toBe(404);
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
      trainer,
      "/cases",
      "POST",
      personCase({ data: { ...base.data, ...data } }),
    );
    expect(status).toBe(400);
    expect(body.error.message).toMatch(message);
  }
  const conflict = await api(
    trainer,
    "/cases",
    "POST",
    deceasedCase({ irregularities: ["akta-kematian-kosong", "nama-beda"] }),
  );
  expect(conflict.status).toBe(400);
  const unknown = await api(trainer, "/packages", "POST", {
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
  await api(trainer, `/cases/${off.id}/active`, "PUT", { isActive: false });
  const paket = await addPackage([company.id, off.id, walkIn.id, blurred.id]);

  const applications = await openPackage(paket.id);
  expect(applications.map(({ id }) => id)).toEqual([company.id, blurred.id]);
  expect(applications[0].registration).toMatch(/^OL\/BU\/LATIHAN\/\d{4,}$/);
  expect(applications[0].files?.map(({ file }) => file)).toEqual([
    "NPWP badan usaha.pdf",
    "Akta pendirian.pdf",
  ]);
  const sent = JSON.stringify(applications);
  for (const leak of [secret, "irregularities", "explanation", "ktp-buram"])
    expect(sent).not.toContain(leak);

  const { body } = await api(trainer, "/packages");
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
  const review = await api(trainer, `/cases/${full.id}/review`, "POST", {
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
    api(trainer, `/cases/${item.id}/review`, "POST", {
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
  const { status, body } = await api(trainer, "/cases/preview", "POST", {
    number: null,
    input: deceasedCase({ irregularities: ["hubungan-keluarga-kosong"] }),
  });
  expect(status).toBe(200);
  expect(body.data.registration).toBe("OL/MD/LATIHAN/BARU");
  expect(body.data.files.map(({ file }: { file: string }) => file)).toEqual([
    "Akta kematian.pdf",
  ]);
  expect(count()).toBe(before);
});

test("migrasi mengisi enam kasus contoh yang lolos aturan sekarang", async () => {
  const { body } = await api(trainer, "/settings");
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
    ...input
  } of samples)
    expect(klasikCaseInputSchema.parse(input)).toEqual(input);
  expect(
    (body.data.packages as KlasikPackage[]).filter(({ id }) =>
      id.startsWith("5a1c0000-"),
    ),
  ).toHaveLength(2);
});
