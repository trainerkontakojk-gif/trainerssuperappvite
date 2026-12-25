import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Hono } from "hono";
import { createPdktMailboxRetryDraft } from "../services/pdkt/mailbox-retry";

const mockRpc = vi.fn();
const mockSingle = vi.fn();
const mockMaybeSingle = vi.fn();

function buildMockClient() {
  const m: any = {
    rpc: mockRpc,
    from: vi.fn(() => m),
    select: vi.fn(() => m),
    eq: vi.fn(() => m),
    order: vi.fn(() => ({ data: [], error: null })),
    single: mockSingle,
    insert: vi.fn(() => m),
    delete: vi.fn(() => m),
    update: vi.fn(() => m),
    neq: vi.fn(() => m),
    maybeSingle: mockMaybeSingle,
    storage: {
      from: () => ({
        upload: async () => ({ data: {}, error: null }),
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.test/${path}` },
        }),
      }),
    },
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
  createUserClient: (_token: string) => buildMockClient(),
  supabaseAdmin: mockSupabaseAdmin,
}));

vi.mock("../middleware/rateLimit", () => ({
  aiRateLimitMiddleware: async (c: any, next: any) => await next(),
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
  mockRpc.mockResolvedValue({ data: "new-batch-uuid", error: null });
});

afterEach(() => {
  vi.resetModules();
});

describe("PDKT Mailbox Batch Route E2E", () => {
  describe("POST /mailbox/batch", () => {
    it("creates batch successfully and returns new id", async () => {
      await createAuthenticatedApp("trainer");
      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-token",
        },
        body: JSON.stringify({
          client_request_id: "req-abc",
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "This is a test snippet",
          scenario_snapshot: {
            id: "s1",
            title: "T",
            description: "D",
            objective: "O",
            required_points: [],
            category: "Sales",
            isActive: true,
          },
          config_snapshot: {
            scenarios: [],
            consumerType: {
              id: "c1",
              name: "C",
              description: "D",
              behaviors: [],
              traits: [],
            },
            writingStyleMode: "training",
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
            selectedModel: "gpt",
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "Test body",
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
        }),
      });

      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data).toBe("new-batch-uuid");
      expect(mockRpc).toHaveBeenCalledWith("submit_pdkt_mailbox_batch", {
        p_client_request_id: "req-abc",
        p_sender_name: "Test Sender",
        p_sender_email: "test@sender.com",
        p_subject: "Welcome",
        p_snippet: "This is a test snippet",
        p_scenario_snapshot: expect.any(Object),
        p_config_snapshot: expect.any(Object),
        p_inbound_email: expect.any(Object),
      });
    });

    it("saves a signed retry draft without accepting a browser-supplied snapshot", async () => {
      await createAuthenticatedApp("trainer");
      const draft = createPdktMailboxRetryDraft({
        actorId: "test-user-id",
        batch: {
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Frozen subject",
          snippet: "Snippet",
          scenario_snapshot: {} as any,
          config_snapshot: {} as any,
          inbound_email: {
            id: "frozen-email",
            from: "test@sender.com",
            to: "ojk@example.test",
            subject: "Frozen subject",
            body: "Generated once",
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
          simulationSubject: {
            type: "participant",
            participantId: "123e4567-e89b-12d3-a456-426614174000",
          },
        } as any,
        simulationSubjectSnapshot: {
          type: "participant",
          participantId: "123e4567-e89b-12d3-a456-426614174000",
          displayName: "Andi",
          batchName: "Batch 12",
          team: "Tim Alpha",
        },
      });

      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mailboxDraftToken: draft.token }),
      });

      expect(res.status).toBe(200);
      expect(mockRpc).toHaveBeenCalledWith(
        "submit_pdkt_mailbox_batch_with_subject",
        expect.objectContaining({
          p_inbound_email: expect.objectContaining({ body: "Generated once" }),
          p_subject_name: "Andi",
          p_subject_batch_name: "Batch 12",
          p_subject_team: "Tim Alpha",
        }),
      );
    });

    it("rejects an oversized inbound email body before calling the mailbox RPC", async () => {
      await createAuthenticatedApp("trainer");
      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "Snippet",
          scenario_snapshot: {
            id: "s1",
            title: "T",
            description: "D",
            category: "Sales",
            isActive: true,
          },
          config_snapshot: {
            scenarios: [],
            consumerType: { id: "c1", name: "C", description: "D" },
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "x".repeat(50_001),
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
        }),
      });

      expect(res.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects a mailbox config snapshot with more than one scenario", async () => {
      await createAuthenticatedApp("trainer");
      const scenario = {
        id: "s1",
        title: "T",
        description: "D",
        category: "Sales",
        isActive: true,
      };
      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "Snippet",
          scenario_snapshot: scenario,
          config_snapshot: {
            scenarios: [scenario, { ...scenario, id: "s2" }],
            consumerType: { id: "c1", name: "C", description: "D" },
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "Valid body",
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
        }),
      });

      expect(res.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("accepts a large attachment that is excluded from prompt limits", async () => {
      await createAuthenticatedApp("trainer");
      const attachment = `data:image/png;base64,${"A".repeat(60_000)}`;
      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "Snippet",
          scenario_snapshot: {
            id: "s1",
            title: "T",
            description: "D",
            category: "Sales",
            isActive: true,
          },
          config_snapshot: {
            scenarios: [],
            consumerType: { id: "c1", name: "C", description: "D" },
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "Valid body",
            timestamp: new Date().toISOString(),
            isAgent: false,
            attachments: [attachment],
          },
        }),
      });

      expect(res.status).toBe(200);
      expect(mockRpc).toHaveBeenCalledWith(
        "submit_pdkt_mailbox_batch",
        expect.objectContaining({
          // Stored as a Storage link, never as a base64 copy.
          p_inbound_email: expect.objectContaining({
            attachments: [
              expect.stringMatching(/^https:\/\/storage\.test\/.+\.png$/),
            ],
          }),
        }),
      );
    });

    it("sanitizes 'function not found' error but logs it", async () => {
      await createAuthenticatedApp("trainer");
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          message: "function submit_pdkt_mailbox_batch does not exist",
          code: "42883",
        },
      });

      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_request_id: "req-abc",
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "Snippet",
          scenario_snapshot: {
            id: "s1",
            title: "T",
            description: "D",
            objective: "O",
            required_points: [],
            category: "Sales",
            isActive: true,
          },
          config_snapshot: {
            scenarios: [],
            consumerType: {
              id: "c1",
              name: "C",
              description: "D",
              behaviors: [],
              traits: [],
            },
            writingStyleMode: "training",
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
            selectedModel: "gpt",
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "Test body",
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
        }),
      });

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.message).toBe(
        "Terjadi kesalahan saat memproses permintaan.",
      );

      expect(consoleSpy).toHaveBeenCalledWith(
        "[PDKT /mailbox/batch] Raw error:",
        expect.any(Object),
      );
      consoleSpy.mockRestore();
    });

    it("sanitizes token expired/jwt errors", async () => {
      await createAuthenticatedApp("trainer");
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "JWT expired", code: "PGRST301" },
      });

      const res = await app.request("/api/v1/pdkt/mailbox/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_request_id: "req-abc",
          sender_name: "Test Sender",
          sender_email: "test@sender.com",
          subject: "Welcome",
          snippet: "Snippet",
          scenario_snapshot: {
            id: "s1",
            title: "T",
            description: "D",
            objective: "O",
            required_points: [],
            category: "Sales",
            isActive: true,
          },
          config_snapshot: {
            scenarios: [],
            consumerType: {
              id: "c1",
              name: "C",
              description: "D",
              behaviors: [],
              traits: [],
            },
            writingStyleMode: "training",
            identity: { name: "N", email: "E", city: "C", bodyName: "N" },
            selectedModel: "gpt",
          },
          inbound_email: {
            id: "e1",
            from: "a@b.com",
            to: "c@d.com",
            subject: "S",
            body: "Test body",
            timestamp: new Date().toISOString(),
            isAgent: false,
          },
        }),
      });

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.message).toBe(
        "Sesi Anda telah berakhir. Silakan masuk kembali.",
      );
    });
  });
});
