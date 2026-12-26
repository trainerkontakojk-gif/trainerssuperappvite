import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { bootLocalService } from "./helpers/bootLocalService";

// Real Telefun server, fake Supabase and fake OpenAI Realtime on loopback.
// The server itself must bound how long a call runs and how many run at
// once; the browser's own timer cannot be trusted for either.
const require = createRequire(
  new URL("../../telefun/package.json", import.meta.url),
);
const { WebSocket, WebSocketServer } =
  require("ws") as typeof import("../../telefun/node_modules/@types/ws");
const USER = "11111111-1111-4111-8111-111111111111";
const ORIGIN = "http://127.0.0.1:3005";
const session = (n: number) =>
  `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as { port: number }).port;
}

async function closeServer(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function supabaseStub(options: { rejectUpdates?: boolean } = {}) {
  const status = new Map<string, string>();
  const refunds: Record<string, unknown>[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://stub");
    const id = url.searchParams.get("id")?.replace("eq.", "") ?? "";
    let body = "";
    req.on("data", (chunk) => (body += String(chunk)));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (url.pathname === "/auth/v1/user") {
        res.end(JSON.stringify({ id: USER, aud: "authenticated" }));
      } else if (url.pathname === "/rest/v1/profiles") {
        res.end(
          JSON.stringify({
            id: USER,
            role: "trainer",
            status: "active",
            is_deleted: false,
          }),
        );
      } else if (url.pathname === "/rest/v1/telefun_history") {
        const current = status.get(id) ?? "active";
        if (req.method === "PATCH") {
          if (options.rejectUpdates) {
            res.writeHead(500).end(JSON.stringify({ message: "down" }));
            return;
          }
          const guard = url.searchParams.get("status");
          const matches = !guard || guard === `eq.${current}`;
          const next = (JSON.parse(body) as { status?: string }).status;
          if (matches && next) status.set(id, next);
          res.end(JSON.stringify(matches ? [{ id }] : []));
        } else {
          res.end(JSON.stringify(current === "active" ? [{ id }] : []));
        }
      } else if (url.pathname === "/rest/v1/rpc/refund_practice_quota") {
        refunds.push(JSON.parse(body));
        res.end("true");
      } else {
        res.end("[]");
      }
    });
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    status,
    refunds,
    close: () => closeServer(server),
  };
}

async function openAiStub() {
  const http = createServer((_req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server: http });
  let open = 0;
  wss.on("connection", (socket) => {
    open += 1;
    socket.on("close", () => (open -= 1));
    socket.send(JSON.stringify({ type: "session.created", session: {} }));
  });
  const port = await listen(http);
  return {
    url: `ws://127.0.0.1:${port}/v1/realtime`,
    open: () => open,
    async close() {
      for (const client of wss.clients) client.terminate();
      wss.close();
      await closeServer(http);
    },
  };
}

async function dial(
  baseUrl: string,
  sessionId: string,
  options: { autoPong?: boolean } = {},
) {
  const ws = new WebSocket(baseUrl.replace("http:", "ws:") + "/ws", {
    origin: ORIGIN,
    ...options,
  });
  const received: Record<string, any>[] = [];
  let closed: { code: number; reason: string } | null = null;
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  ws.on("close", (code, reason) => {
    closed = { code, reason: String(reason) };
  });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "authenticate", token: "e2e", sessionId }));
  // Settled means accepted or refused.
  await expect
    .poll(() => received.some((m) => m.type === "auth_ok") || closed !== null)
    .toBe(true);
  return {
    ws,
    received,
    closed: () => closed,
    accepted: () => received.some((m) => m.type === "auth_ok"),
  };
}

function configure(ws: InstanceType<typeof WebSocket>) {
  ws.send(
    JSON.stringify({
      type: "telefun_session_configure",
      modelId: "openai-realtime-2.1",
      transport: "gemini-live",
      voice: "Kore",
      instructions: "Latihan lokal.",
      inputAudio: { format: "pcm16", sampleRate: 16000 },
      responsePacingMode: "realistic",
    }),
  );
}

test("a call that outlives the server limit is ended and saved as completed", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const db = await supabaseStub();
  const openai = await openAiStub();
  const app = bootLocalService("telefun", db.url, {
    TELEFUN_MAX_CALL_SECONDS: "2",
    OPENAI_REALTIME_URL: openai.url,
  });
  try {
    const startedAt = Date.now();
    const call = await dial(await app.url(), session(1));
    configure(call.ws);
    await expect.poll(() => openai.open()).toBe(1);

    // This client never hangs up. 1000 lets the browser finish the recording
    // and open Telaah, exactly like a normal end.
    await expect.poll(() => call.closed()?.code, { timeout: 8000 }).toBe(1000);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(1900);
    expect(call.received.at(-1)).toMatchObject({
      type: "session_end_complete",
      outcome: "hard_timeout",
    });
    // The paid provider connection ends too.
    await expect.poll(() => openai.open()).toBe(0);
    expect(db.status.get(session(1))).toBe("completed");
    expect(app.log()).toContain("Call reached the server time limit");
  } finally {
    await app.close();
    await testInfo.attach("service-log", { body: app.log() });
    await openai.close();
    await db.close();
  }
});

test("calls above the concurrent limit are refused, refunded, and accepted again once a line frees up", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const db = await supabaseStub();
  const app = bootLocalService("telefun", db.url, {
    TELEFUN_MAX_CONCURRENT_CALLS: "2",
  });
  try {
    const url = await app.url();
    const first = await dial(url, session(1));
    const second = await dial(url, session(2));
    expect([first.accepted(), second.accepted()]).toEqual([true, true]);

    const third = await dial(url, session(3));
    expect(third.accepted()).toBe(false);
    expect(third.closed()?.code).toBe(4004);
    // The refused start is not counted against the daily practice limit, and
    // its session can no longer be used for a free call.
    expect(db.status.get(session(3))).toBe("failed");
    expect(db.refunds).toEqual([
      { p_user_id: USER, p_module: "telefun", p_request_key: session(3) },
    ]);
    const reused = await dial(url, session(3));
    expect(reused.closed()?.code).toBe(4001);

    // Calls already running are untouched.
    expect([first.closed(), second.closed()]).toEqual([null, null]);

    first.ws.close(1000);
    await expect.poll(() => first.closed()).not.toBeNull();
    const fourth = await dial(url, session(4));
    expect(fourth.accepted()).toBe(true);
    second.ws.close(1000);
    fourth.ws.close(1000);
  } finally {
    await app.close();
    await testInfo.attach("service-log", { body: app.log() });
    await db.close();
  }
});

test("a refused call is not refunded when its session could not be closed", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const db = await supabaseStub({ rejectUpdates: true });
  const app = bootLocalService("telefun", db.url, {
    TELEFUN_MAX_CONCURRENT_CALLS: "1",
  });
  try {
    const url = await app.url();
    expect((await dial(url, session(1))).accepted()).toBe(true);
    const refused = await dial(url, session(2));
    expect(refused.closed()?.code).toBe(4004);
    expect(db.refunds).toEqual([]);
  } finally {
    await app.close();
    await testInfo.attach("service-log", { body: app.log() });
    await db.close();
  }
});

test("one session cannot run two calls at once", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const db = await supabaseStub();
  const app = bootLocalService("telefun", db.url);
  try {
    const url = await app.url();
    const first = await dial(url, session(1));
    const copy = await dial(url, session(1));
    expect(copy.accepted()).toBe(false);
    expect(copy.closed()?.code).toBe(4005);
    // Refusing the copy must not end or refund the call that is running.
    expect(first.closed()).toBeNull();
    expect(db.status.get(session(1))).toBeUndefined();
    expect(db.refunds).toEqual([]);
    first.ws.close(1000);
  } finally {
    await app.close();
    await testInfo.attach("service-log", { body: app.log() });
    await db.close();
  }
});

test("a line held by a dead connection is freed", async ({
  baseURL: _baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const db = await supabaseStub();
  const openai = await openAiStub();
  const app = bootLocalService("telefun", db.url, {
    TELEFUN_MAX_CONCURRENT_CALLS: "1",
    OPENAI_REALTIME_URL: openai.url,
  });
  try {
    const url = await app.url();
    // Never answers a ping, like a laptop that lost its network.
    const dead = await dial(url, session(1), { autoPong: false });
    expect(dead.accepted()).toBe(true);
    configure(dead.ws);
    await expect
      .poll(() => dead.closed()?.code, { timeout: 70_000 })
      .toBe(1006);
    expect((await dial(url, session(2))).accepted()).toBe(true);
  } finally {
    await app.close();
    await testInfo.attach("service-log", { body: app.log() });
    await openai.close();
    await db.close();
  }
});
