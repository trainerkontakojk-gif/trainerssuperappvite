import { expect, test } from "@playwright/test";
import { Hono } from "hono";
import { createServer, type Server } from "node:http";
import { ACCESS_MATRIX as matrix } from "./helpers/accessMatrix";
import { installLoopbackFetchGuard } from "./helpers/sidakRealBackend";

// Every database call fails with a recognisable message. No API response may
// carry that text back to the client: users get a human-friendly message, and
// the database text stays in the server log (AGENTS.md, Architecture).
const SENTINEL = "E2E_DB_TEXT_MUST_NOT_LEAK";
const actorId = "10000000-0000-4000-8000-000000000001";
let routers: Record<string, Hono>;
let database: Server;

test.beforeAll(async () => {
  installLoopbackFetchGuard();
  database = createServer((_req, res) => {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        code: "42P01",
        message: `${SENTINEL}: relation "secret_table" does not exist`,
        details: `${SENTINEL} details`,
        hint: `${SENTINEL} hint`,
      }),
    );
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
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    WFM_SCHEDULE_SUPABASE_URL: "",
    WFM_SCHEDULE_SUPABASE_KEY: "",
    WFM_SCHEDULE_API_ALLOWED_ORIGINS: "",
  });
  const [admin, ai, ketik, pdkt, profiler, sidak, telefun, tna] =
    await Promise.all([
      import("../../api/src/routes/admin"),
      import("../../api/src/routes/ai"),
      import("../../api/src/routes/ketik"),
      import("../../api/src/routes/pdkt"),
      import("../../api/src/routes/profiler"),
      import("../../api/src/routes/sidak"),
      import("../../api/src/routes/telefun"),
      import("../../api/src/routes/tna"),
    ]);
  routers = {
    admin: admin.adminRouter as unknown as Hono,
    ai: ai.ai as unknown as Hono,
    ketik: ketik.ketik as unknown as Hono,
    pdkt: pdkt.pdkt as unknown as Hono,
    profiler: profiler.profiler as unknown as Hono,
    sidak: sidak.sidak as unknown as Hono,
    telefun: telefun.telefun as unknown as Hono,
    tna: tna.tna as unknown as Hono,
  };
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    database?.close((error) => (error ? reject(error) : resolve())),
  );
});

function mount(role: string) {
  const app = new Hono<{
    Variables: { user: unknown; profile: unknown; token: string };
  }>();
  app.use("*", async (c, next) => {
    c.set("user", { id: actorId, email: "leak@local.test" });
    c.set("profile", { role, status: "active", full_name: "Leak E2E" });
    c.set("token", "e2e-only");
    await next();
  });
  // Unhandled errors take the API's catch-all path, which answers generically.
  app.onError((_err, c) =>
    c.json(
      {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Terjadi kesalahan di server. Coba lagi beberapa saat lagi.",
        },
      },
      500,
    ),
  );
  for (const [name, router] of Object.entries(routers))
    app.route(`/v1/${name}`, router as never);
  return app;
}

for (const role of ["admin", "trainer", "leader", "agent"]) {
  test(`${role}: no endpoint returns database error text`, async () => {
    const app = mount(role);
    const leaks: string[] = [];
    for (const row of matrix) {
      const path = row.path.replace(/:[A-Za-z]+/g, actorId);
      const response = await Promise.resolve(
        app.request(`http://local.test${path}`, {
          method: row.method,
          ...(row.method === "GET" || row.method === "DELETE"
            ? {}
            : {
                headers: { "content-type": "application/json" },
                body: "{}",
              }),
        }),
      ).catch((error: unknown) => {
        // A plain Supabase error object rethrown by a handler bypasses Hono's
        // onError; the Node server then answers a bodyless 500, which leaks
        // nothing. Only that shape is accepted here.
        if (
          typeof error === "object" &&
          error !== null &&
          !(error instanceof Error) &&
          "code" in error &&
          error.code === "42P01"
        )
          return new Response(null, { status: 500 });
        throw error;
      });
      const text = await response.text();
      if (text.includes(SENTINEL))
        leaks.push(`${row.method} ${row.path} -> ${response.status} ${text}`);
    }
    expect(leaks).toEqual([]);
  });
}
