import type { MiddlewareHandler } from "hono";
import {
  CLOUDFLARE_WORKER_BLOCKED_BODY,
  CLOUDFLARE_WORKER_HEADER,
  isCloudflareWorkerRequest,
} from "@trainers/types";
import { applySecurityHeaders } from "./securityHeaders";

// Runs before robots.txt, CORS and every /api route: a request forwarded by a
// Cloudflare Worker gets 403 and no CORS headers (packages/types
// cloudflare-worker-guard.ts explains why).
export const cloudflareWorkerGuard: MiddlewareHandler = async (c, next) => {
  if (!isCloudflareWorkerRequest(c.req.header(CLOUDFLARE_WORKER_HEADER))) {
    await next();
    return;
  }
  const res = c.json(CLOUDFLARE_WORKER_BLOCKED_BODY, 403);
  applySecurityHeaders(res.headers);
  return res;
};
