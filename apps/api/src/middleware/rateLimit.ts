import { Context, Next } from "hono";
import { TELEFUN_GEMINI_LIVE_TRANSPORT } from "@trainers/types";

export interface TelefunDistributedRateLimitClient {
  rpc(
    functionName: "consume_telefun_realtime_rate_limit",
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
}

export type TelefunRateLimitScope = "session-create" | "session-write";

export class TelefunDistributedRateLimitError extends Error {
  constructor() {
    super("distributed rate limit unavailable");
    this.name = "TelefunDistributedRateLimitError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export async function consumeTelefunDistributedRateLimit(input: {
  client: TelefunDistributedRateLimitClient;
  userId: string;
  sessionId?: string;
  provider:
    | "openai-webrtc"
    | typeof TELEFUN_GEMINI_LIVE_TRANSPORT
    | "openai-websocket";
  scope: TelefunRateLimitScope;
  requestLimit: number;
  windowSeconds?: number;
}): Promise<{
  allowed: boolean;
  remaining: number;
  resetAt: string;
  reason: string;
}> {
  const scopeKey = [
    `user:${input.userId}`,
    ...(input.sessionId ? [`session:${input.sessionId}`] : []),
    `provider:${input.provider}`,
    input.scope,
  ].join(":");
  let result: { data: unknown; error: unknown };
  try {
    result = await input.client.rpc("consume_telefun_realtime_rate_limit", {
      p_scope_key: scopeKey,
      p_user_id: input.userId,
      p_session_id: input.sessionId ?? null,
      p_provider: input.provider,
      p_window_seconds: Math.max(
        1,
        Math.min(3_600, Math.floor(input.windowSeconds ?? 60)),
      ),
      p_request_limit: Math.max(
        1,
        Math.min(10_000, Math.floor(input.requestLimit)),
      ),
    });
  } catch {
    throw new TelefunDistributedRateLimitError();
  }
  const row =
    Array.isArray(result.data) && result.data.length === 1
      ? result.data[0]
      : result.data;
  if (result.error || !isRecord(row)) {
    throw new TelefunDistributedRateLimitError();
  }
  const remaining = row.remaining;
  const resetAt = row.reset_at;
  const reason = row.reason;
  if (
    typeof row.allowed !== "boolean" ||
    typeof remaining !== "number" ||
    !Number.isSafeInteger(remaining) ||
    remaining < 0 ||
    typeof resetAt !== "string" ||
    resetAt.length > 64 ||
    typeof reason !== "string" ||
    reason.length > 128
  ) {
    throw new TelefunDistributedRateLimitError();
  }
  return {
    allowed: row.allowed,
    remaining,
    resetAt,
    reason,
  };
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const globalStore = new Map<string, RateLimitEntry>();
const userStore = new Map<string, RateLimitEntry>();
const aiStore = new Map<string, RateLimitEntry>();
const guestStore = new Map<string, RateLimitEntry>();

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 200;
const MAX_AI_REQUESTS = 50;
const MAX_GUEST_REQUESTS = 90;

const MAX_CLIENT_IP_LENGTH = 64;

/**
 * Client address for per-IP buckets. Railway's edge appends the real peer as
 * the rightmost X-Forwarded-For hop; every hop to its left is caller-supplied,
 * so keying on those lets a caller mint a fresh bucket per request.
 *
 * On Render the request crosses Cloudflare first, which overwrites
 * `CF-Connecting-IP` with the real peer; the rightmost hop there can be a
 * proxy address that every client shares.
 */
function resolveClientIp(c: Context): string {
  if (process.env.RENDER) {
    const cfIp = c.req.header("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp.slice(0, MAX_CLIENT_IP_LENGTH);
  }
  const hops = c.req.header("x-forwarded-for")?.split(",") ?? [];
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i].trim();
    if (hop) return hop.slice(0, MAX_CLIENT_IP_LENGTH);
  }
  return "local";
}

function getKey(c: Context): string {
  const profile = c.get("profile") as
    | { role?: string; full_name?: string }
    | undefined;
  const user = c.get("user") as { id?: string } | undefined;
  if (profile && user?.id) return `user:${user.id}`;
  return `ip:${resolveClientIp(c)}`;
}

/**
 * Id of the user that `authMiddleware` verified with Supabase Auth for this
 * request. It is only ever set from the token check, never from a header, so
 * one caller cannot spend another user's bucket.
 */
function verifiedUserId(c: Context): string | undefined {
  const user = c.get("user") as { id?: unknown } | undefined;
  return typeof user?.id === "string" && user.id ? user.id : undefined;
}

/** Count one request in `store[key]`; true when it is over `limit`. */
function consume(
  c: Context,
  store: Map<string, RateLimitEntry>,
  key: string,
  limit: number,
): { entry: RateLimitEntry; limited: boolean } {
  const now = Date.now();
  let entry = store.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    store.set(key, entry);
  }

  entry.count++;

  c.res.headers.set("X-RateLimit-Limit", String(limit));
  c.res.headers.set(
    "X-RateLimit-Remaining",
    String(Math.max(0, limit - entry.count)),
  );
  c.res.headers.set(
    "X-RateLimit-Reset",
    String(Math.ceil(entry.resetAt / 1000)),
  );

  return { entry, limited: entry.count > limit };
}

function rateLimited(c: Context) {
  return c.json(
    {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please try again later.",
      },
    },
    429,
  );
}

/**
 * First line, before auth: 200 requests per minute per client IP. A request
 * that then passes `authMiddleware` gives its IP slot back, because
 * `userRateLimitMiddleware` counts it against the signed-in user instead. So
 * the IP bucket only fills with requests that never signed in (no token, a
 * bad token, a blocked account, or `/public/*`), which keeps token spraying
 * and anonymous floods capped per IP, while a whole office behind one IP is no
 * longer limited as if it were one person.
 */
export const rateLimitMiddleware = async (c: Context, next: Next) => {
  const ipKey = `ip:${resolveClientIp(c)}`;
  const { entry, limited } = consume(c, globalStore, ipKey, MAX_REQUESTS);
  if (limited) return rateLimited(c);

  try {
    await next();
  } finally {
    if (
      (verifiedUserId(c) || c.get("admittedGuest") === true) &&
      globalStore.get(ipKey) === entry
    ) {
      entry.count = Math.max(0, entry.count - 1);
    }
  }
};

/**
 * Live room guests have no account, and a whole meeting room can share one IP.
 * Call this only after the guest link was accepted: the request then counts
 * against that guest instead of the IP, like a signed-in user above. Returns
 * the 429 response when the guest is over the limit.
 */
export function limitAdmittedGuest(c: Context, guestKey: string) {
  c.set("admittedGuest", true);
  const now = Date.now();
  for (const [key, entry] of guestStore)
    if (now >= entry.resetAt) guestStore.delete(key);
  const { limited } = consume(c, guestStore, guestKey, MAX_GUEST_REQUESTS);
  return limited ? rateLimited(c) : null;
}

/**
 * Second line, after `authMiddleware`: 200 requests per minute per signed-in
 * user, whichever IP they come from.
 */
export const userRateLimitMiddleware = async (c: Context, next: Next) => {
  const userId = verifiedUserId(c);
  if (!userId) {
    // Mounted behind authMiddleware, so this means a wiring mistake: fail
    // closed rather than let the request through unlimited.
    return c.json(
      {
        success: false,
        error: { code: "UNAUTHORIZED", message: "Unauthorized" },
      },
      401,
    );
  }
  const { limited } = consume(c, userStore, `user:${userId}`, MAX_REQUESTS);
  if (limited) return rateLimited(c);
  await next();
};

export const aiRateLimitMiddleware = async (c: Context, next: Next) => {
  const key = getKey(c);
  const now = Date.now();
  let entry = aiStore.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    aiStore.set(key, entry);
  }

  entry.count++;

  c.res.headers.set("X-AiRateLimit-Limit", String(MAX_AI_REQUESTS));
  c.res.headers.set(
    "X-AiRateLimit-Remaining",
    String(Math.max(0, MAX_AI_REQUESTS - entry.count)),
  );
  c.res.headers.set(
    "X-AiRateLimit-Reset",
    String(Math.ceil(entry.resetAt / 1000)),
  );

  if (entry.count > MAX_AI_REQUESTS) {
    return c.json(
      {
        success: false,
        error: {
          code: "AI_RATE_LIMITED",
          message: "AI requests limit reached. Please try again later.",
        },
      },
      429,
    );
  }

  await next();
};

// Cache sweep only: unref so it never keeps the process alive after SIGTERM.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of globalStore) {
    if (now >= entry.resetAt) globalStore.delete(key);
  }
  for (const [key, entry] of userStore) {
    if (now >= entry.resetAt) userStore.delete(key);
  }
  for (const [key, entry] of aiStore) {
    if (now >= entry.resetAt) aiStore.delete(key);
  }
}, 60_000).unref();
