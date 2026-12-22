# Tolak permintaan lewat Cloudflare Worker (API dan Telefun)

Lane D (keamanan, perilaku layanan publik). Sumber: Fajar bertanya di chat (20 Des 2026) apakah serangan yang memakai Cloudflare Worker sebagai perantara bisa ditangkal di SuperApp dan quiz-duel, memilih cara di kode lewat PR (bukan blokir semua IP Cloudflare), dan menyerahkan tugasnya 22 Des 2026.

## Requirement

- Permintaan yang diteruskan Cloudflare Worker tidak dilayani oleh API (`apps/api`) dan Telefun (`apps/telefun`), termasuk upgrade WebSocket Telefun.
- Pengguna biasa, health check Coolify/Caddy (`/api/health`, `/health`), robots.txt, dan panggilan internal API ke Telefun tetap dilayani seperti sebelumnya.
- Jawaban jelas: 403 dengan pesan manusiawi, tanpa header CORS yang mengizinkan origin lain.

## Design

- Cloudflare menambahkan header `CF-Worker: <zona>` ke setiap subrequest yang dibuat Worker, dan Worker tidak bisa menghapusnya. Browser, health check, dan panggilan internal tidak pernah mengirimnya. Jadi header itu dipakai sebagai tanda, bukan daftar IP Cloudflare (yang juga dipakai situs sah dan akan ikut memblokir kalau SuperApp sendiri nanti dipasang di belakang Cloudflare).
- `packages/types/src/cloudflare-worker-guard.ts`: `isCloudflareWorkerRequest(value)` dan isi jawaban 403 (`WORKER_PROXY_BLOCKED`), dipakai kedua layanan.
- API: `cloudflareWorkerGuard` (`apps/api/src/middleware/cloudflareWorkerGuard.ts`) dipasang paling awal di host Hono, sebelum robots.txt, CORS, dan semua route `/api`.
- Telefun: cek di awal handler HTTP `server.ts` dan `verifyClient` di `WebSocketServer`.
- Kalau suatu hari SuperApp sengaja dipasang di belakang Worker milik sendiri, zona Worker itu harus diizinkan dulu di helper ini.

## Tasklist

- [x] RED: `cloudflare-worker-guard-api.spec.ts` (project `cloudflare-worker-guard`, masuk langkah CI API tanpa backend).
- [x] GREEN: helper, middleware API, cek Telefun.
- [x] typecheck dan lint workspace yang berubah; build dan sisa CI di PR.
- [ ] Merge oleh Fajar.
