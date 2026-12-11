# API login check cache (database scalability, item 2)

Lane D (auth). Source: read-only prod audit 2026-12-09.

## Requirement

- Every API request today calls Supabase Auth `getUser` and reads `profiles` before any work
  (~860 auth calls and ~1,500 profile reads a day at today's load; it grows with every click).
- Fajar's decision (2026-12-09, option "Ya, simpan 60 detik"): remember a verified login for at
  most 60 seconds. A deactivated or logged-out account may still pass on *another* API instance
  for up to 60 seconds; on the instance that ended the logins it is refused immediately.

## Design

- `apps/api/src/lib/auth-cache.ts`: in-memory map keyed by SHA-256 of the token (the token itself
  is never stored as a key), value = user + profile row, expiry = min(now + 60 s, JWT `exp`),
  bounded at 5,000 entries (oldest dropped).
- `authMiddleware` uses the remembered user + profile when present and re-runs every check
  (deleted, status, masa aktif, role) on it each request. Only a login that passed all checks is
  remembered.
- `endAllLogins` (suspend, reject, delete, demote, masa aktif) and `revokeOwnSessions`
  (logout everywhere) forget the user before and after revoking.
- `AUTH_CACHE_TTL_MS` (max 60000, 0 = off). Default 0 under `NODE_ENV=test`, because many specs
  change a profile in SQL and expect the next request to see it.

## Tasklist

- [x] RED: `apps/web/e2e/auth-check-cache-api.spec.ts` (3 getUser calls for 3 requests)
- [x] GREEN: cache + invalidation; removing the invalidation makes the deactivation test RED
- [ ] Merge after the Telefun session of 2026-12-10
