import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// Coolify stops a container by sending SIGTERM to its main process (PID 1),
// waiting, then killing it. This runs the image's own CMD from
// Dockerfile.render on loopback and sends SIGTERM to that top process only,
// exactly as `docker stop` does, to prove the service's graceful shutdown runs.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const PRELOAD = new URL("./helpers/geminiProxyBoot.mjs", import.meta.url).href;

function imageCmd(): string[] {
  const line = readFileSync(`${ROOT}Dockerfile.render`, "utf8")
    .split("\n")
    .find((l) => l.startsWith("CMD "));
  if (!line) throw new Error("Dockerfile.render has no CMD");
  return JSON.parse(line.slice(4)) as string[];
}

async function supabaseStub() {
  const server: Server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    // Startup jobs only; nothing here is under test.
    if (req.method === "POST") res.end("0");
    else res.end("[]");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

function alive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

for (const service of ["api", "telefun"] as const) {
  test(`${service}: SIGTERM to the image CMD stops the service cleanly`, async ({
    baseURL: _baseURL,
  }, testInfo) => {
    const db = await supabaseStub();
    const env: NodeJS.ProcessEnv = {};
    for (const key of ["PATH", "HOME", "TMPDIR"])
      if (process.env[key]) env[key] = process.env[key];
    Object.assign(env, {
      SERVICE: service,
      NODE_ENV: "test",
      NODE_OPTIONS: `--import=${PRELOAD}`,
      PORT: "0",
      SUPABASE_URL: db.url,
      VITE_SUPABASE_URL: db.url,
      VITE_SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_ANON_KEY: "e2e-anon",
      SUPABASE_SERVICE_ROLE_KEY: "e2e-service",
      GEMINI_API_KEY: "e2e-gemini",
      OPENAI_API_KEY: "e2e-openai",
      ALLOWED_ORIGINS: "http://127.0.0.1:3005",
      TELEFUN_SCORING_WORKER_ENABLED: "false",
      KETIK_REVIEW_WORKER_ENABLED: "false",
    });
    const [command, ...args] = imageCmd();
    // Own process group, so the check below sees any process left behind.
    const child = spawn(command, args, {
      cwd: ROOT,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    child.stdout.on("data", (d) => (log += String(d)));
    child.stderr.on("data", (d) => (log += String(d)));
    const exited = once(child, "exit");
    try {
      await expect
        .poll(() => /\[e2e-listening\] \d+/.test(log), {
          timeout: 30000,
          message: "service must start",
        })
        .toBe(true);

      child.kill("SIGTERM");

      // Well inside Coolify's stop timeout, and nothing left running.
      const [code] = await Promise.race([
        exited,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("still running")), 15000),
        ),
      ]);
      expect(code).toBe(0);
      await expect.poll(() => alive(child.pid!)).toBe(false);
      if (service === "telefun")
        expect(log).toContain("Received SIGTERM. Starting graceful shutdown");
    } finally {
      if (alive(child.pid!)) process.kill(-child.pid!, "SIGKILL");
      await testInfo.attach("service-log", {
        body: log,
        contentType: "text/plain",
      });
      await db.close();
    }
  });
}
