import { expect, test } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Real Gemini client from apps/api, with Gemini answered inside this worker and
// Supabase as a loopback stub. Google bills Gemini 4 cache writes at 1.25x the
// input rate from 2027-01-12, and SuperApp's generateContent calls get no cache
// reads, so every Gemini 4 request turns cache writes off. Gemini 3 and older
// keep their unchanged caching, so their requests carry no cache field.
test.describe.configure({ mode: "serial" });

const actorId = "10000000-0000-4000-8000-000000000078";
let database: Server;
let guardedFetch: typeof globalThis.fetch;
let geminiBodies: Array<Record<string, unknown>> = [];
let geminiPaths: string[] = [];
let generateGeminiContent: typeof import("../../api/src/lib/gemini").generateGeminiContent;

test.beforeAll(async () => {
  database = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    req.resume();
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method === "POST" && url.pathname === "/rest/v1/ai_usage_logs") {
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
      ) {
        res.end("[]");
        return;
      }
      res
        .writeHead(400)
        .end(JSON.stringify({ code: "E2E_DB_UNAVAILABLE", message: "stub" }));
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
    GEMINI_API_KEY: "e2e-gemini-cache-secret",
    OPENAI_API_KEY: "e2e-only",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname !== "generativelanguage.googleapis.com")
      return guardedFetch(request);
    geminiPaths.push(url.pathname);
    geminiBodies.push((await request.json()) as Record<string, unknown>);
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: "ok" }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 5000,
        candidatesTokenCount: 5,
        totalTokenCount: 5005,
      },
    });
  };
  ({ generateGeminiContent } = await import("../../api/src/lib/gemini"));
});

test.beforeEach(() => {
  geminiBodies = [];
  geminiPaths = [];
});

test.afterAll(async () => {
  globalThis.fetch = guardedFetch;
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

async function callGemini(model: string) {
  const result = await generateGeminiContent({
    model,
    systemInstruction: "Instruksi lokal.",
    contents: [{ role: "user", parts: [{ text: "Halo." }] }],
    usageContext: { module: "ketik", action: "generate_consumer_response" },
    userId: actorId,
  });
  expect(result, JSON.stringify(result)).toMatchObject({
    success: true,
    text: "ok",
  });
  expect(geminiBodies).toHaveLength(1);
  return geminiBodies[0];
}

for (const model of ["gemini-helium", "gemini-4-hydrogen", "gemini-4-neon"]) {
  test(`${model}: permintaan mematikan tulis cache`, async () => {
    const body = await callGemini(model);
    expect(body.cacheControl).toEqual({ mode: "OFF" });
  });
}

test("gemini-3.8-flash: permintaan tidak membawa pengaturan cache", async () => {
  const body = await callGemini("gemini-3.8-flash");
  expect(body).not.toHaveProperty("cacheControl");
});

// @google/genai 3.x defaults to the v1 API, which lacks some models and
// features that v1beta serves, so the client has to name v1beta itself.
test("permintaan Gemini memakai API v1beta", async () => {
  await callGemini("gemini-helium");
  expect(geminiPaths).toEqual([
    "/v1beta/models/gemini-helium:generateContent",
  ]);
});
