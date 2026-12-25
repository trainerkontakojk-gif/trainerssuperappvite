import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock("../lib/supabase", () => ({
  createAdminClient: () => ({
    // No stored model policy: every AI task uses its code default.
    from: () => ({ select: async () => ({ data: [], error: null }) }),
    rpc: mockRpc,
  }),
}));

import * as ketikService from "../services/ketik-service";

describe("KETIK Worker Service", () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it("asks the database for the oldest queued job and reports an empty queue", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });

    const result = await ketikService.processOldestQueuedJob("worker1");

    expect(result).toEqual({ status: "no_jobs" });
    expect(mockRpc).toHaveBeenCalledWith(
      "claim_ketik_review",
      expect.objectContaining({ p_worker: "worker1", p_session: null }),
    );
  });
});
