import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { getSidakOpenPeriod } from "@trainers/types";

/**
 * Setelah deploy, server API menyiapkan data temuan sendiri, jadi orang pertama
 * yang membuka Prioritas agen tidak menunggu semua temuan dimuat
 * (plans/markdown/tna-muat-cepat.md). Menjalankan entrypoint produksi di
 * loopback dengan Supabase tiruan.
 */
const API = fileURLToPath(new URL("../../api/", import.meta.url));
const PRELOAD = new URL("./helpers/geminiProxyBoot.mjs", import.meta.url).href;
const open = getSidakOpenPeriod();
const closed = new Date(Date.UTC(open.year, open.month - 2, 1));
const period = {
  id: "80000001-0000-4000-8000-000000000001",
  year: closed.getUTCFullYear(),
  month: closed.getUTCMonth() + 1,
};

async function boot(nodeEnv: string, temuanStatus = 200) {
  const temuanYears = new Set<string>();
  const database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const table = url.pathname.replace("/rest/v1/", "");
    let status = 200;
    let data: unknown = [];
    if (table === "qa_periods") data = [period];
    else if (table === "rpc/get_qa_temuan_year_version") data = 1;
    else if (table === "qa_temuan") {
      temuanYears.add(url.searchParams.get("tahun") ?? "");
      status = temuanStatus;
      if (status !== 200) data = { message: "temuan broke" };
    } else if (req.method === "POST") data = 0;
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  });
  database.listen(0, "127.0.0.1");
  await once(database, "listening");
  const address = database.address();
  if (!address || typeof address === "string") throw new Error("No stub port");
  const url = `http://127.0.0.1:${address.port}`;
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: API,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: nodeEnv,
      NODE_OPTIONS: `--import=${PRELOAD}`,
      PORT: "0",
      SUPABASE_URL: url,
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_SERVICE_ROLE_KEY: "e2e-service",
      GEMINI_API_KEY: "e2e-gemini",
      OPENAI_API_KEY: "e2e-openai",
      ALLOWED_ORIGINS: "http://127.0.0.1:3005",
      TELEFUN_SCORING_WORKER_ENABLED: "false",
      KETIK_REVIEW_WORKER_ENABLED: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = once(child, "exit");
  let log = "";
  child.stdout.on("data", (d) => (log += String(d)));
  child.stderr.on("data", (d) => (log += String(d)));
  await expect
    .poll(() => /\[e2e-listening\] \d+/.test(log), {
      timeout: 30000,
      message: "service must start",
    })
    .toBe(true);
  const port = /\[e2e-listening\] (\d+)/.exec(log)![1];
  return {
    temuanYears,
    log: () => log,
    get: (path: string) => fetch(`http://127.0.0.1:${port}${path}`),
    async stop() {
      child.kill("SIGKILL");
      await exited;
      database.closeAllConnections();
      await new Promise<void>((resolve) => database.close(() => resolve()));
    },
  };
}

test("server produksi memuat temuan sebelum ada yang membuka halaman", async () => {
  const api = await boot("production");
  try {
    await expect
      .poll(() => [...api.temuanYears], { timeout: 10000 })
      .toEqual([`eq.${period.year}`]);
  } finally {
    await api.stop();
  }
});

test("pemuatan awal yang gagal tidak menghentikan server", async () => {
  const api = await boot("production", 500);
  try {
    await expect
      .poll(() => api.log(), { timeout: 10000 })
      .toContain("[API] Pemuatan awal temuan gagal");
    expect((await api.get("/api/health")).status).toBe(200);
  } finally {
    await api.stop();
  }
});

test("server lokal tidak menarik temuan saat menyala", async () => {
  const api = await boot("development");
  try {
    expect((await api.get("/api/health")).status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect([...api.temuanYears]).toEqual([]);
  } finally {
    await api.stop();
  }
});
