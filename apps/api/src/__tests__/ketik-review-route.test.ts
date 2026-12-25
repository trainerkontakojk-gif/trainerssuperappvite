import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";

vi.mock("../middleware/rateLimit", () => ({
  aiRateLimitMiddleware: async (_c: any, next: any) => await next(),
}));

vi.mock("../services/ketik/review-lifecycle", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../services/ketik/review-lifecycle")
    >();
  return {
    ...actual,
    enqueueKetikReview: vi.fn(),
    getKetikReviewStatus: vi.fn(),
  };
});

import {
  enqueueKetikReview,
  getKetikReviewStatus,
} from "../services/ketik/review-lifecycle";
import { ketik } from "../routes/ketik";

const mockEnqueue = vi.mocked(enqueueKetikReview);
const mockGetStatus = vi.mocked(getKetikReviewStatus);
const SESSION_ID = "123e4567-e89b-42d3-a456-426614174000";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174001";

function buildApp() {
  const app = new Hono<{ Variables: { user: any; profile: any } }>();
  app.use("*", async (c, next) => {
    const authHeader = c.req.header("Authorization");
    if (authHeader === "Bearer test-token") {
      c.set("user", { id: "user1" });
      c.set("profile", { role: "trainer" });
    } else if (authHeader === "Bearer agent-token") {
      c.set("user", { id: "agent1" });
      c.set("profile", { role: "agent" });
    }
    await next();
  });
  app.route("/", ketik);
  return app;
}

function postReview(token?: string, body: object = { sessionId: SESSION_ID }) {
  return buildApp().request("/review", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("KETIK Review Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /review", () => {
    it("returns 403 without auth", async () => {
      const res = await postReview();
      expect(res.status).toBe(403);
      expect(((await res.json()) as any).success).toBe(false);
      expect(mockEnqueue).not.toHaveBeenCalled();
    });

    it("rejects a session id that is not a UUID before queueing", async () => {
      const res = await postReview("test-token", { sessionId: "sess1" });
      expect(res.status).toBe(400);
      expect(mockEnqueue).not.toHaveBeenCalled();
    });

    it("returns 404 when session not found", async () => {
      mockEnqueue.mockRejectedValue({ message: "REVIEW_NOT_FOUND" });
      const res = await postReview("test-token");
      expect(res.status).toBe(404);
    });

    it.each(["queued", "processing"] as const)(
      "answers 202 while the worker still has the job (%s)",
      async (status) => {
        mockEnqueue.mockResolvedValue({ status } as any);
        const res = await postReview("test-token", {
          sessionId: SESSION_ID,
          requestId: REQUEST_ID,
        });
        expect(res.status).toBe(202);
        expect(((await res.json()) as any).data.status).toBe(status);
        expect(mockEnqueue).toHaveBeenCalledWith(
          SESSION_ID,
          "user1",
          REQUEST_ID,
          false,
        );
      },
    );

    it("returns completed status for completed job", async () => {
      mockEnqueue.mockResolvedValue({ status: "completed" } as any);
      const res = await postReview("test-token");
      expect(res.status).toBe(200);
      expect(((await res.json()) as any).data.status).toBe("completed");
    });

    it("returns 429 when the rerun limit is used up", async () => {
      mockEnqueue.mockRejectedValue({ message: "RERUN_LIMIT" });
      const res = await postReview("agent-token", {
        sessionId: SESSION_ID,
        rerun: true,
      });
      expect(res.status).toBe(429);
      expect(((await res.json()) as any).error.code).toBe("RERUN_LIMIT");
    });

    it("hides the database error when queueing fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      mockEnqueue.mockRejectedValue(new Error("secret database detail"));
      const res = await postReview("test-token");
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain("secret database detail");
    });
  });

  describe("GET /review/status/:sessionId", () => {
    it("returns processing status from polling", async () => {
      mockGetStatus.mockResolvedValue({
        status: "processing",
        resultReady: false,
        scores: null,
      } as any);

      const res = await buildApp().request(`/review/status/${SESSION_ID}`, {
        headers: { Authorization: "Bearer test-token" },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("processing");
      expect(mockGetStatus).toHaveBeenCalledWith(SESSION_ID, "user1", "trainer");
    });

    it("returns failed status with errorMessage from polling", async () => {
      mockGetStatus.mockResolvedValue({
        status: "failed",
        resultReady: false,
        scores: null,
        errorMessage: "Telaah belum bisa diproses. Coba lagi.",
      } as any);

      const res = await buildApp().request(`/review/status/${SESSION_ID}`, {
        headers: { Authorization: "Bearer test-token" },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.status).toBe("failed");
      expect(body.data.errorMessage).toBeDefined();
    });
  });
});
