import type { PracticeModule, PracticeQuotaStatus } from "@trainers/types";
import { useApi } from "./useApi";

export type PracticeQuotaState = "loading" | "error" | "ready";

/**
 * Today's practice limit for one module (GET /me/practice-quota). The server
 * is the authority; this only explains a refusal before the person clicks.
 * `open` stays false until the limit is known: limit 0 means the module is not
 * opened for the account, while a used-up positive limit only stops new starts.
 */
export function usePracticeQuota(module: PracticeModule) {
  const { data, error, refetch } =
    useApi<PracticeQuotaStatus[]>("/me/practice-quota");
  const status = data?.find((entry) => entry.module === module) ?? null;
  const blocked =
    status !== null && status.limit !== null && status.used >= status.limit;
  const state: PracticeQuotaState = error
    ? "error"
    : data
      ? "ready"
      : "loading";
  const open = state === "ready" && status !== null && status.limit !== 0;
  return { status, blocked, state, open, refetch };
}
