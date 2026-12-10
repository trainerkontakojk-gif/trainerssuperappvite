import { createHash } from "node:crypto";
import type { User } from "@supabase/supabase-js";

/**
 * Short-lived memory of a verified login (database scalability item 2,
 * plans/markdown/auth-check-cache.md). Without it every API request asks
 * Supabase Auth whether the token is still valid and reads the profile again.
 *
 * Fajar's decision (2026-12-09): a login is remembered for at most 60 seconds,
 * so on another API instance a deactivated or logged-out account is refused at
 * most 60 seconds later. On this instance every logout path calls
 * `forgetAuthUser`, so the refusal there is immediate. Only a login that passed
 * every check is remembered; the per-request checks (status, expiry, role) run
 * again on the remembered profile each time.
 *
 * `AUTH_CACHE_TTL_MS` overrides the 60 s default (0 turns the cache off). Tests
 * default to 0 because many E2E specs change a profile in SQL and expect the
 * very next request to see it.
 */

const DEFAULT_TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;

type Entry<P> = { userId: string; user: User; profile: P; expires: number };

const entries = new Map<string, Entry<unknown>>();

function ttlMs(): number {
  const raw = process.env.AUTH_CACHE_TTL_MS;
  if (raw !== undefined && /^\d+$/.test(raw))
    return Math.min(Number(raw), DEFAULT_TTL_MS);
  return process.env.NODE_ENV === "test" ? 0 : DEFAULT_TTL_MS;
}

function keyOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Expiry of the JWT in ms, or 0 when it cannot be read. Only ever shortens. */
function tokenExpiryMs(token: string): number {
  const payload = token.split(".")[1];
  if (!payload) return 0;
  try {
    const exp = JSON.parse(Buffer.from(payload, "base64url").toString()).exp;
    return typeof exp === "number" ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export function recallAuth<P>(
  token: string,
): { user: User; profile: P } | null {
  const key = keyOf(token);
  const entry = entries.get(key) as Entry<P> | undefined;
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    entries.delete(key);
    return null;
  }
  return { user: entry.user, profile: entry.profile };
}

export function rememberAuth<P>(token: string, user: User, profile: P): void {
  const ttl = ttlMs();
  if (ttl <= 0) return;
  const expires = Math.min(Date.now() + ttl, tokenExpiryMs(token));
  if (expires <= Date.now()) return;
  if (entries.size >= MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  entries.set(keyOf(token), { userId: user.id, user, profile, expires });
}

/** Drops every remembered login of one account on this instance. */
export function forgetAuthUser(userId: string): void {
  for (const [key, entry] of entries)
    if (entry.userId === userId) entries.delete(key);
}
