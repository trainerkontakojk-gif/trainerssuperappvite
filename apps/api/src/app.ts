import { requireCapability } from "./middleware/role";
import { ScopeUnavailableError } from "./services/access/scope";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { ApiResponse } from "@trainers/types";
import { env } from "./lib/env";
import { allowedOrigins } from "./lib/allowed-origins";
import { authMiddleware, type AuthVariables } from "./middleware/auth";
import {
  rateLimitMiddleware,
  userRateLimitMiddleware,
} from "./middleware/rateLimit";
import { requestLogger } from "./middleware/requestLogger";
import { cloudflareWorkerGuard } from "./middleware/cloudflareWorkerGuard";
import {
  applySecurityHeaders,
  securityHeadersMiddleware,
} from "./middleware/securityHeaders";
import { sidak } from "./routes/sidak";
import { tna } from "./routes/tna";
import { home } from "./routes/home";
import { ketik } from "./routes/ketik";
import { pdkt } from "./routes/pdkt";
import { ai } from "./routes/ai";
import { profiler } from "./routes/profiler";
import { adminRouter } from "./routes/admin";
import { telefun } from "./routes/telefun";
import { simulationAssignments } from "./routes/simulation-assignments";
import { klasik } from "./routes/klasik";
import { guestLiveRooms, liveRooms } from "./routes/live-rooms";
import { practiceHistory } from "./routes/practice-history";
import { getLeaderAccessStatus } from "./services/admin-service";
import { revokeOwnSessions } from "./services/account-service";
import { getPracticeQuotaStatus } from "./services/practice-quota";
import { kegiatan } from "./routes/kegiatan";
import { publicKegiatan } from "./routes/public-kegiatan";
import { getApiLifecycle } from "./lib/drain-state";
import { publicErrorMessage } from "./lib/user-facing-error";

if (env.NODE_ENV === "production" && allowedOrigins.length === 0) {
  console.warn(
    "[API] ⚠️  ALLOWED_ORIGINS is empty in production. CORS will block all cross-origin requests.",
  );
  console.warn(
    "[API] Set ALLOWED_ORIGINS to your web service URL (e.g. https://web-xxx.up.railway.app)",
  );
}

// The API host has no crawlable content. robots.txt must sit at the host root,
// outside /api; basePath() clones share one router, so app.fetch serves it.
const host = new Hono();
// Before every route, robots.txt included: requests forwarded by a Cloudflare
// Worker are refused (middleware/cloudflareWorkerGuard.ts).
host.use("*", cloudflareWorkerGuard);
host.on(["GET", "HEAD"], "/robots.txt", (c) => {
  applySecurityHeaders(c.res.headers);
  return c.text("User-agent: *\nDisallow: /\n");
});

const app = host.basePath("/api");

app.use("*", securityHeadersMiddleware);
app.use(
  "*",
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposeHeaders: ["x-settings-version", "x-ketik-templates-version"],
  }),
);
app.use(requestLogger);
app.use("/v1/*", rateLimitMiddleware);
app.use("/public/*", rateLimitMiddleware);

app.onError((err, c) => {
  console.error(`[ERROR] ${err.message}`);

  const originHeader = c.req.header("Origin");
  const matchedOrigin =
    originHeader && allowedOrigins.includes(originHeader) ? originHeader : null;

  applySecurityHeaders(c.res.headers);

  if (matchedOrigin) {
    c.header("Access-Control-Allow-Origin", matchedOrigin);
    c.header("Access-Control-Allow-Credentials", "true");
    c.header(
      "Access-Control-Expose-Headers",
      "x-settings-version, x-ketik-templates-version",
    );
    c.header("Vary", "Origin", { append: true });
  } else {
    c.res.headers.delete("Access-Control-Allow-Origin");
    c.res.headers.delete("Access-Control-Allow-Credentials");
  }

  if (err instanceof ScopeUnavailableError)
    return c.json(
      {
        success: false,
        error: {
          code: err.code,
          message: publicErrorMessage(
            err,
            "Scope akses tidak dapat diverifikasi. Silakan coba lagi.",
          ),
        },
      },
      503,
    );

  if (err instanceof HTTPException) {
    return c.json<ApiResponse<never>>(
      {
        success: false,
        error: {
          code: err.res ? String(err.res.status) : "HTTP_ERROR",
          message: publicErrorMessage(err, "Permintaan tidak dapat diproses."),
        },
      },
      err.status,
    );
  }
  return c.json<ApiResponse<never>>(
    {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Terjadi kesalahan di server. Coba lagi beberapa saat lagi.",
      },
    },
    500,
  );
});

app.notFound((c) => {
  return c.json<ApiResponse<never>>(
    {
      success: false,
      error: {
        code: "NOT_FOUND",
        message: `Route ${c.req.method} ${c.req.path} not found`,
      },
    },
    404,
  );
});

const healthCheck = new Hono()
  .get("/health", (c) =>
    getApiLifecycle() === "draining"
      ? c.json({ status: "draining" as const }, 503)
      : c.json({ status: "ok" as const }),
  )
  .get("/auth/me", (c) => {
    return c.json<ApiResponse<never>>(
      {
        success: false,
        error: {
          code: "DEPRECATED",
          message:
            "Endpoint ini sudah tidak digunakan. Gunakan /v1/me dengan autentikasi.",
        },
      },
      410,
    );
  })
  .route("/public", publicKegiatan)
  .route("/public/live-rooms", guestLiveRooms);

const v1Api = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/me/access-status",
    requireCapability("account.accessStatus.read"),
    async (c) => {
      const user = c.get("user");
      try {
        const status = await getLeaderAccessStatus(user.id);
        return c.json({ success: true, data: status });
      } catch (e) {
        console.error("[account] load leader access status failed", e);
        return c.json(
          {
            success: false,
            error: {
              code: "SERVER_ERROR",
              message: publicErrorMessage(e, "Gagal memuat status akses"),
            },
          },
          500,
        );
      }
    },
  )
  .get("/me", requireCapability("account.read"), (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    return c.json({ success: true, data: { user, profile } });
  })
  .get("/me/practice-quota", requireCapability("account.read"), async (c) => {
    try {
      return c.json({
        success: true,
        data: await getPracticeQuotaStatus(c.get("user").id),
      });
    } catch {
      return c.json(
        {
          success: false,
          error: {
            code: "PRACTICE_QUOTA_FAILED",
            message: "Sisa jatah latihan belum bisa dimuat.",
          },
        },
        500,
      );
    }
  })
  .post(
    "/me/revoke-sessions",
    requireCapability("account.sessions.revoke"),
    async (c) => {
      const user = c.get("user");
      const profile = c.get("profile");
      const authHeader = c.req.header("Authorization") ?? "";
      const accessToken = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : null;

      if (!accessToken) {
        return c.json(
          {
            success: false,
            error: {
              code: "UNAUTHORIZED",
              message: "Unauthorized",
            },
          },
          401,
        );
      }

      try {
        const data = await revokeOwnSessions({
          accessToken,
          userId: user.id,
          actorName: profile.full_name || user.email || "System",
        });
        return c.json({ success: true, data });
      } catch (error) {
        console.error("[account] revoke own sessions failed", error);
        return c.json(
          {
            success: false,
            error: {
              code: "SESSION_REVOKE_FAILED",
              message: "Gagal logout dari semua perangkat. Silakan coba lagi.",
            },
          },
          500,
        );
      }
    },
  )
  .route("/sidak", sidak)
  .route("/tna", tna)
  .route("/home", home)
  .route("/ketik", ketik)
  .route("/pdkt", pdkt)
  .route("/ai", ai)
  .route("/profiler", profiler)
  .route("/admin", adminRouter)
  .route("/telefun", telefun)
  .route("/practice", practiceHistory)
  .route("/simulation-assignments", simulationAssignments)
  .route("/live-rooms", liveRooms)
  .route("/klasik", klasik)
  .route("/kegiatan", kegiatan);

// Combined for RPC type export — no `.use()` calls, clean type inference
const _allRoutes = new Hono().route("/", healthCheck).route("/v1", v1Api);

app
  .route("/", healthCheck)
  .use("/v1/*", authMiddleware)
  .use("/v1/*", userRateLimitMiddleware)
  .route("/v1", v1Api);

export type AppType = typeof _allRoutes;
export type SidakManagementReportRoute =
  import("./routes/sidak/reports").SidakManagementReportRoute;
export type SidakHeatmapRoute =
  typeof import("./routes/sidak/heatmap").sidakHeatmap;
export type SidakAgentSlideReportRoute =
  typeof import("./routes/sidak/agent-slide-report").sidakAgentSlideReport;
export type KetikRouteType = typeof ketik;
export type SimulationAssignmentsRoute = typeof simulationAssignments;
export type LiveRoomsRoute = typeof liveRooms;
export type KlasikRoute = typeof klasik;
export type GuestLiveRoomsRoute = typeof guestLiveRooms;
export type PracticeHistoryRoute = typeof practiceHistory;
export type HealthRouteType = typeof healthCheck;
export default app;
