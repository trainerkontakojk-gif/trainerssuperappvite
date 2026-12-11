import { Context, Next } from "hono";
import { meterRequest } from "../lib/usage-meter";

export const requestLogger = async (c: Context, next: Next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;
  const userId = () =>
    (c.get("user") as { id?: string } | undefined)?.id ?? null;

  // Counts this request and the Supabase bytes it reads for its account.
  await meterRequest(path, userId, () => next());

  const duration = Date.now() - start;
  const status = c.res.status;

  console.log(`[${method}] ${path} ${status} ${duration}ms ${userId() || "anon"}`);
};
