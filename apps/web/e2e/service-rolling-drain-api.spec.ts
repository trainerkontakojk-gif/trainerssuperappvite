import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// Coolify's rolling update starts the new container, waits for its health
// check, then sends SIGTERM to the old one. The proxy keeps routing to the
// old container until its health check fails, so the old container must:
//   - answer its health check with 503 at once (the proxy stops routing),
//   - keep serving normally for SHUTDOWN_DRAIN_DELAY_MS (no 502 meanwhile),
//   - for Telefun, keep active calls open until they end, up to
//     TELEFUN_DRAIN_TIMEOUT_MS, and only then close what is left.
// This runs the image's own CMD from Dockerfile.render, as `docker stop` does.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const PRELOAD = new URL("./helpers/geminiProxyBoot.mjs", import.meta.url).href;
const ORIGIN = "http://127.0.0.1:3005";
const require = createRequire(
  new URL("../../telefun/package.json", import.meta.url),
);
const { WebSocket } =
  require("ws") as typeof import("../../telefun/node_modules/@types/ws");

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

interface Booted {
  child: ChildProcess;
  base: string;
  log: () => string;
  exited: Promise<number | null>;
  cleanup: () => Promise<void>;
}

async function boot(
  service: "api" | "telefun",
  extraEnv: Record<string, string>,
): Promise<Booted> {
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
    ALLOWED_ORIGINS: ORIGIN,
    TELEFUN_SCORING_WORKER_ENABLED: "false",
    KETIK_REVIEW_WORKER_ENABLED: "false",
    ...extraEnv,
  });
  const [command, ...args] = imageCmd();
  const child = spawn(command, args, {
    cwd: ROOT,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout!.on("data", (d) => (log += String(d)));
  child.stderr!.on("data", (d) => (log += String(d)));
  const exited = once(child, "exit").then(([code]) => code as number | null);
  await expect
    .poll(() => /\[e2e-listening\] \d+/.test(log), {
      timeout: 30000,
      message: "service must start",
    })
    .toBe(true);
  const port = /\[e2e-listening\] (\d+)/.exec(log)![1];
  return {
    child,
    base: `http://127.0.0.1:${port}`,
    log: () => log,
    exited,
    async cleanup() {
      if (alive(child.pid!)) process.kill(-child.pid!, "SIGKILL");
      await db.close();
    },
  };
}

async function status(url: string): Promise<number> {
  const res = await fetch(url);
  await res.arrayBuffer();
  return res.status;
}

function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${what} after ${ms} ms`)), ms),
    ),
  ]);
}

test("api: after SIGTERM, health says draining and the API keeps serving for the drain delay", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const svc = await boot("api", { SHUTDOWN_DRAIN_DELAY_MS: "3000" });
  try {
    expect(await status(`${svc.base}/api/health`)).toBe(200);
    const stoppedAt = Date.now();
    svc.child.kill("SIGTERM");

    await expect
      .poll(() => status(`${svc.base}/api/health`), { timeout: 2000 })
      .toBe(503);
    // Still answering ordinary requests: no auth header gives 401, not a
    // refused connection.
    expect(await status(`${svc.base}/api/v1/profiler/folders`)).toBe(401);

    const code = await within(svc.exited, 15000, "still running");
    expect(code).toBe(0);
    expect(Date.now() - stoppedAt).toBeGreaterThanOrEqual(2900);
    await expect.poll(() => alive(svc.child.pid!)).toBe(false);
  } finally {
    await svc.cleanup();
    await testInfo.attach("service-log", {
      body: svc.log(),
      contentType: "text/plain",
    });
  }
});

test("telefun: after SIGTERM, an open call stays open and the service stops once it ends", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const svc = await boot("telefun", {
    SHUTDOWN_DRAIN_DELAY_MS: "1000",
    TELEFUN_DRAIN_TIMEOUT_MS: "60000",
  });
  try {
    const wsUrl = svc.base.replace("http:", "ws:") + "/ws";
    const call = new WebSocket(wsUrl, { origin: ORIGIN });
    await once(call, "open");
    let closedByServer = false;
    call.on("close", () => (closedByServer = true));

    svc.child.kill("SIGTERM");
    await expect
      .poll(() => status(`${svc.base}/health`), { timeout: 2000 })
      .toBe(503);

    // A call that the proxy still sends here during the drain is accepted.
    const late = new WebSocket(wsUrl, { origin: ORIGIN });
    await within(once(late, "open"), 3000, "late call not accepted");

    // Past the drain delay, both calls are still connected.
    await new Promise((r) => setTimeout(r, 2500));
    expect(closedByServer).toBe(false);
    expect(alive(svc.child.pid!)).toBe(true);

    call.close(1000, "done");
    late.close(1000, "done");
    const code = await within(svc.exited, 10000, "still running");
    expect(code).toBe(0);
    expect(svc.log()).toContain("all calls ended");
    await expect.poll(() => alive(svc.child.pid!)).toBe(false);
  } finally {
    await svc.cleanup();
    await testInfo.attach("service-log", {
      body: svc.log(),
      contentType: "text/plain",
    });
  }
});

test("telefun: a call still open at TELEFUN_DRAIN_TIMEOUT_MS is closed and the service stops", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const svc = await boot("telefun", {
    SHUTDOWN_DRAIN_DELAY_MS: "500",
    TELEFUN_DRAIN_TIMEOUT_MS: "2000",
  });
  try {
    const call = new WebSocket(svc.base.replace("http:", "ws:") + "/ws", {
      origin: ORIGIN,
    });
    await once(call, "open");
    const closed = once(call, "close").then(([code]) => code as number);

    svc.child.kill("SIGTERM");

    expect(await within(closed, 8000, "call never closed")).toBe(1001);
    const code = await within(svc.exited, 10000, "still running");
    expect(code).toBe(0);
    expect(svc.log()).toContain("drain deadline reached");
  } finally {
    await svc.cleanup();
    await testInfo.attach("service-log", {
      body: svc.log(),
      contentType: "text/plain",
    });
  }
});

test("web: after SIGTERM, /health says draining and pages are served for the drain delay", async ({
  baseURL: _baseURL,
}, testInfo) => {
  // The image runs apps/web/scripts/serve-static.mjs next to dist/. A copy
  // under apps/web keeps serve-handler resolvable without a full web build.
  const parent = fileURLToPath(new URL("../test-results/", import.meta.url));
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(`${parent}rolling-web-`);
  mkdirSync(`${dir}/scripts`);
  mkdirSync(`${dir}/dist`);
  copyFileSync(
    fileURLToPath(new URL("../scripts/serve-static.mjs", import.meta.url)),
    `${dir}/scripts/serve-static.mjs`,
  );
  writeFileSync(`${dir}/dist/serve.json`, "{}");
  writeFileSync(`${dir}/dist/index.html`, "<!doctype html><title>e2e</title>");

  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "HOME", "TMPDIR"])
    if (process.env[key]) env[key] = process.env[key];
  Object.assign(env, {
    NODE_OPTIONS: `--import=${PRELOAD}`,
    PORT: "0",
    SHUTDOWN_DRAIN_DELAY_MS: "1500",
  });
  const child = spawn("node", ["scripts/serve-static.mjs"], {
    cwd: dir,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += String(d)));
  child.stderr.on("data", (d) => (log += String(d)));
  const exited = once(child, "exit").then(([code]) => code as number | null);
  try {
    await expect
      .poll(() => /\[e2e-listening\] \d+/.test(log), { timeout: 30000 })
      .toBe(true);
    const base = `http://127.0.0.1:${/\[e2e-listening\] (\d+)/.exec(log)![1]}`;
    expect(await status(`${base}/health`)).toBe(200);

    const stoppedAt = Date.now();
    child.kill("SIGTERM");
    await expect
      .poll(() => status(`${base}/health`), { timeout: 1000 })
      .toBe(503);
    expect(await status(`${base}/`)).toBe(200);

    const code = await within(exited, 10000, "still running");
    expect(code).toBe(0);
    expect(Date.now() - stoppedAt).toBeGreaterThanOrEqual(1400);
  } finally {
    if (alive(child.pid!)) process.kill(-child.pid!, "SIGKILL");
    rmSync(dir, { recursive: true, force: true });
    await testInfo.attach("service-log", { body: log, contentType: "text/plain" });
  }
});
