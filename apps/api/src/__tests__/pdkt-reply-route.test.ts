import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Hono } from "hono";

const mockRpc = vi.fn();
const mockSingle = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUserClients: any[] = [];

function buildMockClient() {
  const m: any = {
    rpc: mockRpc,
    from: vi.fn((table: string) => {
      m.lastTable = table;
      return m;
    }),
    select: vi.fn(() => m),
    eq: vi.fn(() => m),
    order: vi.fn(() => m),
    limit: vi.fn(() => ({ data: [], error: null })),
    in: vi.fn(() => ({ data: [], error: null })),
    single: mockSingle,
    insert: vi.fn(() => m),
    delete: vi.fn(() => m),
    update: vi.fn(() => m),
    neq: vi.fn(() => m),
    or: vi.fn(() => m),
    range: vi.fn(() => ({ data: [], error: null })),
    maybeSingle: mockMaybeSingle,
  };
  return m;
}

const mockSupabaseAdmin = buildMockClient();

// Practice limits have their own coverage; here every module is open.
vi.mock("../services/practice-quota", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/practice-quota")>()),
  assertPracticeOpen: vi.fn().mockResolvedValue(undefined),
  consumePracticeQuota: vi.fn().mockResolvedValue(true),
  ensurePdktReplyCounted: vi.fn().mockResolvedValue(undefined),
  refundPracticeQuota: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/supabase", () => ({
  createAdminClient: () => mockSupabaseAdmin,
  createUserClient: (_token: string) => {
    const client = buildMockClient();
    mockUserClients.push(client);
    return client;
  },
  supabaseAdmin: mockSupabaseAdmin,
}));

vi.mock("../middleware/rateLimit", () => ({
  aiRateLimitMiddleware: async (c: any, next: any) => await next(),
}));

vi.mock("../lib/pdkt-settings", () => ({
  readPdktSettings: (raw: any) => raw || {},
  writePdktSettings: (existing: any, settings: any) => ({
    ...existing,
    ...settings,
  }),
}));

let app: Hono<{ Variables: { user: any; profile: any } }>;

async function createAuthenticatedApp(role = "trainer") {
  const { pdkt: pdktRoute } = await import("../routes/pdkt");
  app = new Hono<{ Variables: { user: any; profile: any } }>().basePath("/api");
  app.use("/v1/*", async (c, next) => {
    c.set("user", {
      id: "test-user-id",
      email: "test@example.com",
      role: role,
    });
    c.set("profile", { id: "prof-1", role, email: "test@example.com" });
    await next();
  });
  app.route("/v1/pdkt", pdktRoute);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSingle.mockResolvedValue({ data: null, error: null });
  mockMaybeSingle.mockResolvedValue({ data: null, error: null });
  mockRpc.mockImplementation((name: string) =>
    name === "submit_pdkt_mailbox_reply_with_subject"
      ? {
          data: { history_id: "history-123", created: true },
          error: null,
        }
      : { data: "history-123", error: null },
  );
  mockUserClients.length = 0;
});

afterEach(() => {
  vi.resetModules();
});

describe("PDKT Reply Route E2E", () => {
  describe("POST /mailbox/reply", () => {
    it(
      "sends reply successfully and returns historyId",
      { timeout: 15_000 },
      async () => {
        await createAuthenticatedApp("trainer");
        const res = await app.request("/api/v1/pdkt/mailbox/reply", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            mailboxId: "00000000-0000-4000-8000-000000000001",
            reply: {
              id: "reply-1",
              from: "cc@ojk.go.id",
              to: "user@test.com",
              subject: "Re: Test",
              body: "Terima kasih.",
              timestamp: new Date().toISOString(),
              isAgent: true,
            },
            timeTaken: 60,
          }),
        });

        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.success).toBe(true);
        expect(json.data.historyId).toBe("history-123");
        expect(mockRpc).toHaveBeenCalledWith(
          "submit_pdkt_mailbox_reply_with_subject",
          {
            p_mailbox_id: "00000000-0000-4000-8000-000000000001",
            p_agent_reply: expect.objectContaining({ isAgent: true }),
            p_time_taken: 60,
            p_subject_type: "self",
            p_subject_peserta_id: null,
          },
        );
      },
    );

    it("returns an existing reply without starting another evaluation", async () => {
      await createAuthenticatedApp("trainer");
      mockMaybeSingle.mockResolvedValueOnce({
        data: { status: "replied", history_id: "history-existing" },
        error: null,
      });
      mockRpc.mockResolvedValueOnce({
        data: { history_id: "history-existing", created: false },
        error: null,
      });

      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-token",
        },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: {
            id: "reply-retry",
            from: "cc@ojk.go.id",
            to: "user@test.com",
            subject: "Re: Test",
            body: "Retry.",
            timestamp: new Date().toISOString(),
            isAgent: true,
          },
          timeTaken: 60,
        }),
      });

      expect(res.status).toBe(200);
      expect((await res.json()).data.historyId).toBe("history-existing");
      expect(mockRpc).toHaveBeenCalledWith(
        "submit_pdkt_mailbox_reply_with_subject",
        expect.objectContaining({
          p_mailbox_id: "00000000-0000-4000-8000-000000000001",
        }),
      );
    });

    it("returns 403 when role is not allowed", async () => {
      await createAuthenticatedApp("qa");
      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: {
            id: "x",
            from: "a",
            to: "b",
            subject: "",
            body: "",
            timestamp: "",
            isAgent: true,
          },
          timeTaken: 1,
        }),
      });

      expect(res.status).toBe(403);
    });

    it("returns 400 for invalid mailboxId", async () => {
      await createAuthenticatedApp("trainer");
      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "not-a-uuid",
          reply: {
            id: "x",
            from: "a",
            to: "b",
            subject: "",
            body: "",
            timestamp: "",
            isAgent: true,
          },
          timeTaken: 1,
        }),
      });

      expect(res.status).toBe(400);
    });

    it("returns 400 when reply is missing fields", async () => {
      await createAuthenticatedApp("trainer");
      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: { id: "x" }, // missing fields
          timeTaken: 1,
        }),
      });

      expect(res.status).toBe(400);
    });

    it("rejects an oversized reply body before calling the mailbox RPC", async () => {
      await createAuthenticatedApp("trainer");
      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: {
            id: "reply-1",
            from: "cc@ojk.go.id",
            to: "user@test.com",
            subject: "Re: Test",
            body: "x".repeat(50_001),
            timestamp: new Date().toISOString(),
            isAgent: true,
          },
          timeTaken: 60,
        }),
      });

      expect(res.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("accepts a large attachment that is excluded from prompt limits", async () => {
      await createAuthenticatedApp("trainer");
      const attachment = `data:image/png;base64,${"A".repeat(60_000)}`;
      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: {
            id: "reply-1",
            from: "cc@ojk.go.id",
            to: "user@test.com",
            subject: "Re: Test",
            body: "Terima kasih.",
            timestamp: new Date().toISOString(),
            isAgent: true,
            attachments: [attachment],
          },
          timeTaken: 60,
        }),
      });

      expect(res.status).toBe(200);
      expect(mockRpc).toHaveBeenCalledWith(
        "submit_pdkt_mailbox_reply_with_subject",
        expect.objectContaining({
          p_agent_reply: expect.objectContaining({ attachments: [attachment] }),
        }),
      );
    });

    it.each([
      ["FORBIDDEN: participant reply requires admin/trainer", 403, "FORBIDDEN"],
      ["Mailbox item not found", 404, "NOT_FOUND"],
      ["Cannot reply to a deleted email", 409, "CONFLICT"],
    ])(
      "maps %s to the stable %s response",
      async (message, expectedStatus, expectedCode) => {
        await createAuthenticatedApp("trainer");
        mockRpc.mockResolvedValueOnce({
          data: null,
          error: { message },
        });

        const res = await app.request("/api/v1/pdkt/mailbox/reply", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            mailboxId: "00000000-0000-4000-8000-000000000001",
            reply: {
              id: "reply-mapped-error",
              from: "cc@ojk.go.id",
              to: "user@test.com",
              subject: "Re: Test",
              body: "Oke.",
              timestamp: new Date().toISOString(),
              isAgent: true,
            },
            timeTaken: 30,
          }),
        });

        expect(res.status).toBe(expectedStatus);
        const json = await res.json();
        expect(json.error.code).toBe(expectedCode);
        expect(json.error.message).not.toContain("FORBIDDEN:");
      },
    );

    it("returns error when RPC fails", async () => {
      await createAuthenticatedApp("trainer");
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "function not found", code: "PGRST202" },
      });

      const res = await app.request("/api/v1/pdkt/mailbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: "00000000-0000-4000-8000-000000000001",
          reply: {
            id: "reply-1",
            from: "cc@ojk.go.id",
            to: "user@test.com",
            subject: "Re: Test",
            body: "Oke.",
            timestamp: new Date().toISOString(),
            isAgent: true,
          },
          timeTaken: 30,
        }),
      });

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  describe("GET /mailbox", () => {
    it("returns mailbox items for authenticated user", async () => {
      await createAuthenticatedApp("trainer");

      const res = await app.request("/api/v1/pdkt/mailbox", {
        headers: { Authorization: "Bearer test-token" },
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });
  });

  describe("GET /history/eval/:id", () => {
    it("returns evaluation status for completed eval", async () => {
      await createAuthenticatedApp("trainer");
      mockSingle.mockResolvedValueOnce({
        data: {
          evaluation_status: "completed",
          evaluation: { score: 85, feedback: "Good." },
          evaluation_error: null,
        },
        error: null,
      });

      const res = await app.request(
        "/api/v1/pdkt/history/eval/00000000-0000-4000-8000-000000000001",
        { headers: { Authorization: "Bearer test-token" } },
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.evaluation_status).toBe("completed");
      const client = mockUserClients[mockUserClients.length - 1];
      expect(client.eq).toHaveBeenCalledTimes(1);
      expect(client.eq).toHaveBeenCalledWith(
        "id",
        "00000000-0000-4000-8000-000000000001",
      );
    });

    it("returns evaluation status for non-owned history if linked to a visible mailbox item", async () => {
      await createAuthenticatedApp("trainer");

      let lastTableUser = "";
      let lastTableAdmin = "";

      mockSingle.mockImplementation(function (this: any) {
        if (this === mockSupabaseAdmin) {
          lastTableAdmin = this.lastTable;
          return {
            data: {
              evaluation_status: "completed",
              evaluation: { score: 90, feedback: "Good fallback." },
              evaluation_error: null,
            },
            error: null,
          };
        } else {
          lastTableUser = this.lastTable;
          if (this.lastTable === "pdkt_history") {
            return {
              data: null,
              error: { message: "Permission denied", code: "42501" },
            };
          }
          return { data: null, error: null };
        }
      });

      mockMaybeSingle.mockImplementation(function (this: any) {
        if (this === mockSupabaseAdmin) {
          lastTableAdmin = this.lastTable;
        } else {
          lastTableUser = this.lastTable;
        }
        if (this.lastTable === "pdkt_mailbox_items") {
          return {
            data: { id: "mailbox-1", history_id: "hist-non-owned" },
            error: null,
          };
        }
        return { data: null, error: null };
      });

      const res = await app.request(
        "/api/v1/pdkt/history/eval/hist-non-owned",
        { headers: { Authorization: "Bearer test-token" } },
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.evaluation_status).toBe("completed");
      expect(json.data.evaluation.score).toBe(90);

      expect(
        mockUserClients.some(
          (client) => client.lastTable === "pdkt_mailbox_items",
        ),
      ).toBe(true);
      expect(mockSupabaseAdmin.lastTable).toBe("pdkt_history");
    });

    it("returns 404 for non-owned history if not linked to any visible mailbox item", async () => {
      await createAuthenticatedApp("trainer");

      mockSingle.mockImplementation(function (this: any) {
        if (this === mockSupabaseAdmin) {
          return { data: null, error: null };
        } else {
          return {
            data: null,
            error: { message: "Permission denied", code: "42501" },
          };
        }
      });

      mockMaybeSingle.mockImplementation(function (this: any) {
        if (this.lastTable === "pdkt_mailbox_items") {
          return { data: null, error: null };
        }
        return { data: null, error: null };
      });

      const res = await app.request(
        "/api/v1/pdkt/history/eval/hist-non-owned-missing",
        { headers: { Authorization: "Bearer test-token" } },
      );

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  describe("POST /history/retry-eval", () => {
    it("starts retry evaluation", async () => {
      await createAuthenticatedApp("trainer");
      mockMaybeSingle.mockResolvedValueOnce({
        data: { id: "hist-1" },
        error: null,
      });

      const res = await app.request("/api/v1/pdkt/history/retry-eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ historyId: "hist-1" }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      const client = mockUserClients[mockUserClients.length - 1];
      expect(client.eq).toHaveBeenCalledTimes(1);
      expect(client.eq).toHaveBeenCalledWith("id", "hist-1");
    });

    it("starts retry evaluation for non-owned history if linked to a visible mailbox item", async () => {
      await createAuthenticatedApp("trainer");

      mockMaybeSingle.mockImplementation(function (this: any) {
        if (this === mockSupabaseAdmin) {
          return { data: { id: "hist-non-owned" }, error: null };
        } else {
          if (this.lastTable === "pdkt_history") {
            return {
              data: null,
              error: { message: "Permission denied", code: "42501" },
            };
          }
          if (this.lastTable === "pdkt_mailbox_items") {
            return {
              data: { id: "mailbox-1", history_id: "hist-non-owned" },
              error: null,
            };
          }
          return { data: null, error: null };
        }
      });

      const res = await app.request("/api/v1/pdkt/history/retry-eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ historyId: "hist-non-owned" }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });

    it("returns 404 for retry evaluation of non-owned history if not linked to any visible mailbox item", async () => {
      await createAuthenticatedApp("trainer");

      mockMaybeSingle.mockImplementation(function (this: any) {
        if (this === mockSupabaseAdmin) {
          return { data: null, error: null };
        } else {
          if (this.lastTable === "pdkt_history") {
            return {
              data: null,
              error: { message: "Permission denied", code: "42501" },
            };
          }
          if (this.lastTable === "pdkt_mailbox_items") {
            return { data: null, error: null };
          }
          return { data: null, error: null };
        }
      });

      const res = await app.request("/api/v1/pdkt/history/retry-eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ historyId: "hist-non-owned-missing" }),
      });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });
});
