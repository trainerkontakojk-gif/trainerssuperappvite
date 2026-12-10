import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Real PDKT route and Gemini client. Supabase is a loopback stub that records
// every ai_usage_logs insert, and Gemini is answered inside this worker, so the
// spec sees exactly which usage rows a failed or successful call leaves behind.
test.describe.configure({ mode: "serial" });

const actorId = "10000000-0000-4000-8000-000000000077";
const secret = "e2e-gemini-failure-secret";
let app: Hono;
let database: Server;
let guardedFetch: typeof globalThis.fetch;
let usageRows: Array<Record<string, unknown>> = [];
let geminiCalls = 0;
let answer: () => Promise<Response> = async () => Response.json({});

const email = { subject: "Tolong dibantu", body: "Saya butuh bantuan." };

async function startSession() {
  const response = await app.request("http://local.test/v1/pdkt/session/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      scenarioId: "pinjol",
      consumerTypeId: "marah",
      identity: {
        name: "Budi Santoso",
        bodyName: "Budi",
        email: "konsumen@mail.test",
        city: "Bandung",
      },
      enableImageGeneration: false,
      resolvedConsumerNameMentionPattern: "none",
      writingStyleMode: "training",
    }),
  });
  return { status: response.status, json: await response.json() };
}

function json(
  res: import("node:http").ServerResponse,
  status: number,
  body: unknown,
) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let raw = "";
    req.on("data", (chunk) => (raw += String(chunk)));
    req.on("end", () => {
      if (url.pathname === "/rest/v1/rpc/consume_practice_quota")
        return json(res, 200, { allowed: true, reason: "counted" });
      if (url.pathname === "/rest/v1/rpc/refund_practice_quota")
        return json(res, 200, null);
      if (req.method === "POST" && url.pathname === "/rest/v1/ai_usage_logs") {
        const body = JSON.parse(raw) as
          Record<string, unknown> | Array<Record<string, unknown>>;
        usageRows.push(...(Array.isArray(body) ? body : [body]));
        res.writeHead(201).end();
        return;
      }
      if (
        req.method === "GET" &&
        [
          "/rest/v1/ai_pricing_settings",
          "/rest/v1/ai_pricing_schedule",
          "/rest/v1/ai_billing_settings",
        ].includes(url.pathname)
      )
        return json(res, 200, []);
      json(res, 400, { code: "E2E_DB_UNAVAILABLE", message: "stub" });
    });
  });
  await new Promise<void>((resolve) =>
    database.listen(0, "127.0.0.1", resolve),
  );
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("Missing local stub port");
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
    VITE_SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_ANON_KEY: "e2e-only",
    SUPABASE_SERVICE_ROLE_KEY: "e2e-only",
    GEMINI_API_KEY: secret,
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).hostname !== "generativelanguage.googleapis.com")
      return guardedFetch(request);
    geminiCalls += 1;
    return answer();
  };

  const { pdkt } = await import("../../api/src/routes/pdkt");
  const mounted = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  mounted.use("*", async (c, next) => {
    c.set("user", { id: actorId, email: "agent@local.test" });
    c.set("profile", { role: "agent", status: "active", full_name: "Agen" });
    c.set("token", "e2e-only");
    await next();
  });
  mounted.route("/v1/pdkt", pdkt as never);
  app = mounted as unknown as Hono;
});

test.beforeEach(() => {
  usageRows = [];
  geminiCalls = 0;
});

test.afterAll(async () => {
  globalThis.fetch = guardedFetch;
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

function expectFailedRows(message: string) {
  expect(geminiCalls).toBeGreaterThan(0);
  // One row per real call to Gemini, so a retry is counted as its own failure.
  expect(usageRows).toHaveLength(geminiCalls);
  for (const row of usageRows) {
    expect(row).toMatchObject({
      user_id: actorId,
      module: "pdkt",
      action: "init_email",
      provider: "gemini",
      status: "failed",
      error_message: message,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      estimated_cost_usd: 0,
      estimated_cost_idr: 0,
    });
    expect(String(row.model_id)).toMatch(/^gemini-/);
  }
  expect(JSON.stringify(usageRows)).not.toContain(secret);
}

test("Gemini quota exhausted (429) is logged as a failed call", async () => {
  answer = async () =>
    Response.json(
      {
        error: {
          code: 429,
          message: `Resource has been exhausted for key ${secret}`,
          status: "RESOURCE_EXHAUSTED",
        },
      },
      { status: 429 },
    );

  const result = await startSession();

  expect(result.status, JSON.stringify(result.json)).not.toBe(200);
  expectFailedRows("Kuota atau batas Gemini habis (HTTP 429).");
});

test("a network failure to Gemini is logged as a failed call", async () => {
  answer = async () => {
    throw new TypeError("fetch failed");
  };

  const result = await startSession();

  expect(result.status, JSON.stringify(result.json)).not.toBe(200);
  expectFailedRows("Gagal menghubungi Gemini.");
});

test("a successful Gemini call still logs one success row with tokens", async () => {
  answer = async () =>
    Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: JSON.stringify(email) }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 10,
        candidatesTokenCount: 5,
        totalTokenCount: 15,
      },
    });

  await startSession();

  // The email policy may ask Gemini again; every answered call is one row.
  expect(geminiCalls).toBeGreaterThan(0);
  expect(usageRows).toHaveLength(geminiCalls);
  for (const row of usageRows) {
    expect(row).toMatchObject({
      user_id: actorId,
      module: "pdkt",
      action: "init_email",
      status: "success",
      error_message: null,
      input_tokens: 10,
      output_tokens: 5,
      total_tokens: 15,
    });
  }
});
