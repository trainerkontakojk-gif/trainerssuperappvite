import { once } from "node:events";
import { createServer, request } from "node:http";
import { expect, test } from "@playwright/test";
import { bootLocalService } from "./helpers/bootLocalService";

// Cloudflare adds `CF-Worker: <zone>` to every request a Worker makes, and the
// Worker cannot remove it. Phishing kits run free Workers as a reverse proxy in
// front of real sites, so the API and Telefun refuse those requests, while
// health checks, robots.txt and ordinary clients (no such header) work as
// before. Both real entrypoints boot on loopback with fixture-only env.
const WORKER = "phish.evil-account.workers.dev";

async function supabaseStub() {
  const server = createServer((_req, res) =>
    res.writeHead(503, { "Content-Type": "application/json" }).end("{}"),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function expectRefused(response: Response) {
  expect(response.status).toBe(403);
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
  expect(await response.json()).toMatchObject({
    success: false,
    error: { code: "WORKER_PROXY_BLOCKED" },
  });
}

// A raw WebSocket upgrade: resolves with the HTTP status the server answers.
function upgradeStatus(url: string, headers: Record<string, string>) {
  return new Promise<number>((resolve, reject) => {
    const req = request(url, {
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
        ...headers,
      },
    });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve(res.statusCode ?? 0);
    });
    req.on("response", (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", reject);
    req.end();
  });
}

test("api: permintaan lewat Cloudflare Worker ditolak, health dan robots tetap jalan", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const supabase = await supabaseStub();
  const app = bootLocalService("api", supabase.url);
  try {
    const url = await app.url();

    expect((await fetch(`${url}/api/health`)).status).toBe(200);
    expect((await fetch(`${url}/robots.txt`)).status).toBe(200);
    expect((await fetch(`${url}/api/v1/me`)).status).toBe(401);

    const worker = { "CF-Worker": WORKER };
    await expectRefused(await fetch(`${url}/api/health`, { headers: worker }));
    await expectRefused(await fetch(`${url}/robots.txt`, { headers: worker }));
    await expectRefused(
      await fetch(`${url}/api/v1/me`, {
        headers: { ...worker, Authorization: "Bearer e2e-token" },
      }),
    );
    await expectRefused(
      await fetch(`${url}/api/public/kegiatan`, {
        method: "POST",
        headers: { ...worker, "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    // A preflight from the allowed origin through a Worker is refused too.
    await expectRefused(
      await fetch(`${url}/api/v1/me`, {
        method: "OPTIONS",
        headers: {
          ...worker,
          Origin: "http://127.0.0.1:3005",
          "Access-Control-Request-Method": "GET",
        },
      }),
    );
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await supabase.close();
  }
});

test("telefun: HTTP dan WebSocket lewat Cloudflare Worker ditolak, health tetap jalan", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const supabase = await supabaseStub();
  const app = bootLocalService("telefun", supabase.url);
  try {
    const url = await app.url();

    expect((await fetch(`${url}/health`)).status).toBe(200);
    expect((await fetch(`${url}/robots.txt`)).status).toBe(200);
    expect(await upgradeStatus(url, {})).toBe(101);

    const worker = { "CF-Worker": WORKER };
    await expectRefused(await fetch(`${url}/health`, { headers: worker }));
    await expectRefused(await fetch(`${url}/robots.txt`, { headers: worker }));
    expect(await upgradeStatus(url, worker)).toBe(403);
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await supabase.close();
  }
});
