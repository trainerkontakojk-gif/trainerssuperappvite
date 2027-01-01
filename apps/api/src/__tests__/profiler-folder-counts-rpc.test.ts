import { describe, it, expect, vi, beforeEach } from "vitest";

const fromMock = vi.fn();
let failing = false;

const TABLES: Record<string, unknown[]> = {
  profiler_years: [{ id: "y-2026", year: 2026, label: "Tahun 2026" }],
  profiler_folders: [
    { id: "a", name: "Batch A", parent_id: null, year_id: "y-2026" },
    { id: "b", name: "Batch B", parent_id: null, year_id: "y-2026" },
  ],
  profiler_peserta: [
    { id: "id-1", batch_name: "Batch A", tim: "Call" },
    { id: "id-2", batch_name: "Batch B", tim: "Chat" },
    { id: "id-3", batch_name: "Batch B", tim: "Chat" },
  ],
  profiler_team_history: [],
};

function query(table: string) {
  const result = failing
    ? { data: null, error: { message: "read failed" } }
    : { data: TABLES[table] ?? [], error: null };
  const chain: unknown = new Proxy(
    {},
    {
      get: (_target, prop) =>
        prop === "then"
          ? (...args: Parameters<Promise<unknown>["then"]>) =>
              Promise.resolve(result).then(...args)
          : () => chain,
    },
  );
  return chain;
}

vi.mock("../lib/supabase", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      fromMock(table);
      return query(table);
    },
  },
  createAdminClient: vi.fn(),
}));

import { getFolderCounts } from "../services/profiler-service";

describe("getFolderCounts", () => {
  beforeEach(() => {
    fromMock.mockReset();
    failing = false;
  });

  it("counts everyone when accessibleIds is omitted", async () => {
    await expect(getFolderCounts()).resolves.toEqual({
      "Batch A": 1,
      "Batch B": 2,
    });
  });

  it("short-circuits to empty object when accessibleIds is an empty array", async () => {
    await expect(getFolderCounts([])).resolves.toEqual({});
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("counts only the people in scope", async () => {
    await expect(getFolderCounts(["id-2"])).resolves.toEqual({ "Batch B": 1 });
  });

  it("throws when the data cannot be read", async () => {
    failing = true;
    await expect(getFolderCounts()).rejects.toThrow("read failed");
  });
});
