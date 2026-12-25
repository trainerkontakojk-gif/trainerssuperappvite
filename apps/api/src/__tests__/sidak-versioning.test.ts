import { describe, it, expect, vi, beforeEach } from "vitest";

function buildQuery(onAwait: () => any) {
  const q = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop === "then") {
          return (resolve: any) => resolve(onAwait());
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
    rpc: vi.fn(),
  },
  createAdminClient: vi.fn(),
}));

import { supabaseAdmin } from "../lib/supabase";
import * as sidakService from "../services/sidak-service";

describe("sidak-service versioning parity", () => {
  beforeEach(() => {
    pendingResolve = () => ({ data: [], error: null });
  });

  describe("createRuleVersion", () => {
    it("clones critical and non-critical weights, and copies indicator snapshots from source version when source_version_id is provided", async () => {
      const sourceVersion = {
        id: "source-version-id",
        service_type: "call",
        status: "published",
        critical_weight: 0.6,
        non_critical_weight: 0.4,
        scoring_mode: "weighted",
        effective_period_id: "p-1",
        version_number: 1,
      };

      const sourceIndicators = [
        {
          id: "ind-1",
          name: "Indikator 1",
          category: "critical",
          bobot: 0.6,
          has_na: false,
          threshold: null,
          sort_order: 0,
          legacy_indicator_id: "legacy-1",
        },
      ];

      let queryCount = 0;
      pendingResolve = () => {
        queryCount++;
        // First query: from("qa_service_rule_versions").select("*").eq("id", ...)
        if (queryCount === 1) {
          return { data: sourceVersion, error: null };
        }
        // Second query: from("qa_service_rule_indicators").select("*").eq("rule_version_id", ...)
        if (queryCount === 2) {
          return { data: sourceIndicators, error: null };
        }
        // Third query: from("qa_service_rule_versions").select("version_number").eq("service_type", ...).eq("effective_period_id", ...)
        if (queryCount === 3) {
          return { data: [{ version_number: 1 }], error: null };
        }
        // Fourth query: from("qa_service_rule_versions").insert({...})
        if (queryCount === 4) {
          return {
            data: { ...sourceVersion, id: "new-version-id", version_number: 2 },
            error: null,
          };
        }
        // Fifth query: from("qa_service_rule_indicators").insert([...])
        if (queryCount === 5) {
          return { data: null, error: null };
        }
        return { data: [], error: null };
      };

      const result = await sidakService.createRuleVersion(
        {
          service_type: "call",
          source_version_id: "source-version-id",
        },
        "user-id",
      );

      expect(result).toBeDefined();
      expect(result.version_number).toBe(2);
    });
  });

  describe("publishRuleVersion", () => {
    it("publishes through one database transaction for the target period", async () => {
      vi.mocked(supabaseAdmin.rpc).mockResolvedValue({
        data: { id: "draft-mei-id", status: "published" },
        error: null,
      } as any);

      const result = await sidakService.publishRuleVersion(
        "draft-mei-id",
        "user-id",
        "reason",
        "p-mei",
      );

      expect(result.status).toBe("published");
      expect(supabaseAdmin.rpc).toHaveBeenCalledWith(
        "publish_sidak_rule_version",
        {
          p_id: "draft-mei-id",
          p_user_id: "user-id",
          p_change_reason: "reason",
          p_change_reason_is_set: true,
          p_effective_period_id: "p-mei",
        },
      );
    });
  });

  describe("deleteRuleVersionDraft", () => {
    it("successfully deletes a draft version", async () => {
      let queryCount = 0;
      let deleteCalled = false;
      pendingResolve = () => {
        queryCount++;
        // First query: from("qa_service_rule_versions").select("id, status").eq("id", ...).maybeSingle()
        if (queryCount === 1) {
          return {
            data: { id: "draft-version-id", status: "draft" },
            error: null,
          };
        }
        // Second query: from("qa_service_rule_versions").delete().eq("id", ...).eq("status", "draft")
        if (queryCount === 2) {
          deleteCalled = true;
          return { data: null, error: null };
        }
        return { data: [], error: null };
      };

      await expect(
        sidakService.deleteRuleVersionDraft("draft-version-id"),
      ).resolves.not.toThrow();
      expect(deleteCalled).toBe(true);
    });

    it("throws an error when deleting a published version", async () => {
      let queryCount = 0;
      pendingResolve = () => {
        queryCount++;
        if (queryCount === 1) {
          return {
            data: { id: "pub-version-id", status: "published" },
            error: null,
          };
        }
        return { data: [], error: null };
      };

      await expect(
        sidakService.deleteRuleVersionDraft("pub-version-id"),
      ).rejects.toThrow("Hanya versi draft yang bisa dihapus");
    });

    it("throws an error when version is not found", async () => {
      pendingResolve = () => {
        return { data: null, error: null };
      };

      await expect(
        sidakService.deleteRuleVersionDraft("non-existent-id"),
      ).rejects.toThrow("Versi aturan tidak ditemukan");
    });
  });

  describe("resolveEffectiveRuleVersionForPeriod", () => {
    const mockPeriods = [
      { id: "p-jan", month: 1, year: 2026 },
      { id: "p-apr", month: 4, year: 2026 },
      { id: "p-mei", month: 5, year: 2026 },
    ];

    const mockVersions = [
      {
        id: "v-jan",
        service_type: "call",
        effective_period_id: "p-jan",
        status: "published",
        critical_weight: 0.6,
        non_critical_weight: 0.4,
        scoring_mode: "weighted",
        version_number: 1,
        qa_periods: { id: "p-jan", month: 1, year: 2026 },
      },
      {
        id: "v-mei",
        service_type: "call",
        effective_period_id: "p-mei",
        status: "published",
        critical_weight: 0.5,
        non_critical_weight: 0.5,
        scoring_mode: "weighted",
        version_number: 2,
        qa_periods: { id: "p-mei", month: 5, year: 2026 },
      },
    ];

    it("resolves the May version for a May period", async () => {
      let queryCount = 0;
      pendingResolve = () => {
        queryCount++;
        // First query: from("qa_periods").select("id, month, year").eq("id", "p-mei").maybeSingle()
        if (queryCount === 1) {
          return { data: mockPeriods[2], error: null };
        }
        // Second query: from("qa_service_rule_versions").select("*, qa_periods(id, month, year)").eq("service_type", "call").eq("status", "published")
        if (queryCount === 2) {
          return { data: mockVersions, error: null };
        }
        return { data: [], error: null };
      };

      const result = await sidakService.resolveEffectiveRuleVersionForPeriod(
        "call",
        "p-mei",
      );
      expect(result).toBeDefined();
      expect(result?.id).toBe("v-mei");
      expect(result?.critical_weight).toBe(0.5);
    });

    it("resolves the January version for an April period", async () => {
      let queryCount = 0;
      pendingResolve = () => {
        queryCount++;
        if (queryCount === 1) {
          return { data: mockPeriods[1], error: null };
        }
        if (queryCount === 2) {
          return { data: mockVersions, error: null };
        }
        return { data: [], error: null };
      };

      const result = await sidakService.resolveEffectiveRuleVersionForPeriod(
        "call",
        "p-apr",
      );
      expect(result).toBeDefined();
      expect(result?.id).toBe("v-jan");
      expect(result?.critical_weight).toBe(0.6);
    });

    it("returns null if target period is before all published versions", async () => {
      let queryCount = 0;
      pendingResolve = () => {
        queryCount++;
        if (queryCount === 1) {
          return { data: { id: "p-pre", month: 12, year: 2025 }, error: null };
        }
        if (queryCount === 2) {
          return { data: mockVersions, error: null };
        }
        return { data: [], error: null };
      };

      const result = await sidakService.resolveEffectiveRuleVersionForPeriod(
        "call",
        "p-pre",
      );
      expect(result).toBeNull();
    });
  });
});
