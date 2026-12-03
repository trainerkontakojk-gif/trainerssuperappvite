# API rate limit — per signed-in user

- **Status:** Implementation is in `origin/main` via `8081db3c`. Deployment and the running API replica count remain unverified.
- **Risk lane:** Lane D (security: request throttling at the public API boundary, auth ordering).
- **Requested by:** Fajar, 2026-12-02 ("Perbaiki rate limit-nya"), after the concurrent-user capacity check found the per-IP limit is the first ceiling when the whole office shares one IP.

## Requirement

`rateLimitMiddleware` allowed 200 requests per minute per client IP on `/api/v1/*`, counted before auth. An office reaches the API through one public IP, so every trainer shared one bucket. The KETIK review waiting screen polls every 3 seconds (20 requests per minute), so about 10 users waiting together exhausted it and the rest got `429 RATE_LIMITED`.

Acceptance:

1. Two signed-in users behind the same IP keep separate 200/minute buckets.
2. A signed-in user is still capped at 200/minute, from any IP.
3. Signed-in traffic does not fill the IP bucket used for requests that never sign in.
4. Requests that fail auth (no token, bad token, blocked account) stay capped at 200/minute per IP, and that cap is checked before the Supabase token lookup.
5. The user key comes only from the token that Supabase Auth verified, never from a header.
6. Existing client-IP behaviour (`rate-limit-client-ip-api.spec.ts`) is unchanged.

## Design

- `rateLimitMiddleware` (before auth) still counts every request against the client IP and blocks over 200. After the request, if `authMiddleware` set a verified `user`, the IP slot is given back. The IP bucket therefore holds only unauthenticated requests plus in-flight ones.
- New `userRateLimitMiddleware`, mounted after `authMiddleware` on `/v1/*`, counts against `user:<verified id>` with the same 200/minute limit and overwrites the `X-RateLimit-*` headers. If no verified user is present it fails closed with 401.
- Trade-off kept on purpose: a flood of failed sign-ins from an IP also blocks signed-in users on that IP for the rest of the window, because the IP check runs before the token lookup.
- The store is in-memory per API process. Easing the 3-second KETIK polling remains out of scope.

## Tasklist

- [x] RED: `apps/web/e2e/rate-limit-per-user-api.spec.ts` (real API app in-process, loopback Supabase stub, loopback fetch guard). 3 of 4 failed before the change for the expected reasons.
- [x] GREEN: two-layer limiter in `apps/api/src/middleware/rateLimit.ts`, wired in `apps/api/src/app.ts`.
- [x] Register the stub project in `playwright.api.config.ts` and the CI no-backend list.
- [x] Docs: `docs/architecture.md` rate-limit note.
- [x] Regression E2E: an inactive account gets `403 ACCOUNT_INACTIVE`, uses the last slot in the shared IP bucket, and the next request from that IP gets `429 RATE_LIMITED`.
- [x] Regression E2E: when `x-user-id` names another user, the request spends the verified token holder's quota and the other user's quota stays available.
- [ ] Directly assert the number of Supabase Auth token lookups before and after the IP cap. The current E2E checks response status and bucket behavior.
