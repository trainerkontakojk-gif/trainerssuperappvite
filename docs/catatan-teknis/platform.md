# Platform: API, login, dan klien web

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Proses API dan pekerja latar

Kode: `apps/api/src/api-runtime.ts`

API runtime — owns the HTTP server AND the embedded Telefun scoring and
KETIK review workers in a single process (no standalone worker services).

Startup order: HTTP listen first (after `env` was validated by the
entrypoint), then each embedded worker once iff its
TELEFUN_SCORING_WORKER_ENABLED / KETIK_REVIEW_WORKER_ENABLED === "true".
Disabled/unset worker config keeps the API alive and only logs.
Explicitly-enabled-but-invalid worker config throws before traffic is
accepted.

Shutdown order: both workers shut down (in parallel), then HTTP close, then
exit code 0 — or 1 when the KETIK worker could not fence its active claim
(lease expiry then recovers it). A second signal never double-shuts-down.

Rolling deploys: on SIGTERM with drainDelayMs > 0, the process first moves
to "draining" (/api/health answers 503) and keeps serving for drainDelayMs,
so the proxy stops routing here before the listener closes. SIGINT, or a
second signal during the drain, skips the rest of the wait.

Muat awal (`apps/api/src/index.ts`): di produksi, API langsung memuat temuan
SIDAK lewat `loadAgentMonths()` setelah menyala, karena setiap deploy
mengosongkan ingatan itu dan pembuka halaman pertama yang menunggu. Bila gagal,
API tetap jalan, mencatatnya di log, dan data dimuat saat halaman pertama
dibuka.

## Ingatan login 60 detik

Kode: `apps/api/src/lib/auth-cache.ts`

Short-lived memory of a verified login (database scalability item 2,
plans/markdown/auth-check-cache.md). Without it every API request asks
Supabase Auth whether the token is still valid and reads the profile again.

Fajar's decision (2026-12-09): a login is remembered for at most 60 seconds,
so on another API instance a deactivated or logged-out account is refused at
most 60 seconds later. On this instance every logout path calls
`forgetAuthUser`, so the refusal there is immediate. Only a login that passed
every check is remembered; the per-request checks (status, expiry, role) run
again on the remembered profile each time.

`AUTH_CACHE_TTL_MS` overrides the 60 s default (0 turns the cache off). Tests
default to 0 because many E2E specs change a profile in SQL and expect the
very next request to see it.

## Pencatatan pemakaian data per akun

Kode: `apps/api/src/lib/usage-meter.ts`

Pemakaian data per akun (plans/markdown/account-usage-monitoring.md).

Supabase melaporkan egress per proyek, bukan per akun. Hampir semua data
dibaca lewat API ini dengan kunci service role, jadi log Supabase hanya
melihat "server". Modul ini menghitung, di dalam proses API, berapa byte
yang dibaca dari Supabase untuk setiap permintaan, lalu menjumlahkannya per
hari (WIB), akun, dan modul.

Supaya pencatatan tidak menambah beban, angka disimpan di memori dan dikirim
ke `record_api_usage` sekali tiap beberapa menit sebagai ringkasan, bukan
satu baris per klik. Bacaan di luar permintaan user (pekerja latar seperti
KETIK review dan Telefun scoring) dicatat tanpa akun dengan modul
`latar_belakang`.

Setiap permintaan juga menambah lamanya (`duration_ms`) dan, bila butuh 1
detik atau lebih, satu `slow_requests`, supaya kecepatan tiap modul bisa
dibandingkan sebelum dan sesudah perubahan (plans/markdown/ukur-kecepatan-api.md).

## Batas permintaan per IP

Kode: `apps/api/src/middleware/rateLimit.ts`

First line, before auth: 200 requests per minute per client IP. A request
that then passes `authMiddleware` gives its IP slot back, because
`userRateLimitMiddleware` counts it against the signed-in user instead. So
the IP bucket only fills with requests that never signed in (no token, a
bad token, a blocked account, or `/public/*`), which keeps token spraying
and anonymous floods capped per IP, while a whole office behind one IP is no
longer limited as if it were one person.

## Alamat dasar klien RPC

Kode: `apps/web/src/lib/api/rpc-client.ts`

Base URL for the Hono RPC client.

The Hono server is mounted with `basePath("/api")`, and routes
are under `/v1/*`. The `hc` client uses this value as the prefix
and appends route paths (e.g. `/v1/me`) automatically.

In dev, Vite proxies `/api` → target API server (see vite.config.ts).
In production, same-origin `/api` works via the Hono server's basePath.

If `VITE_API_URL` is set (e.g. `https://api.example.com/api/v1`),
the trailing `/v1` is stripped so the HC client's base matches the
Hono `basePath("/api")`.

## Muat ulang setelah deploy

Kode: `apps/web/src/lib/stale-chunk-reload.ts`

After a redeploy, a tab still running the previous build requests lazy
chunks whose hashed files are gone, so the import fails with a 404. Vite
reports that as `vite:preloadError`; reloading picks up the new build.

At most one reload per build: the entry script URL (hashed per build) is
remembered for the tab, and a second failure on the same build is left to
the normal error UI instead of reloading in a loop.
