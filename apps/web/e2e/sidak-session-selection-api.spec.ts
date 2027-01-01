import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { getSidakSessionCutoff, type QAIndicator } from "@trainers/types";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";
import {
  calculateQAScoreFromTemuan as webScore,
  DEFAULT_SERVICE_WEIGHTS,
} from "../src/lib/scoring";

/**
 * Pengaturan pemilihan 5 sesi terburuk SIDAK
 * (plans/markdown/sidak-pemilihan-sesi-aturan-qa.md).
 *
 * Backend nyata in-process dengan Supabase tiruan di loopback (tanpa database).
 * Periode Desember 2026 memuat satu tiket bertanggal layanan 30 November.
 * "Nilai terburuk riil" (bawaan) ikut memilih tiket itu; "Ikuti aturan QA"
 * tetap menyimpannya tetapi tidak memilihnya untuk skor. Periode Januari mulai
 * 16 Desember tahun sebelumnya, jadi tiket 20 Desember di sheet Januari tetap
 * dipilih dan tiket 10 Desember tidak.
 */

test.describe.configure({ mode: "serial" });

const year = 2026;
const actorId = "20000000-0000-4000-8000-000000000001";
const agent = {
  id: "20000000-0000-4000-8000-00000000000a",
  nama: "Agen Alfa",
  tim: "Tim Call",
  jabatan: "Agent",
};
const verifikasi = {
  id: "verif",
  name: "Verifikasi data",
  service_type: "call",
  category: "critical",
  bobot: 1,
};
const salam = {
  id: "salam",
  name: "Salam",
  service_type: "call",
  category: "non_critical",
  bobot: 1,
};
const period = {
  id: "p-2026-12",
  year,
  month: 12,
  created_at: "2026-12-01T00:00:00Z",
};

const januari = {
  id: "p-2026-01",
  year,
  month: 1,
  created_at: "2026-01-01T00:00:00Z",
};

let seq = 0;
const row = (
  indicatorId: string,
  noTiket: string,
  nilai: number,
  tanggalLayanan: string,
  periodId: string = period.id,
) => ({
  id: `20000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  peserta_id: agent.id,
  period_id: periodId,
  tahun: year,
  service_type: "call",
  indicator_id: indicatorId,
  no_tiket: noTiket,
  nilai,
  is_countable: nilai < 3,
  is_phantom_padding: false,
  tanggal_layanan: tanggalLayanan,
  profiler_peserta: agent,
});
const rows = [
  // Tiket bulan sebelumnya: temuan kritis, jadi sesi paling buruk.
  row(verifikasi.id, "T-NOV", 0, "2026-11-30"),
  row(salam.id, "T-NOV", 3, "2026-11-30"),
  // Tiket bulan periode: hanya temuan non-kritis.
  row(verifikasi.id, "T-DES", 3, "2026-12-05"),
  row(salam.id, "T-DES", 0, "2026-12-05"),
];
// Sheet Januari 2026: tiket 20 Desember 2025 milik Januari (periode mulai
// 16 Desember), temuan kritis, jadi sesi paling buruk.
const januariRows = [
  row(verifikasi.id, "T-DES20", 0, "2025-12-20", januari.id),
  row(salam.id, "T-DES20", 3, "2025-12-20", januari.id),
  row(verifikasi.id, "T-JAN", 3, "2026-01-05", januari.id),
  row(salam.id, "T-JAN", 0, "2026-01-05", januari.id),
];
// Tiket 10 Desember 2025 milik periode Desember walaupun tercatat di sheet
// Januari, dengan temuan kritis yang sama.
const januariDesemberRows = [
  row(verifikasi.id, "T-DES10", 0, "2025-12-10", januari.id),
  row(salam.id, "T-DES10", 3, "2025-12-10", januari.id),
];
const allRows = [...rows, ...januariRows, ...januariDesemberRows];

type Role = "trainer" | "leader";
type TestEnv = {
  Variables: {
    user: { id: string };
    profile: { role: Role; status: string };
  };
};

type StoredPolicy = {
  id: true;
  session_selection: string;
  updated_by: string | null;
  updated_at: string;
};

let database: Server;
let app: Hono<TestEnv>;
let role: Role = "trainer";
let policyTableExists = true;
let stored: StoredPolicy | null = null;
const rpcCalls: unknown[] = [];

async function readBody(req: import("node:http").IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
}

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let data: unknown;
    switch (url.pathname) {
      case "/rest/v1/qa_periods": {
        const idFilter = url.searchParams.get("id");
        data = [januari, period].filter(
          (p) => !idFilter?.startsWith("eq.") || `eq.${p.id}` === idFilter,
        );
        break;
      }
      case "/rest/v1/qa_indicators":
        data = [verifikasi, salam];
        break;
      case "/rest/v1/qa_temuan": {
        const offset = Number(
          req.headers["range"]?.toString().split("-")[0] ?? 0,
        );
        // Daftar tahun mencari tahun sebelumnya dengan `tahun=lt.<tahun>`.
        const before = url.searchParams
          .getAll("tahun")
          .find((f) => f.startsWith("lt."));
        data =
          offset > 0
            ? []
            : allRows.filter(
                (r) => !before || r.tahun < Number(before.slice(3)),
              );
        break;
      }
      case "/rest/v1/profiler_peserta":
        data = url.searchParams.has("deleted_at") ? [] : [agent];
        break;
      case "/rest/v1/rpc/get_qa_temuan_year_version":
        data = 1;
        break;
      case "/rest/v1/sidak_scoring_policy":
        if (!policyTableExists) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              code: "PGRST205",
              message: "Could not find the table 'public.sidak_scoring_policy'",
            }),
          );
          return;
        }
        data = stored ? [stored] : [];
        break;
      case "/rest/v1/rpc/sidak_scoring_policy_set": {
        const body = await readBody(req);
        rpcCalls.push(body);
        stored = {
          id: true,
          session_selection: body.p_session_selection,
          updated_by: body.p_actor,
          updated_at: "2026-12-15T03:00:00Z",
        };
        data = stored;
        break;
      }
      case "/rest/v1/profiles":
        data = [{ full_name: "Trainer Uji" }];
        break;
      case "/rest/v1/activity_logs":
        data = [];
        break;
      case "/rest/v1/qa_service_rule_versions":
      case "/rest/v1/qa_service_weights":
      case "/rest/v1/profiler_team_history":
      case "/rest/v1/profiler_folders":
      case "/rest/v1/profiler_years":
        data = [];
        break;
      default:
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            message: `Unexpected fixture request: ${url.pathname}`,
          }),
        );
        return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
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
  const { sidak } = await import("../../api/src/routes/sidak");
  app = new Hono<TestEnv>();
  app.use("*", async (context, next) => {
    context.set("user", { id: actorId });
    context.set("profile", { role, status: "active" });
    await next();
  });
  app.route("/sidak", sidak);
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => database.close(() => resolve()));
});

async function agentScore(month = 12): Promise<number> {
  const response = await app.request(
    `/sidak/ranking?period=range&startMonth=${month}&endMonth=${month}&service_type=call&year=${year}&folder=ALL`,
  );
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  const found = body.data.rankings.find(
    (entry: { agentId: string }) => entry.agentId === agent.id,
  );
  expect(found, JSON.stringify(body.data.rankings)).toBeTruthy();
  return found.score;
}

async function setSelection(sessionSelection: string) {
  return app.request("/sidak/scoring-policy", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionSelection }),
  });
}

test("tanpa tabel pengaturan, SIDAK memakai nilai terburuk riil", async () => {
  policyTableExists = false;
  const response = await app.request("/sidak/scoring-policy");
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  expect(body.data).toEqual({
    sessionSelection: "nilai_terburuk",
    source: "default",
    updatedAt: null,
    updatedByName: null,
  });
  policyTableExists = true;
});

test("nilai terburuk riil ikut memilih tiket bulan sebelumnya", async () => {
  const withPreviousMonth = await agentScore();

  const response = await setSelection("aturan_qa");
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  expect(body.data).toMatchObject({
    sessionSelection: "aturan_qa",
    source: "policy",
    updatedByName: "Trainer Uji",
  });
  expect(rpcCalls.at(-1)).toEqual({
    p_session_selection: "aturan_qa",
    p_code_default: "nilai_terburuk",
    p_actor: actorId,
  });

  const qaRule = await agentScore();
  // Tiket 30 November punya temuan kritis; tanpa tiket itu skor agen naik.
  expect(qaRule).toBeGreaterThan(withPreviousMonth);

  const back = await setSelection("nilai_terburuk");
  expect(back.status).toBe(200);
  expect(await agentScore()).toBe(withPreviousMonth);
});

test("periode Januari mulai 16 Desember tahun sebelumnya", async () => {
  try {
    expect((await setSelection("nilai_terburuk")).status).toBe(200);
    const desemberRiil = await agentScore(12);
    const januariRiil = await agentScore(1);
    expect((await setSelection("aturan_qa")).status).toBe(200);
    const desemberQa = await agentScore(12);
    const januariQa = await agentScore(1);

    // Tiket 10 Desember milik periode Desember, jadi tidak dipilih.
    expect(januariQa).toBeGreaterThan(januariRiil);
    // Tiket 20 Desember milik Januari, jadi tetap dipilih: sisa sesinya sama
    // dengan Desember versi nilai terburuk riil (satu kritis, satu biasa).
    expect(januariQa).toBe(desemberRiil);
    // Kalau tiket 20 Desember ikut dilewati, skornya akan sama dengan Desember
    // versi aturan QA.
    expect(januariQa).toBeLessThan(desemberQa);
  } finally {
    await setSelection("nilai_terburuk");
  }
});

test("konfigurasi Input Temuan membawa pilihan yang berlaku", async () => {
  try {
    for (const selection of ["aturan_qa", "nilai_terburuk"]) {
      expect((await setSelection(selection)).status).toBe(200);
      const response = await app.request(
        "/sidak/resolved-input-config?service_type=call",
      );
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(200);
      expect(body.data.sessionSelection).toBe(selection);
    }
  } finally {
    await setSelection("nilai_terburuk");
  }
});

test("skor sementara Input Temuan melewati tiket sebelum awal periode", () => {
  const indicators = [verifikasi, salam] as unknown as QAIndicator[];
  const weight = DEFAULT_SERVICE_WEIGHTS.call;
  const scoreOf = (items: typeof allRows, cutoff: string | null = null) =>
    webScore(indicators, items, weight, { excludeServiceBefore: cutoff })!;

  // Nilai terburuk riil: tidak ada batas, semua tiket dipilih.
  expect(getSidakSessionCutoff("nilai_terburuk", period)).toBeNull();
  expect(scoreOf(rows).excludedSessionCount).toBe(0);

  // Desember: tiket 30 November tercatat, tetapi tidak dipilih.
  const desember = scoreOf(rows, getSidakSessionCutoff("aturan_qa", period));
  expect(desember.sessionCount).toBe(2);
  expect(desember.excludedSessionCount).toBe(1);
  const tanpaNovember = scoreOf(rows.filter((r) => r.no_tiket !== "T-NOV"));
  expect(desember.finalScore).toBe(tanpaNovember.finalScore);
  expect(desember.finalScore).toBeGreaterThan(scoreOf(rows).finalScore);

  // Januari mulai 16 Desember: hanya tiket 10 Desember yang dilewati.
  const januariSemua = [...januariRows, ...januariDesemberRows];
  const jan = scoreOf(
    januariSemua,
    getSidakSessionCutoff("aturan_qa", januari),
  );
  expect(jan.sessionCount).toBe(3);
  expect(jan.excludedSessionCount).toBe(1);
  expect(jan.finalScore).toBe(scoreOf(januariRows).finalScore);
});

test("detail agen membawa pilihan yang berlaku", async () => {
  // Web memakai pilihan ini untuk daftar 5 tiket terburuk di detail agen.
  try {
    for (const selection of ["aturan_qa", "nilai_terburuk"]) {
      expect((await setSelection(selection)).status).toBe(200);
      const response = await app.request(
        `/sidak/agents/${agent.id}?year=${year}&service_type=call`,
      );
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(200);
      expect(body.data.sessionSelection).toBe(selection);
    }
  } finally {
    await setSelection("nilai_terburuk");
  }
});

test("skor sementara Input Temuan sama dengan nilai agen dari API", async () => {
  const indicators = [verifikasi, salam] as unknown as QAIndicator[];
  const weight = DEFAULT_SERVICE_WEIGHTS.call;
  const cases = [
    { month: 12, items: rows, period },
    { month: 1, items: [...januariRows, ...januariDesemberRows], period: januari },
  ];
  try {
    for (const selection of ["nilai_terburuk", "aturan_qa"] as const) {
      expect((await setSelection(selection)).status).toBe(200);
      const response = await app.request(
        `/sidak/agents/${agent.id}?year=${year}&service_type=call`,
      );
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(200);
      for (const { month, items, period: p } of cases) {
        const api = body.data.periodSummaries.find(
          (s: { month: number }) => s.month === month,
        );
        const web = webScore(indicators, items, weight, {
          excludeServiceBefore: getSidakSessionCutoff(selection, p),
        })!;
        expect(web.finalScore, `${selection} bulan ${month}`).toBe(
          Math.round(api.finalScore),
        );
      }
    }
  } finally {
    await setSelection("nilai_terburuk");
  }
});

test("skor sementara Input Temuan dihitung per tiket seperti API", async () => {
  // Tiap tiket punya parameter buruk yang berbeda. Skor tiap tiket harus
  // dihitung dari temuannya sendiri, bukan dari temuan pertama di tiket lain.
  const { calculateQAScoreFromTemuan: apiScore } = await import(
    "../../api/src/lib/scoring"
  );
  const indicators = [verifikasi, salam] as unknown as QAIndicator[];
  const weight = DEFAULT_SERVICE_WEIGHTS.call;
  const items = [
    row(verifikasi.id, "T-A", 3, "2026-12-02"),
    row(salam.id, "T-A", 0, "2026-12-02"),
    row(verifikasi.id, "T-B", 0, "2026-12-03"),
    row(salam.id, "T-B", 3, "2026-12-03"),
    row(verifikasi.id, "T-C", 2, "2026-12-04"),
    row(salam.id, "T-C", 2, "2026-12-04"),
  ];
  const api = apiScore(indicators, items, weight);
  const web = webScore(indicators, items, weight)!;
  expect(web.finalScore).toBe(Math.round(api.finalScore));
  expect(web.nonCriticalScore).toBe(Math.round(api.nonCriticalScore));
  expect(web.criticalScore).toBe(Math.round(api.criticalScore));
  expect(web.sessionCount).toBe(api.sessionCount);
});

test("pilihan yang tidak dikenal ditolak", async () => {
  const before = rpcCalls.length;
  const response = await setSelection("semua");
  expect(response.status).toBe(400);
  expect(rpcCalls).toHaveLength(before);
});

test("leader bisa membaca tetapi tidak bisa mengubah pengaturan", async () => {
  role = "leader";
  try {
    const read = await app.request("/sidak/scoring-policy");
    expect(read.status).toBe(200);
    const before = rpcCalls.length;
    const write = await setSelection("aturan_qa");
    expect(write.status).toBe(403);
    expect(rpcCalls).toHaveLength(before);
  } finally {
    role = "trainer";
  }
});
