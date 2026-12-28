import { beforeEach, describe, expect, it, vi } from "vitest";

let queryError: { message: string } | null = null;
const yearRows = Array.from({ length: 1101 }, (_, index) => ({
  tahun: index < 1000 ? 2026 : 2025,
}));

function buildYearQuery() {
  let before = Number.POSITIVE_INFINITY;
  let limit = 1000;
  const q: any = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: any) => {
            if (queryError) return resolve({ data: null, error: queryError });
            return resolve({
              data: yearRows.filter((r) => r.tahun < before).slice(0, limit),
              error: null,
            });
          };
        }
        if (prop === "lt") {
          return (_column: string, value: number) => {
            before = value;
            return q;
          };
        }
        if (prop === "limit") {
          return (count: number) => {
            limit = count;
            return q;
          };
        }
        return (..._args: any[]) => q;
      },
    },
  );
  return q;
}

vi.mock("../lib/supabase", () => ({
  supabaseAdmin: {
    from: vi.fn(() => buildYearQuery()),
  },
  createAdminClient: vi.fn(),
}));

vi.mock("../services/sidak/period-indicator", () => ({
  getIndicators: vi.fn().mockResolvedValue([]),
  getPeriods: vi.fn().mockResolvedValue([]),
}));

import { getAvailableYears } from "../services/sidak/service-trends";

describe("getAvailableYears", () => {
  beforeEach(() => {
    queryError = null;
  });

  it("returns years whose rows start beyond the 1000-row boundary", async () => {
    await expect(getAvailableYears()).resolves.toEqual([2026, 2025]);
  });

  it("throws when a query fails", async () => {
    queryError = { message: "years query failed" };

    await expect(getAvailableYears()).rejects.toThrow("years query failed");
  });
});
