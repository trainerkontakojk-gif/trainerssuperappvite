import type { MiddlewareHandler } from "hono";
import type { PracticeModule } from "@trainers/types";
import {
  PracticeQuotaError,
  assertPracticeOpen,
} from "../services/practice-quota";

/** Refuses accounts whose practice limit for the module is 0 (not opened). */
export function requirePracticeOpen(module: PracticeModule): MiddlewareHandler {
  return async (c, next) => {
    const user = c.get("user") as { id: string };
    try {
      await assertPracticeOpen(user.id, module);
    } catch (error: unknown) {
      if (error instanceof PracticeQuotaError)
        return c.json(error.toBody(), error.status);
      throw error;
    }
    await next();
  };
}
