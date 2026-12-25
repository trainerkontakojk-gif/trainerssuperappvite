import { describe, it, expect, vi, beforeEach } from "vitest";

const updateCalls: any[] = [];
const rpcCalls: Array<{ name: string; args: any }> = [];
let rpcError: { code?: string; message: string } | null = null;

function buildQuery(onAwait: () => any) {
  const q = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return (resolve: any) => resolve(onAwait());
        if (prop === "update" || prop === "insert" || prop === "delete") {
          return (payload?: any) => {
            updateCalls.push({ method: String(prop), payload });
            return q;
          };
        }
        return () => q;
      },
    },
  );
  return q;
}

let pendingResolve: () => any = () => ({ data: [], error: null });

vi.mock("../lib/supabase", () => ({
  supabaseAdmin: {
    from: vi.fn(() => buildQuery(() => pendingResolve())),
    rpc: vi.fn(async (name: string, args: any) => {
      rpcCalls.push({ name, args });
      return { data: null, error: rpcError };
    }),
  },
  createAdminClient: vi.fn(),
}));

import * as adminService from "../services/admin-service";

describe("admin-service", () => {
  beforeEach(() => {
    pendingResolve = () => ({ data: [], error: null });
    updateCalls.length = 0;
    rpcCalls.length = 0;
    rpcError = null;
  });

  describe("getUsers", () => {
    it("returns all profiles", async () => {
      pendingResolve = () => ({
        data: [
          {
            id: "u1",
            email: "test@example.com",
            role: "agent",
            status: "active",
            is_deleted: false,
          },
        ],
        error: null,
      });
      const res = await adminService.getUsers();
      expect(res).toHaveLength(1);
      expect(res[0].email).toBe("test@example.com");
    });
  });

  describe("updateUserStatus", () => {
    it("updates status and logs activity", async () => {
      pendingResolve = () => ({ error: null });
      await expect(
        adminService.updateUserStatus(
          "target-id",
          "approved",
          "caller-id",
          "caller@example.com",
        ),
      ).resolves.toBeUndefined();
      expect(
        updateCalls.some(
          (call) =>
            call.method === "update" && call.payload?.status === "active",
        ),
      ).toBe(true);
    });

    it("maps rejected status to inactive in the database", async () => {
      pendingResolve = () => ({ error: null });
      await expect(
        adminService.updateUserStatus(
          "target-id",
          "rejected",
          "caller-id",
          "caller@example.com",
        ),
      ).resolves.toBeUndefined();
      expect(
        updateCalls.some(
          (call) =>
            call.method === "update" && call.payload?.status === "inactive",
        ),
      ).toBe(true);
    });

    it("prevents self-status updates", async () => {
      await expect(
        adminService.updateUserStatus(
          "caller-id",
          "approved",
          "caller-id",
          "caller@example.com",
        ),
      ).rejects.toThrow(
        "Anda tidak dapat mengubah status akun Anda sendiri dari panel ini",
      );
    });

    it("prevents trainer from changing an admin account status", async () => {
      pendingResolve = () => ({ data: { role: "admin" }, error: null });

      await expect(
        (adminService.updateUserStatus as any)(
          "admin-id",
          "rejected",
          "trainer-id",
          "trainer@example.com",
          "trainer",
        ),
      ).rejects.toThrow("Trainer tidak dapat mengubah akun admin");

      expect(updateCalls.some((call) => call.method === "update")).toBe(false);
    });
  });

  describe("updateUserRole", () => {
    it("updates role and logs activity", async () => {
      pendingResolve = () => ({ error: null });
      await expect(
        adminService.updateUserRole(
          "target-id",
          "leader",
          "caller-id",
          "caller@example.com",
          "admin",
        ),
      ).resolves.toBeUndefined();
    });

    it("prevents promoting to admin if caller is trainer", async () => {
      await expect(
        adminService.updateUserRole(
          "target-id",
          "admin",
          "caller-id",
          "caller@example.com",
          "trainer",
        ),
      ).rejects.toThrow("Trainer tidak dapat memberikan role admin");
    });

    it("prevents trainer from changing an existing admin account role", async () => {
      pendingResolve = () => ({ data: { role: "admin" }, error: null });

      await expect(
        adminService.updateUserRole(
          "admin-id",
          "leader",
          "trainer-id",
          "trainer@example.com",
          "trainer",
        ),
      ).rejects.toThrow("Trainer tidak dapat mengubah akun admin");

      expect(updateCalls.some((call) => call.method === "update")).toBe(false);
    });
  });

  describe("deleteUser", () => {
    it("soft deletes user and logs activity", async () => {
      pendingResolve = () => ({ error: null });
      await expect(
        adminService.deleteUser("target-id", "caller-id", "caller@example.com"),
      ).resolves.toBeUndefined();
    });
  });

  describe("getAccessGroups", () => {
    it("returns active access groups from the count view", async () => {
      pendingResolve = () => ({
        data: [
          {
            id: "g1",
            name: "Group A",
            description: "Desc A",
            scope_type: "union",
            is_active: true,
            created_at: "",
            item_count: "4",
          },
        ],
        error: null,
      });

      const res = await adminService.getAccessGroups();

      expect(res).toEqual([
        {
          id: "g1",
          name: "Group A",
          description: "Desc A",
          scope_type: "union",
          is_active: true,
          created_at: "",
          item_count: 4,
        },
      ]);
    });

    it("throws on view query error", async () => {
      pendingResolve = () => ({
        data: null,
        error: { message: "view broke" },
      });

      await expect(adminService.getAccessGroups()).rejects.toThrow("view broke");
    });
  });

  describe("createAccessGroup", () => {
    it("inserts access group", async () => {
      pendingResolve = () => ({
        data: {
          id: "g1",
          name: "New Group",
          description: "Desc",
          scope_type: "tim",
          is_active: true,
          created_at: "",
        },
        error: null,
      });
      const res = await adminService.createAccessGroup("New Group", "Desc");
      expect(res.name).toBe("New Group");
    });
  });

  // The database function applies each change in one transaction, so a failure
  // never leaves a half-saved request behind.
  describe("approveLeaderRequest", () => {
    it("self-approve guard", async () => {
      rpcError = { code: "P0001", message: "LEADER_ACCESS_SELF_REVIEW" };
      await expect(
        adminService.approveLeaderRequest("req-1", ["g1"], "caller-id"),
      ).rejects.toMatchObject({
        status: 403,
        message: "Akses milik sendiri tidak dapat disetujui atau diubah.",
      });
    });

    it("hides the database error and writes nothing itself when saving fails", async () => {
      rpcError = { code: "23503", message: "link failed" };
      await expect(
        adminService.approveLeaderRequest("req-1", ["g1"], "caller-id"),
      ).rejects.toMatchObject({
        status: 500,
        message:
          "Perubahan akses belum tersimpan. Coba lagi beberapa saat lagi.",
      });
      expect(updateCalls).toEqual([]);
    });
  });

  describe("reassignLeaderRequestGroups", () => {
    it("self-reassign guard", async () => {
      rpcError = { code: "P0001", message: "LEADER_ACCESS_SELF_REVIEW" };
      await expect(
        adminService.reassignLeaderRequestGroups("req-1", ["g1"], "caller-id"),
      ).rejects.toThrow(
        "Akses milik sendiri tidak dapat disetujui atau diubah.",
      );
    });

    it("reports a conflict when the request is no longer approved", async () => {
      rpcError = { code: "P0001", message: "LEADER_ACCESS_CONFLICT" };
      await expect(
        adminService.reassignLeaderRequestGroups("req-1", ["g1"], "caller-id"),
      ).rejects.toMatchObject({
        status: 409,
        message: "Permintaan akses sudah berubah. Muat ulang lalu coba lagi.",
      });
    });

    it("rejects groups that are no longer active", async () => {
      rpcError = { code: "P0001", message: "LEADER_ACCESS_INVALID_GROUPS" };
      await expect(
        adminService.reassignLeaderRequestGroups("req-1", ["g1"], "caller-id"),
      ).rejects.toMatchObject({
        status: 400,
        message: "Pilih grup akses yang masih aktif.",
      });
    });

    it("completes reassign successfully", async () => {
      await expect(
        adminService.reassignLeaderRequestGroups("req-1", ["g1"], "caller-id"),
      ).resolves.toBeUndefined();
      expect(rpcCalls).toEqual([
        {
          name: "transition_leader_access",
          args: {
            p_request_id: "req-1",
            p_reviewer_id: "caller-id",
            p_action: "groups",
            p_group_ids: ["g1"],
            p_note: null,
          },
        },
      ]);
    });
  });
});
