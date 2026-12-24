import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * API dan Telefun yang dijalankan di luar server produksi (laptop, Codex)
 * menolak menyala bila Supabase-nya proyek produksi, kecuali sengaja
 * diizinkan dengan ALLOW_PROD_DB_IN_DEV=1. Railway, Render, Vercel, dan
 * Coolify tetap menyala.
 * Proses dijalankan sungguhan; semua akses jaringan non-loopback diblokir.
 */

const PROD_URL = "https://ruosnjmtywcrghjgqugz.supabase.co";
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DENY_EGRESS = fileURLToPath(
  new URL("./helpers/denyEgress.mjs", import.meta.url),
);
const HOSTED_KEYS = [
  "RAILWAY_ENVIRONMENT",
  "RAILWAY_PROJECT_ID",
  "RAILWAY_SERVICE_ID",
  "RAILWAY_DEPLOYMENT_ID",
  "VERCEL",
  "RENDER",
  "COOLIFY_RESOURCE_UUID",
  "ALLOW_PROD_DB_IN_DEV",
];

type Service = "api" | "telefun";

const SERVICES: Record<
  Service,
  { entry: string; cwd: string; env: Record<string, string> }
> = {
  api: {
    entry: "apps/api/src/index.ts",
    cwd: ROOT,
    env: {
      PORT: "0",
      VITE_SUPABASE_URL: PROD_URL,
      VITE_SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_SERVICE_ROLE_KEY: "e2e-service",
      GEMINI_API_KEY: "e2e-gemini",
      OPENAI_API_KEY: "e2e-openai",
    },
  },
  telefun: {
    entry: "apps/telefun/src/server.ts",
    cwd: `${ROOT}apps/telefun`,
    env: {
      PORT: "0",
      SUPABASE_URL: PROD_URL,
      SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_SERVICE_ROLE_KEY: "e2e-service",
      GEMINI_API_KEY: "e2e-gemini",
    },
  },
};

/** Baris yang dicetak API dan Telefun begitu server HTTP-nya menyala. */
const READY = /Server running on http/;

/**
 * Jalankan layanan sampai ia keluar sendiri atau mencetak baris siap
 * (`READY`), lalu hentikan. `ready` berarti layanan benar-benar menyala.
 *
 * Dulu layanan dihentikan setelah jendela tetap 4 detik. Di runner CI yang
 * lambat tsx bisa butuh lebih lama untuk memuat layanan, jadi log masih
 * kosong saat dibaca (main 54967bf2, 12 Des 2026), dan tes "tanpa
 * peringatan" bisa lulus tanpa layanan sempat menyala. `limitMs` hanya
 * pengaman agar layanan yang macet tetap berhenti; tes yang menunggu layanan
 * menyala gagal bila batas itu tercapai, karena `ready` tetap false.
 */
function boot(
  service: Service,
  extra: Record<string, string>,
  limitMs = 30000,
): Promise<{ code: number | null; ready: boolean; log: string }> {
  const { entry, cwd, env } = SERVICES[service];
  const inherited = { ...process.env };
  for (const key of HOSTED_KEYS) delete inherited[key];
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "--import", DENY_EGRESS, `${ROOT}${entry}`],
    {
      cwd,
      env: { ...inherited, NODE_ENV: "development", ...env, ...extra },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  let ready = false;
  const append = (data: Buffer) => {
    log += String(data);
    if (!ready && READY.test(log)) {
      ready = true;
      child.kill("SIGKILL");
    }
  };
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  return new Promise((resolve) => {
    const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
    // "close" datang setelah proses berhenti dan kedua pipe habis dibaca,
    // jadi log memuat semua baris yang ditulis sebelum proses berhenti.
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, ready, log });
    });
  });
}

for (const service of ["api", "telefun"] as const) {
  test(`${service}: database produksi di luar server produksi ditolak sebelum ada akses jaringan`, async () => {
    const { code, ready, log } = await boot(service, {});
    expect(code, log).toBe(1);
    expect(ready, log).toBe(false);
    expect(log).toContain("database produksi");
    expect(log).toContain("ALLOW_PROD_DB_IN_DEV=1");
    expect(log).not.toContain("[egress-denied]");
  });

  test(`${service}: ALLOW_PROD_DB_IN_DEV=1 menyala dengan peringatan`, async () => {
    const { code, ready, log } = await boot(service, {
      ALLOW_PROD_DB_IN_DEV: "1",
    });
    expect(ready, log).toBe(true);
    expect(code, log).toBeNull();
    expect(log).toContain("sengaja memakai database produksi");
  });

  test(`${service}: di Railway tetap menyala tanpa peringatan`, async () => {
    const { code, ready, log } = await boot(service, {
      RAILWAY_ENVIRONMENT: "production",
    });
    expect(ready, log).toBe(true);
    expect(code, log).toBeNull();
    expect(log).not.toContain("database produksi");
  });

  test(`${service}: di Render tetap menyala tanpa peringatan`, async () => {
    const { code, ready, log } = await boot(service, { RENDER: "true" });
    expect(ready, log).toBe(true);
    expect(code, log).toBeNull();
    expect(log).not.toContain("database produksi");
  });

  test(`${service}: di Coolify tetap menyala tanpa peringatan`, async () => {
    const { code, ready, log } = await boot(service, {
      COOLIFY_RESOURCE_UUID: "e2e-coolify-resource",
    });
    expect(ready, log).toBe(true);
    expect(code, log).toBeNull();
    expect(log).not.toContain("database produksi");
  });
}
