# Deployment Guide

> **Telefun provider status:** GPT/OpenAI Realtime Telefun work is concluded and permanently disabled for all users. Deployments must not enable a new WebSocket, WebRTC, sideband, or OpenAI scoring path. Historical rows and owner-bound DELETE cleanup remain available. The optional Telefun cleanup reference key is not a feature flag. `OPENAI_API_KEY` remains required for direct OpenAI text operations in the API, outside Telefun. Do not use paid/provider smoke calls as evidence for this change.

## Architecture Overview

```
                    ┌──────────────────┐
                    │   Supabase        │
                    │  (DB + Auth)      │
                    └────────┬─────────┘
                             │
           ┌──────────────────┼──────────────────┐
           │                  │                  │
    ┌──────▼──────┐   ┌──────▼──────┐   ┌──────▼──────┐
    │  apps/web   │   │  apps/api   │   │ apps/telefun │
    │  Vite SPA   │──▶│  Hono HTTP  │   │ WS Server    │
    │  (Vercel)   │   │  (Railway)  │   │ (Railway)    │
    │ canonical   │   │             │   │              │
    └─────────────┘   └─────────────┘   └─────────────┘
```

**Canonical production ownership:** Web (`apps/web`) di Vercel; API dan Telefun di Railway.
Railway Web dapat menjadi target staging normal. Hanya Railway Web PRODUCTION
yang bersifat noncanonical/auxiliary dan bukan authority untuk status production
Web; Vercel adalah Web PRODUCTION kanonik.

## Service Overview

| Service        | Port    | Stack                  | Deploy Target (Primary) | Deploy Target (Alt)                             |
| -------------- | ------- | ---------------------- | ----------------------- | ----------------------------------------------- |
| `apps/web`     | n/a     | Vite static SPA        | **Vercel**              | Railway staging; Railway PRODUCTION (auxiliary) |
| `apps/api`     | `$PORT` | Hono (Node.js HTTP)    | Railway                 | —                                               |
| `apps/telefun` | `$PORT` | WebSocket (persistent) | Railway                 | —                                               |

## Prerequisites

- Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` (patched supported release lines).
  CI uses `.node-version` = `22.23.4`; the Render and GHCR images pin the same Node patch.
  A repository pin does not update an already-running production process: verify
  the deployed runtime separately before claiming the Node security fixes are live.
- pnpm `12.9.1`, matching the root `packageManager` field.
- Supabase project (with all migrations applied)

## Coolify (VPS) via GHCR images

Workflow **Coolify images** builds and pushes two `linux/amd64` images. It runs
automatically after the `CI` workflow succeeds on a push to `main` (trigger
`workflow_run`, image tag = the commit CI passed), and can still be run by hand
from **Actions → Coolify images → Run workflow** (tag = the selected commit):

- `ghcr.io/trainerkontakojk-gif/trainers-backend:<full-git-sha>` and `:latest`
- `ghcr.io/trainerkontakojk-gif/trainers-web:<full-git-sha>` and `:latest`

Sebelum menjalankan workflow, isi kelima **GitHub Actions Variables** berikut
di **Settings → Secrets and variables → Actions → Variables**. Semuanya wajib
karena nilainya ditanam ke bundle browser saat build:

- `VITE_API_URL`
- `VITE_APP_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TELEFUN_WS_URL`

Paket GHCR harus berstatus **Public** agar Coolify dapat menarik image tanpa
kredensial. Jika paket dibuat private, konfigurasi registry di Coolify dengan
`docker login ghcr.io` memakai PAT yang memiliki izin `read:packages`.

Buat resource Coolify bertipe **Docker Image**. Untuk backend, gunakan image
`trainers-backend` dan set environment `SERVICE=api` atau `SERVICE=telefun`
sesuai service yang dibuat. API memakai `PORT` (default `3001`) dan health check
`/api/health`; Telefun memakai `PORT` (default `3002`) dan health check `/health`.
Keduanya menerima override `PORT` dari Coolify. Web memakai image
`trainers-web`, port `3005`, dan health check `/`. Resource Coolify saat ini
memakai `PORT=3000` di ketiga service; samakan "Ports Exposes" dengan nilai
`PORT` itu. Health check Coolify dijalankan di dalam container memakai `curl`,
sehingga kedua image sengaja memasang `curl`.

Coolify 4.7.6 tidak bisa mengubah resource Git (Nixpacks) menjadi Docker Image,
jadi migrasi berarti membuat resource baru, menyalin semua env (termasuk
`GEMINI_PROXY_URL`), lalu memindahkan domain dari resource lama.

Status sejak 2026-11-23: domain produksi dilayani resource `api-image`,
`telefun-image`, dan `web-image` (tag `latest`). Ketiganya memakai port mapping
host `127.0.0.1:3101`/`3102`/`3103` seperti resource lama. Resource Nixpacks lama
(`api`, `telefun`, `web`) dan image-nya sudah dihapus.

Alur deploy otomatis: push ke `main` → CI hijau → workflow **Coolify images**
membangun kedua image → job `deploy` memanggil Deploy webhook Coolify, sehingga
`api-image`, `telefun-image`, dan `web-image` di-redeploy dengan tag `latest`.
Job `deploy` baru jalan setelah job `backend` dan `web` sukses; `concurrency`
`coolify-images` menjaga agar dua run tidak deploy bersamaan (run berikutnya
mengantre, dan GitHub hanya menyimpan satu run yang mengantre). Tombol Redeploy
manual di Coolify tetap bisa dipakai sebagai cadangan.

Job `deploy` memakai dua **repository secret** di **Settings → Secrets and
variables → Actions → Secrets** (tingkat repo, bukan environment):

- `COOLIFY_WEBHOOK`: Deploy webhook URL Coolify,
  `https://coolify.trainerssuperapp.my.id/api/v1/deploy?uuid=<uuid>,<uuid>,<uuid>&force=false`.
  Harus memuat ketiga UUID resource, dipisah koma: `api-image`
  (`jdxvcdu9yucarfwmyii8ajby`), `web-image` (`jwcw8s0ih2urla21ycdn0g05`), dan
  `telefun-image` (`2qjzwzowavdvcmb5so6v8pp6`).
- `COOLIFY_TOKEN`: token API Coolify `github-actions-trainers-superapp`, izin
  deploy saja.

Job `deploy` mengirim **POST** ke URL webhook (Coolify ≥4.7 membalas `GET
/api/v1/deploy` dengan 405), mencetak `resource_uuid` dan `deployment_uuid` per
resource, lalu gagal bila salah satu dari ketiga UUID tidak mendapat
`deployment_uuid` (Coolify melewati UUID yang tidak dikenal tanpa error).
`COOLIFY_TOKEN` adalah API token Coolify satu baris, bukan Private Key SSH.

Bila job `deploy` gagal: 401/403 berarti token salah atau tidak berizin deploy;
404 berarti tidak satu pun UUID di URL dikenal; curl (43) berarti secret berisi
baris baru (mis. Private Key tertempel sebagai token). Perbaiki secret-nya, jangan menjalankan ulang
berkali-kali. VPS tidak bisa diakses SSH dari GitHub (port 22 ditutup), jadi
webhook ini satu-satunya jalur deploy dari Actions.

Gunakan tag full SHA untuk memilih rilis tertentu; `latest` menunjuk build
terakhir yang berhasil dipush.

## Railway Service Settings (per service)

API dan Telefun dideploy sebagai service Railway kanonik. Web staging Railway
adalah target normal; catatan auxiliary di bawah hanya berlaku untuk Railway Web
PRODUCTION. **Jangan gunakan `pnpm start` default root untuk production** — script
root sekarang mengunci ke web saja.

| Setting          | Web                  | API                  | Telefun                  |
| ---------------- | -------------------- | -------------------- | ------------------------ |
| Root Directory   | repo root            | repo root            | repo root                |
| Build Command    | `pnpm run build:web` | `pnpm run build:api` | `pnpm run build:telefun` |
| Start Command    | `pnpm run start:web` | `pnpm run start:api` | `pnpm run start:telefun` |
| Healthcheck Path | `/`                  | `/api/health`        | `/health`                |

## Railway Environment Variables

### Web Service

**Wajib di-set SEBELUM build** karena Vite embed `VITE_*` di compile time (`import.meta.env.VITE_*` diganti string literal).

| Variable                 | Value                                     | Notes                                                       |
| ------------------------ | ----------------------------------------- | ----------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | `https://<project>.supabase.co`           | Supabase project URL                                        |
| `VITE_SUPABASE_ANON_KEY` | `eyJ...`                                  | Supabase anon key                                           |
| `VITE_API_URL`           | `https://<api-url>.up.railway.app/api/v1` | **Harus suffix `/api/v1`** — lihat catatan penting di bawah |
| `VITE_TELEFUN_WS_URL`    | `wss://<telefun-url>.up.railway.app`      | WebSocket secure untuk production                           |

### API Service

| Variable                                      | Value                              | Notes                                                                                                                                                                                                                                                         |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                        | `$PORT`                            | Railway auto-inject                                                                                                                                                                                                                                           |
| `NODE_ENV`                                    | `production`                       | **Wajib** — tanpa ini, CORS fallback ke `localhost:3000` dan `ALLOWED_ORIGINS` diabaikan                                                                                                                                                                      |
| `VITE_SUPABASE_URL`                           | `https://<project>.supabase.co`    | Supabase project URL                                                                                                                                                                                                                                          |
| `SUPABASE_SERVICE_ROLE_KEY`                   | `eyJ...`                           | Service role key                                                                                                                                                                                                                                              |
| `GEMINI_API_KEY`                              | `AI...`                            | Google Gemini API key                                                                                                                                                                                                                                         |
| `GEMINI_PROXY_URL`                            | kosong (opsional)                  | Proxy HTTP(S) via CONNECT, hanya untuk `generativelanguage.googleapis.com`. Isi hanya pada host yang diblokir lokasi Google (mis. VPS Coolify); biarkan kosong di Railway/Render/Vercel. OpenAI/Supabase tetap langsung; proxy gagal tidak fallback langsung. |
| `OPENAI_API_KEY`                              | `sk-...`                           | OpenAI API key untuk text generation direct via Responses API                                                                                                                                                                                                 |
| `TELEFUN_INTERNAL_URL`                        | retired compatibility value        | Tidak memulai assessment OpenAI Telefun; API scoring tidak memanggil endpoint internal ini                                                                                                                                                                    |
| `TELEFUN_INTERNAL_TOKEN`                      | `<random>`                         | Shared server-only secret; nilai sama dengan Telefun                                                                                                                                                                                                          |
| `ALLOWED_ORIGINS`                             | `https://<web-url>.up.railway.app` | Wajib — tanpa ini, CORS origin array kosong → semua request diblokir                                                                                                                                                                                          |
| `TELEFUN_OPENAI_WEBRTC_POC_ENABLED`           | retired/no-op                      | Permanently disabled; POST/start and capability unavailable                                                                                                                                                                                                   |
| `TELEFUN_OPENAI_WEBRTC_ALLOWED_USER_IDS`      | retired/no-op                      | Cohort retired; ignored                                                                                                                                                                                                                                       |
| `TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS`     | retired/no-op                      | Model allowlist retired; ignored                                                                                                                                                                                                                              |
| `TELEFUN_OPENAI_WEBRTC_RATE_LIMIT_PER_MINUTE` | retired/no-op                      | No new WebRTC session/write path                                                                                                                                                                                                                              |

#### SIDAK — Jadwal Shifting (WFM Dash Pro)

| Variable                            | Value                                      | Notes                                                                                      |
| ----------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `WFM_SCHEDULE_SUPABASE_URL`         | `https://dgcsjgskxrjvomruodyb.supabase.co` | URL proyek Supabase WFM; HTTPS wajib di production                                         |
| `WFM_SCHEDULE_SUPABASE_KEY`         | secret runtime                             | Server API only; never `VITE_`, URL/query, logs, repo, or browser bundle                   |
| `WFM_SCHEDULE_API_ALLOWED_ORIGINS`  | `https://dgcsjgskxrjvomruodyb.supabase.co` | Exact origin allowlist; must match URL origin; no wildcard/path/query; redirects rejected  |
| `WFM_SCHEDULE_TIMEOUT_MS`           | `10000`                                    | Optional; bounds upstream request including response body                                  |
| `WFM_SCHEDULE_MAX_ROWS`             | `500`                                      | Optional; response reports `truncated: true` when exceeded                                 |
| `WFM_SCHEDULE_MAX_MONTH_ROWS`       | `3000`                                     | Optional; same `truncated` contract for `GET .../jadwal-shifting/month` (max 31-day range) |
| `WFM_SCHEDULE_MAX_DATE_OFFSET_DAYS` | `31`                                       | Optional; allowed date range                                                               |
| `WFM_SCHEDULE_TIMEZONE`             | `Asia/Jakarta`                             | Only selects default date when `date` is omitted; optional for explicit dates              |

Aturan penempatan:

- **Tiga env wajib** (`WFM_SCHEDULE_SUPABASE_URL`, `WFM_SCHEDULE_SUPABASE_KEY`, dan `WFM_SCHEDULE_API_ALLOWED_ORIGINS`) harus tersedia pada service API. Tanpa salah satu, endpoint menjawab `503 WFM_NOT_CONFIGURED` dan UI menampilkan state gagal—bukan jadwal kosong.
- **Backend only.** Jangan memakai prefix `VITE_`; key tidak boleh masuk browser, URL/query, log, repo, atau artefak test. E2E hanya menggunakan key palsu dan upstream loopback.
- Gunakan key yang disetujui pemilik dengan hak baca minimum dan kebijakan RLS yang sesuai. **Jangan pasang service-role key sebelum pemilik menyetujui dan akses tabel/RLS ditinjau.** Key yang tersimpan saat ini belum terverifikasi tipenya/izinnya untuk runtime permanen.
- `WFM_SCHEDULE_TIMEZONE` hanya diperlukan jika parameter `date` (jalur harian) atau `month` (jalur kalender) tidak dikirim. Zona waktu terkonfirmasi `Asia/Jakarta`.
- Endpoint kalender `GET .../jadwal-shifting/month` membaca paling banyak satu bulan (≤31 hari) per permintaan dan memakai batas `WFM_SCHEDULE_MAX_MONTH_ROWS` (default 3000). Bulan yang sama sekali di luar jendela `WFM_SCHEDULE_MAX_DATE_OFFSET_DAYS` ditolak `400` sebelum query.
- Web service tidak memerlukan env WFM apa pun.

Status 10 Oktober 2026: gate 2 terpenuhi dan gate 3 terpenuhi untuk `admin` dan `trainer` (data tampil, log `200`); penolakan `leader`/`agent` dibuktikan oleh E2E lokal. Sisa: tinjauan RLS oleh pemilik WFM (key publishable saat ini dapat membaca `wfm_schedules`). Rincian di [`docs/architecture.md`](architecture.md#sidak--jadwal-shifting-wfm-dash-pro-read-only).

Gate sebelum rilis, berurutan:

1. Pemilik WFM mengonfirmasi key yang disetujui untuk backend, jenis/izin key, akses baca ke `wfm_schedules`, serta RLS atau pembatasan setara. Jangan meminta key dikirim lewat chat.
2. Pasang tiga env wajib hanya pada service API, pastikan origin allowlist sama persis dengan URL, dan lakukan smoke test read-only satu tanggal melalui service yang akan dipakai. Jangan menjalankan fungsi Apps Script yang membuat/menghapus jadwal.
3. Verifikasi role `admin` dan `trainer` berhasil; pastikan `leader`/`agent` ditolak sebelum adapter dipanggil. E2E lokal terhadap stub bukan bukti runtime/izin produksi.

Detail batas integrasi ada di [`docs/architecture.md`](architecture.md#sidak--jadwal-shifting-wfm-dash-pro-read-only).

### Telefun Service

`OPENAI_API_KEY` di API tetap dipakai untuk direct OpenAI text generation. Telefun aktif hanya Gemini Live; GPT/OpenAI Realtime Telefun sudah permanen dinonaktifkan untuk semua user. Telefun tidak memerlukan key provider untuk start baru. Optional cleanup reference key hanya untuk authenticated owner-bound DELETE historical call.

| Variable                                      | Value                           | Notes                                                                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PORT`                                        | `$PORT`                         | Railway auto-inject                                                                                                                                                                                                                  |
| `NODE_ENV`                                    | `production`                    |                                                                                                                                                                                                                                      |
| `SUPABASE_URL`                                | `https://<project>.supabase.co` | Supabase project URL                                                                                                                                                                                                                 |
| `SUPABASE_ANON_KEY`                           | `eyJ...`                        | Supabase anon key                                                                                                                                                                                                                    |
| `SUPABASE_SERVICE_ROLE_KEY`                   | `eyJ...`                        | Service role key                                                                                                                                                                                                                     |
| `GEMINI_API_KEY`                              | `AI...`                         | Google Gemini API key                                                                                                                                                                                                                |
| `GEMINI_PROXY_URL`                            | kosong (opsional)               | Proxy HTTP(S) via CONNECT khusus Gemini Live. Isi hanya pada host yang diblokir lokasi Google (mis. VPS Coolify); biarkan kosong di Railway/Render/Vercel. Supabase/OpenAI tetap langsung; semua reconnect Gemini tetap lewat proxy. |
| `OPENAI_API_KEY`                              | kosong/opsional                 | Tidak digunakan untuk Telefun start; API tetap memerlukan key ini untuk direct OpenAI text                                                                                                                                           |
| `TELEFUN_OPENAI_ENABLED`                      | retired/no-op                   | Retired permanently; ignored and cannot enable Telefun OpenAI Realtime                                                                                                                                                               |
| `TELEFUN_OPENAI_WEBRTC_POC_ENABLED`           | retired/no-op                   | Retired permanently; POST/start and capability remain unavailable                                                                                                                                                                    |
| `TELEFUN_OPENAI_WEBRTC_PROVIDER_TIMEOUT_MS`   | retired/no-op                   | No upstream provider POST; retained only as deployment compatibility input                                                                                                                                                           |
| `TELEFUN_OPENAI_WEBRTC_SIDEBAND_TIMEOUT_MS`   | retired/no-op                   | No sideband start path                                                                                                                                                                                                               |
| `TELEFUN_OPENAI_WEBRTC_ALLOWED_USER_IDS`      | retired/no-op                   | Former cohort input; ignored and never read for admission                                                                                                                                                                            |
| `TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS`     | retired/no-op                   | Former model allowlist; ignored and never read for admission                                                                                                                                                                         |
| `TELEFUN_INTERNAL_TOKEN`                      | `<random>`                      | Shared server-only secret (API + Telefun); bukan `VITE_`, bukan di Vercel/Web                                                                                                                                                        |
| `TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY`            | optional                        | Server-only historical cleanup reference key; never an enablement flag                                                                                                                                                               |
| `TELEFUN_OPENAI_WEBRTC_LEASE_TTL_MS`          | historical compatibility        | Never admits a session; retained only for durable cleanup data compatibility                                                                                                                                                         |
| `TELEFUN_OPENAI_WEBRTC_LEASE_HEARTBEAT_MS`    | historical compatibility        | Never admits a session; retained only for durable cleanup data compatibility                                                                                                                                                         |
| `TELEFUN_OPENAI_WEBRTC_MAX_USER_SESSIONS`     | retired/no-op                   | No active OpenAI WebRTC sessions exist                                                                                                                                                                                               |
| `TELEFUN_OPENAI_WEBRTC_MAX_PROVIDER_SESSIONS` | retired/no-op                   | No active OpenAI WebRTC sessions exist                                                                                                                                                                                               |
| `TELEFUN_OPENAI_WEBRTC_RATE_LIMIT_PER_MINUTE` | retired/no-op                   | No active OpenAI WebRTC start/write path                                                                                                                                                                                             |
| `ALLOWED_ORIGINS`                             | exact HTTPS allowlist           | Exact origin list for production and historical cleanup DELETE; wildcard/HTTP are rejected                                                                                                                                           |

`TELEFUN_OPENAI_WEBRTC_ORPHAN_CLEANUP_INTERVAL_MS` is obsolete since 2026-11-10 and can be deleted from Railway/Coolify.

Aturan secret/config:

- `GEMINI_PROXY_URL` bersifat server-only untuk API dan Telefun, tanpa prefix `VITE_`. Contoh untuk host yang diblokir Google: `http://10.0.1.1:40000` (atau URL proxy `https://`). Nilai kosong/tidak diset mempertahankan koneksi langsung. URL tidak valid atau protokol selain HTTP(S) menolak startup dengan pesan `GEMINI_PROXY_URL`; jangan mencatat URL berkredensial ke log. Proxy harus dapat dijangkau dari container; pengaturan bridge/forwarder VPS merupakan langkah terpisah, bukan bagian dari perubahan kode ini.

- `OPENAI_API_KEY` wajib ada di API service untuk direct text generation. Telefun tidak mengaktifkan OpenAI Realtime; optional historical cleanup credentials tetap server-only dan tidak pernah dibundle ke Web/Vercel.
- `TELEFUN_INTERNAL_URL`/`TELEFUN_INTERNAL_TOKEN` remain server-only compatibility/health values. They do not authorize OpenAI scoring, sideband, or a provider start, and must never be exposed as `VITE_*` values.
- Semua `TELEFUN_OPENAI*` rollout/cohort/model flags adalah retired/no-op. Tidak ada sesi OpenAI Realtime baru; history dan pricing snapshot tidak dihapus atau ditulis ulang.
- POST WebRTC dan preflight POST selalu 404 tanpa auth/provider work. Exact-origin authenticated owner-bound DELETE tetap dipertahankan hanya untuk cleanup historical `openai-webrtc`; DELETE bukan jalur start.
- Retired cohort/model inputs tidak lagi diparse atau dipakai untuk admission. Semua user memakai Gemini; automated checks tidak melakukan paid/provider smoke.
- Historical GPT model IDs remain data-only metadata. They are rejected for new sessions and never reach a provider call; owner-bound DELETE remains the only WebRTC compatibility operation.
- Historical OpenAI voice metadata is read-only evidence. It is never selected by the browser or sent to a provider.
- Retired flags are ignored whether absent, malformed, false, or true. Telefun readiness and session acceptance derive from Gemini only.
- Mengubah Railway env memerlukan redeploy/restart service Telefun; jangan menganggap flag berubah in-process sebelum runtime mendukung reload.

### Deprecated standalone scoring-worker service (rollout fallback)

Service Railway `@trainers/scoring-worker` hanya dipertahankan sementara sebagai
fallback saat embedded worker API di-rollout. Jangan jalankan dua worker aktif
terhadap production queue tanpa migration fencing dan bukti ownership; setelah
queue drain/retry API terverifikasi, scale-to-zero service ini. Bukan cron: loop
internal menangani polling/claim/retry.

Start command:

```bash
pnpm start:telefun-scoring-worker   # root = pnpm --filter @trainers/api start:telefun-scoring-worker
```

Env vars (nama exact; invalid/disabled config → proses **exit non-zero** dengan log JSON terstruktur, fail-fast):

| Variable                                       | Wajib             | Value / bound     | Notes                                                                                                                            |
| ---------------------------------------------- | ----------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `TELEFUN_SCORING_WORKER_ENABLED`               | ya                | `true`            | Harus persis `"true"`; selain itu = kill switch, worker exit non-zero tanpa memproses job                                        |
| `TELEFUN_SCORING_WORKER_INTERVAL_MS`           | ya                | `30000`           | Integer positif `1000..600000`                                                                                                   |
| `TELEFUN_SCORING_WORKER_BATCH_SIZE`            | ya                | `5`               | Integer positif `1..50`                                                                                                          |
| `TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS` | opsional          | `600`             | Integer `>=600`; mencakup transkripsi + assessment dan deadline shutdown in-flight                                               |
| `TELEFUN_SCORING_WORKER_HEALTH_PORT`           | opsional          | `9100`            | Integer `1024..65535`; mengaktifkan health internal. Jangan pakai `PORT` publik                                                  |
| `TELEFUN_INTERNAL_TOKEN`                       | bila health aktif | `<random>`        | Shared server-only secret, nilai sama dengan API/Telefun; wajib saat health port diset                                           |
| `SUPABASE_SERVICE_ROLE_KEY`                    | ya                | `eyJ...`          | Queue fetch/claim/release worker (service-role, backend-only)                                                                    |
| `GEMINI_API_KEY`                               | ya                | Gemini credential | Untuk active Gemini voice scoring; usage dicatat via `logAiUsage()`. API `OPENAI_API_KEY` remains separate for direct text only. |

Health endpoint (`GET /health`, bind default `127.0.0.1:<port>`; deployment mem-bind alamat private network Railway):

- Auth `Authorization: Bearer <TELEFUN_INTERNAL_TOKEN>` (constant-time); tanpa token → `401`.
- Non-billable; tidak membuka koneksi provider; tidak memproses job.
- Payload bounded: `enabled`, `loopAlive`, `lastSuccessfulPollAt`, `lastErrorClass`, `queue {pending,processing,failed}`, `oldestEligiblePendingAgeMs` — tanpa UUID/session/user ID/recording path/prompt/raw error.
- DB error pada queue fetch **tidak pernah** tampil sebagai empty/healthy: `lastErrorClass` terisi (mis. `DatabaseError`) dan `lastSuccessfulPollAt` stale.

Graceful shutdown (SIGTERM/SIGINT): stop admission → abort analysis (`AbortSignal`, deadline = claim timeout) → bounded wait → bila deadline habis, coba _release_ claim aktif ke retryable (`reschedule_telefun_scoring`) dengan batas kedua sebesar lease. Jika RPC release juga tidak settle, runtime mencatat `claim_release_deferred` dan lease database menjadi recovery backstop; shutdown tetap selesai tanpa retry release kedua. Late result tidak persist (guard `complete_telefun_scoring`) dan tidak ada AI call kedua (`checkCachedAssessment`). Pastikan grace period orchestrator ≥ `2 × TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS` agar kedua batas lokal dapat berjalan.

Alert thresholds:

- **No-poll:** `lastSuccessfulPollAt` > `2× interval` (minimal 2 menit) atau `lastErrorClass` menetap.
- **Oldest eligible pending:** `oldestEligiblePendingAgeMs` > 30 menit.
- **Failed-reschedule spike:** `failed+rescheduled` > 50% batch selama 3 poll berturut-turut.

Kill switch: set `TELEFUN_SCORING_WORKER_ENABLED=false` + redeploy/restart service (exit non-zero, pending jobs/history tidak diubah), atau stop/scale-to-zero service / kirim SIGTERM untuk shutdown graceful.

### Telefun Scoring Worker Runtime

Scoring Telefun sekarang berjalan sebagai **embedded worker di proses `apps/api`**.
API menjadi satu-satunya process owner untuk HTTP dan polling queue; queue table,
RPC, retry/backoff, dan status UI tetap dipertahankan. Service Railway
`@trainers/scoring-worker` adalah **deprecated/rollout fallback**: jangan dihapus
sebelum API embedded worker terbukti drain queue dan retry di production.

API env (nama exact):

| Variable                                       | Wajib                 | Value / bound     | Notes                                                                         |
| ---------------------------------------------- | --------------------- | ----------------- | ----------------------------------------------------------------------------- |
| `TELEFUN_SCORING_WORKER_ENABLED`               | ya untuk mengaktifkan | `true`            | Harus persis `"true"`; unset/selain itu membuat API tetap hidup tanpa worker  |
| `TELEFUN_SCORING_WORKER_INTERVAL_MS`           | saat aktif            | `30000`           | Integer `1000..600000`; polling tidak overlap                                 |
| `TELEFUN_SCORING_WORKER_BATCH_SIZE`            | saat aktif            | `5`               | Integer `1..50`                                                               |
| `TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS` | opsional              | `600`             | Lease claim dan bounded shutdown deadline; integer `>=600`, default 600 detik |
| `SUPABASE_SERVICE_ROLE_KEY`                    | ya                    | `eyJ...`          | Queue fetch/claim/persist backend-only                                        |
| `GEMINI_API_KEY`                               | ya                    | Gemini credential | Voice scoring Gemini; usage dicatat via `logAiUsage()`                        |

Claim menggunakan token hash + owner. Completion, failure, dan reschedule hanya
boleh menulis bila token claim masih cocok, sehingga worker lama yang stale
tidak dapat menimpa hasil claim baru. Lease minimum 600 detik mencakup transkripsi
agen dan assessment berurutan (masing-masing timeout Gemini 180 detik) beserta
margin persiapan/logging. Sebelum rollout alur dua langkah, naikkan override
worker lama ke >=600 dan hentikan semua caller versi lama sebelum mengaktifkan
versi baru, agar lease 300 detik dari versi lama tidak merebut job aktif.
Tidak ada migration baru untuk alur ini; migration fencing yang sudah ada tetap
berlaku tanpa menghapus queue, assessment, usage log, atau recording.

Startup/shutdown:

- API memvalidasi env worker sebelum menerima traffic, lalu memulai embedded loop
  setelah HTTP listener dibuat. Startup mencatat event bounded berisi enabled,
  interval, batch, dan lease; error/recovery polling hanya mencatat kelas error.
- `SIGTERM`/`SIGINT` menghentikan admission, membatalkan in-flight analysis,
  menunggu claim yang sedang berjalan, dan melepaskan claim secara token-fenced
  baik saat analysis settle setelah abort maupun saat deadline tercapai, lalu
  menutup HTTP. Penantian claim dan RPC release masing-masing dibatasi satu
  lease; jika claim tidak settle, catat `shutdown_recovery_deferred`, dan jika
  release tidak settle, catat `claim_release_deferred`. Pada kedua kasus,
  lease database tetap menjadi recovery backstop dan tidak ada retry release
  kedua.
- Embedded mode tidak membuka health server kedua. Gunakan `GET /api/health` untuk
  liveness API; endpoint itu bukan bukti polling worker sehat. Worker queue
  failures/recovery dibuktikan melalui bounded runtime log dan queue evidence.

Untuk rollout: deploy migration + API embedded worker, verifikasi queue drain,
retry, dan tidak ada duplicate claim/completion; setelah itu baru set worker
Railway lama ke scale-to-zero/disabled. Start command standalone tetap disimpan
sementara untuk rollback terkontrol:

```bash
pnpm --filter @trainers/api start:telefun-scoring-worker
```

### Telefun Scoring Worker Production Proof Checklist

Jalankan berurutan; jangan lanjut ke langkah berikutnya bila langkah sebelumnya
gagal. Checklist ini adalah bukti wajib sebelum worker Railway lama dinonaktifkan
(lihat juga `docs/rebuild-logs/phase-215-telefun-inprocess-scoring-worker.md`).

- [ ] Catat API deploy SHA Railway yang menjalankan embedded worker.
- [ ] Apply migration `20260904150000_telefun_scoring_claim_fencing.sql` ke
      Supabase produksi, lalu verifikasi kolom `scoring_claim_token_hash`,
      `scoring_claim_owner`, dan signature RPC tokenized via hosted readback.
- [ ] Set API env: `TELEFUN_SCORING_WORKER_ENABLED=true`,
      `TELEFUN_SCORING_WORKER_INTERVAL_MS=30000`, `TELEFUN_SCORING_WORKER_BATCH_SIZE=5`,
      `TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS=600`, lalu redeploy/restart.
- [ ] Verifikasi `GET /api/health` sehat sebagai API liveness, lalu buktikan
      poll loop embedded melalui event startup, log poll/recovery bounded, dan
      queue readback; HTTP health API saja bukan bukti worker sehat.
- [ ] Bukti queue drain: pending scoring jobs berkurang hingga 0 dan status
      menjadi `completed` dengan `scoring_claim_token_hash`/`scoring_claim_owner`
      dibersihkan ke `NULL` (completion token-fenced selalu menghapus token).
- [ ] Bukti retry: jobs yang gagal sementara naik `scoring_attempt_count` dan berhasil
      diproses ulang tanpa duplicate completion.
- [ ] Bukti no-duplicate: tidak ada `scoring_status` yang berpindah dari
      `completed` kembali ke `processing`, dan tidak ada dua `scoring_claim_owner`
      aktif untuk session yang sama.
- [ ] Setelah semua bukti di atas tercatat: scale-to-zero/disable service
      `@trainers/scoring-worker` di Railway. Cleanup compatibility wrapper RPC
      hanya pada migration terpisah setelah service dihapus.

### Historical WebRTC cleanup operations

- `TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY`, optional Telefun `OPENAI_API_KEY`,
  `TELEFUN_INTERNAL_TOKEN`, and the Supabase service-role key are server-only.
  Do not expose them as `VITE_*` values.
- Exact HTTPS `ALLOWED_ORIGINS` protect the retained cleanup `DELETE`; POST and
  POST preflight are permanently `404`.
- Historical cleanup can issue only a server-side hangup for an already-bound
  encrypted reference. There is no broker POST/SDP/session start, sideband,
  browser media, provider scoring, or new usage operation.
- The orphan worker may retry encrypted-reference hangup after restart.
  Missing/invalid key or reference stays retryable; a bound provider is never
  marked closed without a successful hangup. A no-provider terminal result
  requires server-side proof that no call was bound.
- Existing metric/usage/recording rows are historical evidence; they are not a
  reason to create a new Telefun OpenAI lifecycle or cost row.

This repository's fake/unit/static verification is not evidence of remote
cleanup, deployment, a migration, or a paid-provider smoke test.

### Catatan FFmpeg (Telefun Recording Remux)

**FFmpeg wajib tersedia di container deployment Railway** untuk meremux recording audio Telefun agar seekable (play/pause/seek). Set env var berikut di **Telefun service** Railway:

| Variable                       | Value    | Notes                                                          |
| ------------------------------ | -------- | -------------------------------------------------------------- |
| `RAILPACK_DEPLOY_APT_PACKAGES` | `ffmpeg` | Menginstal FFmpeg di container build-time via Nixpacks apt-get |

Setelah remux berhasil, player menggunakan signed URL persisten; jika gagal, blob URL asli digunakan sebagai fallback. Lihat `docs/telefun.md` untuk detail implementasi remux.

### Catatan Penting: VITE_API_URL

**VITE_API_URL harus suffix `/api/v1`**, bukan hanya domain API. Alasan:

- API routes di-prefix `basePath("/api")` + route `/v1/sidak/...`
- Frontend menggunakan pattern: `fetch(ApiBase + "/sidak/dashboard/...")` = `VITE_API_URL + "/sidak/dashboard/..."`
- Jika `VITE_API_URL = https://api.up.railway.app` saja → request ke `https://api.up.railway.app/sidak/...` → **404** (tanpa prefix `/api/v1`)
- Jika `VITE_API_URL = https://api.up.railway.app/api/v1` → request ke `https://api.up.railway.app/api/v1/sidak/...` → **OK**

## Root Package Scripts

| Script                         | Command                                                    | Purpose                                                 |
| ------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------- |
| `start`                        | `pnpm run start:web`                                       | Default Railway start (web only)                        |
| `start:web`                    | `pnpm --filter @trainers/web start`                        | Web production via `serve`                              |
| `build:web`                    | `pnpm turbo run build --filter @trainers/web`              | Build web (TSC + Vite)                                  |
| `start:api`                    | `pnpm --filter @trainers/api start`                        | API production via `tsx`                                |
| `start:telefun-scoring-worker` | `pnpm --filter @trainers/api start:telefun-scoring-worker` | Deprecated standalone scoring worker (rollout fallback) |
| `build:api`                    | `pnpm turbo run build --filter @trainers/api`              | Build API (TSC)                                         |
| `start:telefun`                | `pnpm --filter @trainers/telefun start`                    | Telefun production via `node`                           |
| `build:telefun`                | `pnpm turbo run build --filter @trainers/telefun`          | Build Telefun (TSC)                                     |
| `start:all`                    | `turbo run start`                                          | Local multi-service (not deploy)                        |

## Healthcheck Smoke Test

```bash
node scripts/deployment/railway-web-healthcheck-smoke.mjs
```

Ekspektasi: `PASS: / returned HTTP 200 on PORT=9876`. Smoke ini juga memvalidasi security headers dasar dari static web server.

### Telefun liveness dan provider readiness

`GET /health` memisahkan:

- **Liveness:** proses/event loop HTTP hidup. Tidak membuka koneksi provider.
- **Readiness:** hanya berasal dari konfigurasi Gemini. Kompatibilitas OpenAI
  selalu dilaporkan disabled/unavailable and never affects accepting sessions.

Endpoint ini tidak membuka upstream dan tidak membuktikan quota/model access
vendor. `GET` dan preflight `OPTIONS` mengikuti `ALLOWED_ORIGINS`: wildcard
mengembalikan `Access-Control-Allow-Origin: *`, sedangkan allowlist hanya
merefleksikan origin ter-normalisasi yang diizinkan serta `Vary: Origin`.
Credentials tidak diaktifkan. Web menurunkan URL health dari origin
`VITE_TELEFUN_WS_URL`, menghapus path/query/hash/credential, dan menganggap
timeout, network error, non-2xx, atau payload malformed sebagai Gemini
unavailable.

Routine healthcheck, CI, dan smoke evidence **tidak boleh membuka sesi provider
berbayar**. Do not run a Telefun OpenAI provider smoke test; Gemini-only unit,
health, and contract verification are the applicable evidence.

## Web Security Headers

- Railway Web (staging atau auxiliary PRODUCTION) memakai `apps/web/public/serve.json`, disalin Vite ke `apps/web/dist/serve.json`. `pnpm run start:web` menjalankan `apps/web/scripts/serve-static.mjs`, yang mempertahankan header `serve.json` dan SPA fallback, menolak dotfiles/scanner dengan `404`, menolak path encoding ambigu dengan `400`, serta mengembalikan `404` untuk aset statis yang hilang (termasuk `/assets/*`) sebelum fallback. Error responses tetap membawa security headers dan `Cache-Control: no-store`.
- Vercel Web memakai `routes` di root `vercel.json`; karena key `routes` dapat meniadakan top-level `headers`, CSP/cache/security headers dibawa pada rule route yang relevan. Urutan hasil build: 404 dotfiles dan dotfiles ber-encoding, 400 untuk separator/backslash ber-encoding ambigu, 404 scanner, `X-Robots-Tag` untuk prefix route aplikasi, filesystem, 404 aset `/assets/*` dan path file-like yang hilang, lalu SPA fallback untuk app/deep links. Vercel dapat menolak `%00` di edge sebelum route headers berjalan; Preview smoke memang memberi 400 tanpa project CSP/no-store untuk path itu. Prefix regex secara eksplisit mencakup nested routes.
- `apps/web/public/robots.txt` membolehkan homepage publik dan meminta crawler patuh untuk tidak mengindeks route aplikasi; `sitemap.xml` hanya memuat homepage. Robots policy hanya berlaku pada host Web dan **bukan kontrol akses**. Crawler yang mematuhi `Disallow` tidak akan mengambil halaman itu untuk membaca `X-Robots-Tag`; URL masih mungkin muncul sebagai URL-only bila ditautkan dari luar. API tetap wajib memakai autentikasi. Host API dan Telefun masing-masing melayani `/robots.txt` sendiri di akar host (`User-agent: *` / `Disallow: /`) karena tidak punya konten untuk diindeks; di API route ini berada di luar base path `/api`.
- Header yang dijaga: `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Permissions-Policy`. HSTS Vercel dibiarkan platform-managed agar nilai bawaan yang lebih kuat tidak tertimpa. `vercel.json` dan `apps/web/public/serve.json` sama-sama mengizinkan `blob:` di `connect-src` untuk pembacaan rekaman lokal oleh waveform dan tombol unduh Telefun; `media-src blob:` saja hanya mencakup pemutaran audio. Izin ini tidak menambah origin jaringan atau unduhan dari Supabase.

### Telefun Production Smoke Test

```bash
WEB_URL=https://<canonical-vercel-domain> API_URL=https://<api-domain>.up.railway.app/api/v1 TELEFUN_WS_URL=wss://<telefun-domain>.up.railway.app node scripts/deployment/telefun-railway-smoke.mjs
```

Ekspektasi: `web, api, and telefun health return HTTP 200` and `All health checks passed!`.

### Telefun Production WebSocket Manual Smoke (Gemini baseline only)

1. Vercel Web production env before build:
   - `VITE_TELEFUN_WS_URL=wss://<telefun-service>.up.railway.app`
   - `VITE_API_URL=https://<api-service>.up.railway.app/api/v1`
2. Telefun service env:
   - `ALLOWED_ORIGINS=https://<canonical-vercel-domain>`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`
   - Keep all retired `TELEFUN_OPENAI*` inputs as no-op compatibility values; do not run OpenAI Realtime smoke. Gemini-only verification is sufficient.
3. Redeploy Vercel Web after changing any `VITE_*` value.
4. Login, open `/telefun`, start call, allow mic, speak one sentence, wait for AI response, end call.
5. Verify no close code `4001` (Unauthorized/Token invalid), `4003` (Forbidden Origin), `1006` (Connection drop), or `1011` (Gemini API error) in browser UI.
6. Verify session appears in history and review opens.

Baseline manual smoke above is Gemini-only. This change does not use paid/provider smoke as evidence.

## Development (Local)

### Env Bootstrap (API)

API (`apps/api`) me-load `.env.local` dari **repo root** menggunakan path absolut yang diresolve dari lokasi modul (`import.meta.url`), bukan dari `process.cwd()`. Ini mencegah load dari lokasi yang salah (sebelumnya: `../../.env.local` yang dari cwd resolve ke `/Users/<user>/.env.local`).

```ts
// apps/api/src/lib/env.ts
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
const envFile = path.join(repoRoot, ".env.local");
process.loadEnvFile(envFile);
```

Import order di `apps/api/src/index.ts`: `env` di-import SEBELUM `app`, sehingga Supabase client (`supabase.ts`) yang dibuat di top-level sudah dapat env yang sudah tervalidasi.

Supabase client (`apps/api/src/lib/supabase.ts`) menggunakan nilai dari modul `env`, **bukan** langsung dari `process.env` dengan fallback string kosong. Jika env hilang, API akan exit dengan kode 1 dan pesan error yang jelas.

### Pengaman database produksi (API dan Telefun)

API dan Telefun menolak menyala (exit 1) bila Supabase-nya proyek produksi `ruosnjmtywcrghjgqugz` dan proses tidak berjalan di Railway atau Vercel (dikenali dari `RAILWAY_ENVIRONMENT`, `RAILWAY_PROJECT_ID`, `RAILWAY_SERVICE_ID`, `RAILWAY_DEPLOYMENT_ID`, atau `VERCEL`). Alasannya: proses lokal menjalankan pekerjaan latar belakang yang menulis ke produksi, dan pembacaannya menghabiskan kuota egress Free (13–16 Okt 2026 hampir habis karena ini). Pakai Supabase lokal (`apps/api/.env.integration`). Bila memang sengaja, setel `ALLOW_PROD_DB_IN_DEV=1`; proses menyala dengan peringatan. Aturan ada di `packages/types/src/dev-database-guard.ts`; E2E `apps/web/e2e/dev-database-guard-api.spec.ts`.

Menjalankan semua app ke Supabase lokal tanpa mengubah `.env.local`: `supabase start`, lalu `node scripts/dev-local.mjs` (atau konfigurasi `dev-local` di `.claude/launch.json`). Script mengambil URL dan key dari `supabase status`, menjalankan Turbo dengan `--env-mode=loose` (mode strict membuang override env), dan membiarkan tiap app memakai port bawaannya (web 3005, API 3001, Telefun 3002). Akun seed lokal ada di `supabase/seeds/001_profiles.sql`; Gemini tetap memakai `GEMINI_API_KEY` dari `.env.local`.

### Root `.env.local`

```env
# Supabase
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# AI
GEMINI_API_KEY=your_gemini_key
OPENAI_API_KEY=your_api_openai_key

# Telefun — Gemini Live only; GPT/OpenAI Realtime permanently disabled
VITE_TELEFUN_WS_URL=ws://localhost:3002
# Optional server-only historical cleanup reference; never an enablement flag.
TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY=
TELEFUN_INTERNAL_TOKEN=replace_with_random_internal_token

# API
VITE_API_URL=http://localhost:3001/api/v1
TELEFUN_INTERNAL_URL=http://localhost:3002
PORT=3001

# MCP
CONTEXT7_API_KEY=your_context7_key
```

### Commands

```bash
pnpm install
pnpm dev          # Semua 3 service paralel
pnpm build        # Build semua
pnpm test         # Vitest
```

### Localhost Debug Checklist (KETIK AI Review)

Jika "Mulai Analisis" KETIK gagal di localhost dengan status `failed`:

```bash
# 1. Pastikan API membaca .env.local dari repo root
pnpm --filter @trainers/api dev
# Harus muncul: [API] Supabase client initialized for project <ref>

# 2. Cek health endpoint
curl http://localhost:3001/api/health
# Ekspektasi: {"status":"ok"}

# 3. Cek log API saat review dijalankan
# Ekspektasi log sequence:
# [KETIK Review] session=<id> status=<...> action=<claim|retry|...>
# [KETIK Review] session=<id> action=process result=<completed|failed> [error=...]

# 4. Jika error "AI response JSON tidak valid atau format tidak sesuai."
#  -> Provider mengembalikan format bukan plain JSON
#  -> Parser extractJsonObjectText() di ketik-service.ts handle fenced JSON
#  -> Cek raw aiResponse.text untuk diagnosis lebih lanjut

# 5. Jika error "AI tidak tersedia dari provider manapun."
#  -> Cek kebijakan model aktif ketik_review dan ketik_review_fallback di admin
#  -> Default keduanya Gemini (gemini-3.8-flash / gemini-3.5-flash-lite): cek GEMINI_API_KEY di service API
#  -> OPENAI_API_KEY hanya relevan untuk telaah KETIK bila admin memilih model OpenAI
#  -> Jangan menjalankan smoke/provider berbayar tanpa izin terpisah

# 6. Jika telaah tetap "processing"
#  -> Polling read-only; tidak mengubah status berdasarkan umur antrean atau lease
#  -> Worker mengambil ulang job setelah lease habis (minimum lease 600 detik, dihitung dari timeout model)
#  -> Maksimum 3 attempt; setelah budget habis, worker menandai job failed
#  -> Setelah failed, gunakan "Coba telaah lagi" bila izin akun memungkinkan
```

### Test Commands (KETIK Specific)

### Test Commands (KETIK Specific)

```bash
pnpm --filter @trainers/api test -- ketik                     # Semua KETIK tests (service + route + worker + parser)
pnpm --filter @trainers/api test -- ketik-review-route        # Route E2E (Hono app.request)
pnpm --filter @trainers/api test -- ketik-review-ai-parser    # JSON extraction helper
pnpm --filter @trainers/api test -- api-env-bootstrap         # Env load path + supabase client
pnpm --filter @trainers/web test -- ketik                     # KETIK landing page
```

## Supabase Migrations

```bash
supabase migration up
```

### KETIK chat status transitions — schema-first (`20261116160000`)

`20261116160000_ketik_session_status_transitions.sql` menambah fungsi transisi
status terpusat dan RPC `fail_ketik_session_turn`. API baru memanggil RPC ini
untuk cleanup endpoint `/turns` lama; API lama tetap kompatibel dengan migrasi.

1. Setelah izin eksplisit pemilik target, terapkan **hanya migrasi ini** dan
   verifikasi dua fungsi baru tetap SECURITY INVOKER/service-role-only. Jangan
   menjalankan semua migrasi pending yang tidak terkait atau mengubah remote
   hanya karena verifikasi lokal lulus.
2. Migrasi target harus siap sebelum API baru di-deploy atau commit API di-push
   ke `main`. Jika izin migrasi belum ada, tahan integrasi/push; jangan mengandalkan
   cleanup best-effort sebagai pengganti RPC yang belum tersedia.
3. Baru deploy API setelah schema siap. Verifikasi lokal ada di
   `ketik-session-api-transitions.spec.ts`; ini bukan klaim penerimaan production.

**Status 2026-11-16:** migrasi ini sudah diterapkan ke target
`ruosnjmtywcrghjgqugz` lewat `supabase db query --linked -f` lalu
`supabase migration repair --linked --status applied 20261116160000`; history
Local = Remote. Readback: delapan fungsi SECURITY INVOKER, hanya `service_role`
yang punya EXECUTE, sembilan status UPDATE terpusat di helper, data tidak
berubah. API belum di-push/deploy. Catatan operasional: jangan menjalankan dua
`supabase db query --linked` bersamaan — keduanya bentrok di role login
sementara CLI (`cli_login_postgres`) dan kena circuit breaker pooler.

Rollback: hentikan chat writes, pulihkan versi API sebelumnya, lalu jalankan
`rollback_20261116160000_ketik_session_status_transitions.sql` pada target yang
sama setelah izin eksplisit. Rollback mengembalikan enam RPC lama dan menghapus
kedua fungsi baru, tanpa menghapus sesi/history/ledger. Jangan rollback DB saat
API baru masih melayani traffic. Apply/rollback/reapply pada DB disposable tidak
mencatat history migrasi CLI dan tidak mengizinkan apply remote.

### SIDAK Periode QA — schema-first (`20261203080015`)

1. Setelah izin eksplisit pemilik target, terapkan
   `20261203080015_sidak_period_usage_rpc.sql`. Verifikasi bahwa
   `get_qa_period_usage()` dapat dipanggil via PostgREST dengan `service_role`
   serta ditolak untuk `anon` dan `authenticated`.
2. Push API ke `main` hanya setelah verifikasi RPC target lulus. Push memicu
   auto-deploy API, dan versi baru memerlukan RPC agar `GET /sidak/periods/usage`
   dapat menghitung pemakaian. API lama kompatibel dengan migration ini.
3. Untuk rollback, pulihkan versi API sebelumnya dan pastikan versi itu sudah
   melayani traffic. Setelah mendapat izin, jalankan
   `rollback_20261203080015_sidak_period_usage_rpc.sql`. Rollback menghapus fungsi
   saja dan tidak mengubah data periode, temuan, atau versi aturan.

### KETIK deferred consumer replies — schema-first (`20261118120000`)

**Status 2026-11-18:** diterapkan ke `ruosnjmtywcrghjgqugz` pukul 05:16 UTC
lewat `supabase db query --linked -f` lalu `supabase migration repair --linked
--status applied 20261118120000`; history Local = Remote. Readback: lima fungsi
KETIK SECURITY INVOKER, hanya `service_role` yang punya EXECUTE. Sebelumnya push
`97b24a8b` ke `main` ter-auto-deploy (Railway API dan Vercel web) tanpa migrasi
pukul 05:07–05:08 UTC; API di-rollback ke build `83a380ec` pukul 05:11, lalu
build `97b24a8b` di-deploy ulang setelah migrasi (05:17 UTC, health 200). Tidak
ada sesi KETIK aktif saat pergantian. Pelajaran: Railway API dan Vercel web
(`trainerssuperappvite-api`) sama-sama auto-deploy dari `main`, jadi commit
schema-first tidak boleh di-push sebelum migrasi production diterapkan.

Prosedur: setelah mendapat izin eksplisit, hentikan chat writes KETIK selama
pergantian schema, API, dan web. Terapkan migrasi sebelum deploy API dan web yang
memakai alur `respond` dan `reveal`. Publikasi ditahan sampai pemanggilan
`reveal`, sehingga API dan web perlu dirilis bersama. Untuk rollback, hentikan
chat writes dan pulihkan API serta web versi sebelumnya sebelum menjalankan
`rollback_20261118120000_ketik_deferred_consumer_replies.sql`.

### Telefun Live thinking policy

Apply [the scope migration](../supabase/migrations/20261204000021_add_telefun_live_thinking_scope.sql)
before pushing or deploying the API and Monitoring changes. It expands the
existing policy and audit constraints. New Gemini 4 Live calls read the policy
when connecting. To return calls to fast mode, select **Bawaan Kode** in
Monitoring. The expanded constraints can remain after a code rollback and
retain the audit trail.

### SIDAK business dates — bounded rollout (`20261001120000`)

Perubahan tanggal bisnis SIDAK (heatmap) adalah **schema-first**: migrasi harus
diterapkan ke Supabase target **sebelum** API yang memetakan `tanggal_layanan`/
`tanggal_sampel` di-deploy dan **sebelum** commit fitur di-`push` ke `main`,
karena API lama tidak mengetahui kolom ini dan API baru akan gagal bila kolom
belum ada. Untuk SIDAK ini **hanya** `20261001120000_add_temuan_business_dates.sql`
(`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` + `COMMENT`, idempotent, tanpa
default/backfill/RLS/grant) yang boleh diterapkan.

**Jangan** memakai `supabase db push` (atau `migration up --include-all`) untuk
rilis ini. Preflight rilis 2026-10-02 membuktikan ada **enam** migrasi lokal yang
tertunda di remote (`20260823000000`, `20260903000000`, `20260904150000`,
`20260921143009`, `20260930120000`, `20261001120000`) dan satu versi remote-only
(`20260908093728`) tanpa file lokal, sehingga `db push` berhenti dengan
`Remote migration versions not found in local migrations directory` dan akan
menerapkan migrasi yang tidak terkait bila dipaksa.

Jalur aman (setelah gerbang menyetujui): link hanya ke
`--project-ref ruosnjmtywcrghjgqugz` (ref target terkonfirmasi), terapkan
**satu file** dengan `supabase db query --linked -f supabase/migrations/20261001120000_add_temuan_business_dates.sql`,
lalu catat bookshelf history dengan `supabase migration repair --linked --status applied 20261001120000`.
Tidak ada migrasi lain, DDL/DML remote, atau `db push`.

**Status 2026-10-17:** drift riwayat di atas sudah dirapikan (izin Fajar).
`20260823000000`, `20260903000000`, `20260904150000`, dan `20260921143009`
ditandai `applied` (skema di prod sudah cocok, diverifikasi dengan readback
hanya-baca), dan `20260908093728` ditandai `reverted` (isinya identik dengan
`20260904150000`). `supabase migration list --linked` sekarang menunjukkan
semua baris Local = Remote. Penerapan tetap per file lewat `db query --linked -f`
ditambah `migration repair` sampai diputuskan lain.

**2026-10-17 (izin Fajar):** `20261017150000_ketik_settle_review_drop_legacy_results.sql`
diterapkan ke prod lewat jalur di atas, oleh Fajar dari terminalnya. Readback
sebelum: `settle_ketik_review` masih menulis `results`, `results` tanpa kolom
`session_id`, 0 job `failed`, 35 `completed` (bug belum sempat memicu kegagalan).
Readback sesudah: body tidak lagi menyebut `public.results`; riwayat mencatat
`20261017150000` sebagai `applied`.

1. `000_profiles_core.sql` — profiles table + auto-create trigger
2. `001_sidak_core.sql` — SIDAK tables
3. `002_ketik_pdkt_core.sql` — KETIK/PDKT + AI usage logging + pricing
4. `003_telefun_core.sql` — Telefun history
5. `004_admin_core.sql` — Admin panel tables
6. `20260525000400_telefun_history_add_feedback.sql` — Add feedback column to telefun_history for API patch compatibility

## Troubleshooting

### Web Service OOM / Exit 137

Jika log Railway Web PRODUCTION auxiliary menampilkan `@trainers/web dev`, `> vite`, atau `Exit status 137`, service masih menjalankan start command development (`vite`). Periksa auxiliary service settings (tabel di atas) — override manual Start Command ke `pnpm run start:web`.

Repo memiliki guard (`scripts/deployment/guard-no-railway-dev.mjs`) yang memblokir `pnpm --filter @trainers/web dev` jika env Railway terdeteksi.

### CORS "Missing Allow Origin"

1. **Pastikan `NODE_ENV=production`** di-set di API Railway service. Tanpa ini, CORS cuma allow `localhost:3000`.
2. **Pastikan `ALLOWED_ORIGINS`** di-set di API Railway service (nilai utama: exact canonical Vercel Web URL; tambah auxiliary origin hanya bila dipakai).
3. **Redeploy API** setelah mengubah env vars.

### API Returns 404

Request dari browser menuju domain API tanpa prefix `/api/v1`. Pastikan `VITE_API_URL` pada Vercel Web kanonik (atau Railway Web staging / Railway Web PRODUCTION auxiliary) suffix-nya `/api/v1`. Contoh: `https://api-xxx.up.railway.app/api/v1`.

### Telefun WebSocket Tidak Connect

1. Cek URL WebSocket: `wss://<telefun-url>.up.railway.app` (bukan `ws://`).
2. Cek `ALLOWED_ORIGINS` di Telefun service mencakup Web URL.
3. Cek Telefun service status di Railway dashboard — harus Active.

## Vercel Deployment

Web (`apps/web`) dideploy ke Vercel sebagai static SPA kanonik untuk
PRODUCTION. API dan Telefun tetap service Railway; Vercel tidak menggantikan
kedua backend tersebut. Railway Web staging tetap didukung sebagai target
staging normal; hanya Railway Web PRODUCTION yang noncanonical/auxiliary.

Status sejak 2026-11-23: route pertama `vercel.json` mengalihkan setiap request
ke host `trainers-superapp.vercel.app` dengan `307` ke
`https://trainerssuperapp.my.id/<path>` (web di Coolify). URL preview Vercel
tidak terkena. Hapus route itu bila Vercel kembali menjadi web produksi.

### Deployment Policy

| Environment            | Purpose                | Auth / API / Telefun |
| ---------------------- | ---------------------- | -------------------- |
| Vercel production      | Canonical frontend     | Supported            |
| Railway Web staging    | Normal staging target  | Supported            |
| Railway Web PRODUCTION | Auxiliary/noncanonical | Supported            |
| Vercel preview         | Build + visual preview | **Not guaranteed**   |

Preview deployment hanya untuk visual/build smoke. Auth, API, dan Telefun tidak didukung di preview karena Railway origin check menggunakan exact string matching (tidak support wildcard Vercel preview URL).

### Vercel Configuration

Ringkasan `vercel.json` di root repository:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "pnpm -w run build:web",
  "outputDirectory": "apps/web/dist",
  "installCommand": "CI=true pnpm install",
  "framework": null,
  "headers": [
    {
      "source": "/(.*)",
      "headers": [{ "key": "...", "value": "..." }]
    }
  ],
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

- `framework: null` mencegah Vercel auto-detect framework lain yang bisa override build settings.
- `rewrites` diperlukan untuk SPA client-side routing (TanStack Router). Tanpa ini, refresh di `/sidak/dashboard` akan return 404.
- `headers` menjaga baseline browser hardening untuk Web static assets.

#### Jangan mencampur `routes` dengan `headers`

Blok `headers` hanya benar-benar diterapkan bila `routes` (API gaya lama) tidak
dipakai. Ketika keduanya ada di `vercel.json`, aturan `headers` dikompilasi
**setelah** `{ "handle": "filesystem" }` dan catch-all rewrite, sehingga tidak
pernah tercapai: deployment sukses, tetapi tidak satu pun header terkirim dan
aturan cache aset tidak berlaku.

Gejala di production sebelum perbaikan (harus dicek ulang kalau config diubah):
`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, dan
`Permissions-Policy` absen; aset `/assets/*` menerima
`Cache-Control: public, max-age=0, must-revalidate` (aturan `/`) alih-alih
`immutable`.

Karena itu SPA fallback memakai `rewrites`, bukan `routes`. Urutan kompilasi
yang benar (bisa diverifikasi dengan `vercel build --prod` lalu membaca
`.vercel/output/config.json`): aturan header dulu, lalu `filesystem`, lalu
rewrite catch-all ke `/index.html`.

Header yang berlaku sekarang:

| Header                                                                    | Sumber                              |
| ------------------------------------------------------------------------- | ----------------------------------- |
| `Content-Security-Policy` (lihat bagian berikut)                          | `vercel.json`                       |
| `X-Content-Type-Options: nosniff`                                         | `vercel.json`                       |
| `X-Frame-Options: DENY`                                                   | `vercel.json`                       |
| `Referrer-Policy: strict-origin-when-cross-origin`                        | `vercel.json`                       |
| `Permissions-Policy: camera=(), microphone=(self), geolocation=()`        | `vercel.json`                       |
| `Cache-Control: public, max-age=31536000, immutable` di `/assets/*`       | `vercel.json`                       |
| `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` | default Vercel — **jangan** ditimpa |

HSTS sengaja tidak ditulis di `vercel.json`: nilai apa pun di sana menggantikan
default Vercel, dan nilai yang lebih lemah menurunkan kebijakan production.

#### Font di-host sendiri dan Content-Security-Policy aktif

UI memakai Inter, Outfit, dan JetBrains Mono. Sejak CSP diaktifkan, ketiga
keluarga font itu di-host sendiri, tidak lagi diambil dari Google Fonts:

- `apps/web/public/fonts/{inter,outfit,jetbrains-mono}-latin-var.woff2` —
  variable font subset latin (~118 KB total), salinan berkas yang sebelumnya
  dilayani Google Fonts (Inter v20, Outfit v15, JetBrains Mono v24).
- `apps/web/public/fonts/OFL-*.txt` dan `LICENSES.md` — lisensi SIL OFL 1.1.
  Wajib ikut saat redistribusi, jangan dihapus.
- `apps/web/src/fonts.css` — deklarasi `@font-face` (`font-weight: 300 900`
  untuk Inter/Outfit, `300 700` untuk JetBrains Mono, `font-display: swap`,
  `unicode-range` subset latin sama seperti Google), diimpor dari
  `src/main.tsx` sebelum `index.css`.
- `index.html` dan `src/routes/landing.css` tidak lagi memuat
  `fonts.googleapis.com` / `fonts.gstatic.com`, termasuk `preconnect`-nya.

Karena font sudah dari origin sendiri, CSP tidak perlu melonggarkan
`style-src` maupun `font-src`:

- `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`.
- `connect-src` memuat `https://*.up.railway.app`, `https://*.supabase.co`,
  `wss://*.up.railway.app`, dan `wss://*.vercel.app`; sudah dicocokkan dengan
  origin produksi nyata (API `trainerssuperappapi.up.railway.app`, Supabase
  `ruosnjmtywcrghjgqugz.supabase.co`). **Tambahkan host di sini sebelum memakai
  layanan eksternal baru**, jika tidak CSP akan memblokirnya.
- `media-src` mengizinkan `https://*.supabase.co` supaya rekaman bisa diputar.
- `script-src 'self'` — tidak ada script inline; jangan menambahkan inline
  script tanpa menyesuaikan policy ini.
- `/theme-init.js` (dari `apps/web/public/`) adalah classic script same-origin
  yang wajib ada di `<head>` `index.html`: ia menerapkan tema tersimpan (kelas
  `.dark` dan `<meta name="color-scheme">`) sebelum bundle aplikasi berjalan,
  supaya tidak ada kilatan tema salah. Jangan di-inline (CSP memblokirnya),
  jangan diberi `defer`/`async`/`type="module"`, dan jangan dipindah ke
  `/assets/*`. Namanya tidak ber-hash, jadi header-nya harus revalidate:
  `serve.json` memberi `Cache-Control: public, max-age=0, must-revalidate`, dan
  Vercel tidak memberi aturan cache khusus (default Vercel juga revalidate).
  `apps/web/e2e/static-security.spec.ts` menjaga kedua hal ini.
- Tab yang masih memuat build lama akan meminta chunk `/assets/*` ber-hash yang
  sudah hilang setelah redeploy (404). `apps/web/src/lib/stale-chunk-reload.ts`
  menangkap `vite:preloadError` dan me-reload halaman **sekali per build**
  (URL entry script disimpan di `sessionStorage`); kegagalan kedua pada build
  yang sama dibiarkan tampil sebagai error, tanpa loop.
  `apps/web/e2e/stale-chunk-reload.spec.ts` menjaganya.

Cara memverifikasi CSP setelah mengubah UI:

1. `pnpm --filter @trainers/web build`, lalu sajikan `dist/` sambil menerapkan
   header dari `apps/web/public/serve.json`.
2. Buka dengan browser: konsol tidak melaporkan pelanggaran CSP, tidak ada
   permintaan ke `fonts.googleapis.com`/`fonts.gstatic.com`, dan font termuat
   dari `/fonts/*.woff2`.
3. Setelah deploy, `vercel curl / --deployment <url> -i` untuk memastikan
   header CSP benar-benar terkirim.

Catatan: nama berkas font tidak ber-hash sehingga **tidak** diberi
`Cache-Control: immutable` (aturan itu hanya untuk `/assets/*`). Jika font
diperbarui, naikkan versi pada nama berkasnya lalu sesuaikan `fonts.css`.

### OAuth Callback Route

Aplikasi memiliki route `/auth/callback` yang didaftarkan di TanStack Router untuk menangani redirect Google OAuth. Route ini memproses session, me-resolve profile, dan redirect ke `/dashboard` (active) atau `/waiting-approval` (pending/inactive). File terkait:

- `apps/web/src/routes/auth-callback.tsx` — komponen callback
- `apps/web/src/routes/auth-callback-contract.ts` — pure routing contract + error messages
- `apps/web/src/components/AuthModal.tsx` — redirect Google OAuth ke `/auth/callback`
- `apps/web/src/store/authInit.ts` — `/auth/callback` di daftar public routes (tidak di-redirect saat sign out)
- `apps/web/src/components/Layout.tsx` — `/auth/callback` di-render tanpa sidebar
- `apps/web/src/__tests__/auth-callback-contract.test.ts` — regression tests untuk routing contract

### Vercel Environment Variables

**Hanya `VITE_*` vars yang dibutuhkan.** API-only vars (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, dll) jangan diset di Vercel — cukup di Railway.

#### Production

| Variable                 | Value                                             | Notes                                 |
| ------------------------ | ------------------------------------------------- | ------------------------------------- |
| `VITE_SUPABASE_URL`      | `https://<project>.supabase.co`                   | Sama dengan Railway                   |
| `VITE_SUPABASE_ANON_KEY` | `eyJ...`                                          | Sama dengan Railway                   |
| `VITE_API_URL`           | `https://<railway-api-url>.up.railway.app/api/v1` | **Harus suffix `/api/v1`**            |
| `VITE_TELEFUN_WS_URL`    | `wss://<railway-telefun-url>.up.railway.app`      | WSS, bukan WS                         |
| `VITE_APP_URL`           | `https://<canonical-vercel-domain>`               | Untuk OAuth redirect + reset password |

#### Preview (opsional)

Untuk build-only preview, set public backend variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`, `VITE_TELEFUN_WS_URL`) di Preview scope. `VITE_APP_URL` tetap production URL — OAuth/reset flows tetap kembali ke production. **Jangan claim authenticated preview support.**

### Vercel Build Settings

| Setting           | Value                                              |
| ----------------- | -------------------------------------------------- |
| Framework Preset  | Other (`framework: null` di `vercel.json`)         |
| Root Directory    | `./`                                               |
| Build Command     | `pnpm -w run build:web` (dari `vercel.json`)       |
| Output Directory  | `apps/web/dist` (dari `vercel.json`)               |
| Node.js Version   | **22.x** (set eksplisit — jangan andalkan default) |
| Production Branch | `main`                                             |

### Railway Origin Updates untuk Vercel

Saat Vercel production sudah siap, update Railway origin lists:

#### Railway API

```text
ALLOWED_ORIGINS=https://<railway-web>.up.railway.app,https://<canonical-vercel-domain>
NODE_ENV=production
```

`NODE_ENV=production` wajib — tanpa ini, CORS fallback ke `localhost:3000`.

#### Railway Telefun

```text
ALLOWED_ORIGINS=https://<railway-web>.up.railway.app,https://<canonical-vercel-domain>
```

Jangan gunakan `ALLOWED_ORIGINS=*`. Redeploy kedua service setelah update.

### Supabase Auth URLs untuk Vercel

Tambahkan exact production paths di Supabase Dashboard → Authentication → URL Configuration:

```text
Site URL:
https://<canonical-vercel-domain>

Additional Redirect URLs:
https://<railway-web>.up.railway.app/**  # only if auxiliary Web is retained
https://<canonical-vercel-domain>/
https://<canonical-vercel-domain>/auth/callback
https://<canonical-vercel-domain>/reset-password
```

### CORS Preflight Verification

Sebelum menganggap Vercel production siap, verifikasi CORS preflight dari Vercel domain:

```bash
curl -i -X OPTIONS \
  'https://<railway-api>.up.railway.app/api/v1/me' \
  -H 'Origin: https://<canonical-vercel-domain>' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: authorization,content-type'
```

Expected response headers:

```text
Access-Control-Allow-Origin: https://<canonical-vercel-domain>
Access-Control-Allow-Credentials: true
```

### turbo.json Env Passthrough

Untuk memastikan `VITE_*` vars tersedia saat build di Vercel, task `build` di `turbo.json` sudah mendeklarasikan `env`:

```json
{
  "tasks": {
    "build": {
      "env": [
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_ANON_KEY",
        "VITE_API_URL",
        "VITE_TELEFUN_WS_URL",
        "VITE_APP_URL"
      ]
    }
  }
}
```

Ini tidak memengaruhi Railway — jika vars tidak diset, turbo treat sebagai empty string tanpa error.

### Catatan

- `VITE_API_URL` di Vercel harus menunjuk ke Railway API, bukan Vercel. **Suffix `/api/v1` wajib.**
- Setiap ganti `VITE_*` di Vercel Dashboard, **wajib redeploy** (Vite inline nilai saat build time, tidak runtime).
- Hapus API-only vars (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) dari Vercel env.
- Vercel adalah frontend production kanonik. Jika Railway API atau Telefun down, Vercel Web juga tidak berfungsi.
- Custom domain direkomendasikan untuk production yang stabil.

## Deployment Checklist

### Railway (Canonical API/Telefun; Railway Web STAGING normal; Railway Web PRODUCTION auxiliary/noncanonical)

- [ ] Apply all Supabase migrations
- [ ] Deploy API dan Telefun sebagai service Railway kanonik; Railway Web staging adalah target normal, sedangkan Railway Web PRODUCTION hanya bila auxiliary host memang diperlukan
- [ ] Set Railway custom build/start commands per service (lihat tabel Railway Service Settings)
- [ ] Set Railway env vars per service (lihat tabel Railway Environment Variables)
- [ ] Verifikasi koneksi: `VITE_API_URL` suffix `/api/v1`, `NODE_ENV=production`, `ALLOWED_ORIGINS` di-set
- [ ] Jika Railway Web PRODUCTION auxiliary dipertahankan, run `node scripts/deployment/railway-web-healthcheck-smoke.mjs`
- [ ] Jika Railway Web PRODUCTION auxiliary dipertahankan, pastikan header `serve dist` lulus
- [ ] Verify API health: `GET https://<api-url>.up.railway.app/api/health`
- [ ] Verify WebSocket: `wss://<telefun-url>.up.railway.app`
- [ ] Confirm Telefun GPT/OpenAI Realtime is permanently disabled; do not configure provider smoke or enablement flags. API `OPENAI_API_KEY` remains for direct text only.
- [ ] Verify liveness/readiness tanpa membuka koneksi provider berbayar
- [ ] Set up monitoring / alerting

### Vercel (Canonical Web)

- [ ] Import repo ke Vercel, framework preset **Other** (`framework: null` di `vercel.json`)
- [ ] Set Node.js Version ke **22.x** eksplisit di Project Settings
- [ ] Set 5 `VITE_*` env vars di Vercel Dashboard Production scope
- [ ] Audit tidak ada secret server-side (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`)
- [ ] Verifikasi `VITE_API_URL` suffix `/api/v1`
- [ ] Deploy production dan verifikasi build log: Node 22.x, pnpm 11.x, `apps/web/dist` produced
- [ ] Verifikasi SPA deep link: `curl -I https://<vercel>/dashboard` → HTTP 200 (bukan 404)
- [ ] Verifikasi CORS preflight: `curl -X OPTIONS` ke Railway API dengan Origin Vercel → header CORS muncul
- [ ] Update Railway API `ALLOWED_ORIGINS` tambah Vercel production domain, redeploy
- [ ] Update Railway Telefun `ALLOWED_ORIGINS` tambah Vercel production domain, redeploy
- [ ] Update Supabase Redirect URLs tambah Vercel domain + `/auth/callback` + `/reset-password`
- [ ] Verifikasi password login dari Vercel → dashboard muncul, API call berfungsi
- [ ] Verifikasi Google OAuth dari Vercel → redirect ke `/auth/callback` → masuk ke `/dashboard`
- [ ] Verifikasi password reset dari Vercel → link kembali ke Vercel `/reset-password`
- [ ] Verifikasi WebSocket Telefun dari Vercel → tidak ada close code `4003`
- [ ] Jika Railway Web PRODUCTION auxiliary dipertahankan, verifikasi secara terpisah tanpa menganggapnya canonical

### Rollback Vercel

1. Roll back deployment/alias Vercel ke release Web terakhir yang diketahui baik; jangan memindahkan canonical host secara diam-diam.
2. Pertahankan exact Vercel production origin di Railway API/Telefun selama domain canonical tetap sama.
3. Jika incident owner secara eksplisit mengaktifkan Railway Web PRODUCTION auxiliary sebagai fallback sementara, verifikasi origin dan Supabase redirect exact sebelum traffic dialihkan.
4. Setelah Vercel canonical pulih, kembalikan routing sementara dan verifikasi auth, API, serta Telefun dari domain Vercel.

### Rollback Mini (Release Train B)

1. Do not perform a model rollout; all GPT Realtime Telefun IDs and transport values are historical-only and permanently retired.
2. Terminalisasi/reconcile seluruh Mini attempt/usage sebelum perubahan schema apa pun.
3. **Jangan mempersempit constraint DB (`telefun_realtime_attempts.model_id`) selama masih ada row Mini**; schema additive boleh tetap menerima Mini sementara runtime menolaknya (broker `404` sebelum provider call).
4. Rollback code hanya setelah capability client/server dan stored settings lama tetap terbaca aman.

## KETIK — worker telaah persisten

Implementasi fase E tetap lokal sampai aktivasi remote diizinkan secara terpisah. Route API hanya mengantrekan permintaan manual. Sejak 2026-10-17 worker berjalan **di dalam proses API** (seperti worker scoring Telefun, tanpa service Railway tambahan) dan hanya aktif bila `KETIK_REVIEW_WORKER_ENABLED=true` di service API; tanpa env itu API tidak memproses antrean. Jangan mengalihkan traffic ke API enqueue-only sebelum migration E tersedia dan worker menunjukkan health sehat.

Prasyarat aktivasi yang direview operator:

1. Pause pemicu telaah selama pergantian versi dan drain request telaah sinkron D yang masih berjalan, atau hentikan proses API lama setelah traffic dipause. Jangan menjalankan worker E bersama proses D yang masih bisa menulis hasil tanpa token. Simpan build API sebelumnya untuk rollback.
2. Terapkan migration `20261016000935_ketik_durable_review_worker.sql` setelah migration sesi/history KETIK. RPC hanya service_role; browser tidak menerima credential worker.
3. Set `KETIK_REVIEW_WORKER_ENABLED=true` pada service Railway API lalu redeploy.
   Log API harus menampilkan `{"event":"ketik_review_worker.started","embedded":true,...}`;
   tanpa env itu log menampilkan `ketik_review_worker.disabled`. Config invalid membuat
   API menolak start (exit 1) sebelum menerima traffic. Lebih dari satu replica API
   aman: claim memakai `SKIP LOCKED` dan token lease. Host standalone cadangan tetap ada:

   ```bash
   KETIK_REVIEW_WORKER_ENABLED=true pnpm --filter @trainers/api start:ketik-review-worker
   ```

   Gunakan env backend yang sudah tersedia (`VITE_SUPABASE_URL`, anon/service-role keys, Gemini/OpenAI keys); jangan menyalinnya ke env frontend. Tidak perlu dependency atau layanan antrean baru.

4. (Host standalone saja; worker embedded tidak membuka port health dan diamati lewat log event.) Health internal `GET http://127.0.0.1:3014/health` harus HTTP 200 dan `healthy=true`, dengan `lastSuccessfulPollAt` terisi. Health bind loopback, tidak diekspos sebagai endpoint publik. Payload hanya health, loop/admission dan kelas error; tidak membawa identitas sesi, token lease, prompt, atau credential. DB poll gagal menghasilkan 503, bukan antrean kosong palsu.
5. Setelah worker sehat, aktifkan build API E dan buka kembali pemicu manual. Verifikasi satu sesi test yang memang diizinkan untuk AI berbayar; jangan menjalankan regrade massal. Implementasi lokal tidak mengizinkan smoke/provider berbayar atau deploy remote dengan sendirinya.

Konfigurasi worker:

| Env                               | Default                | Batas                                                                          |
| --------------------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| `KETIK_REVIEW_WORKER_ENABLED`     | Tidak aktif            | Harus tepat `true`; proses standalone lain ditolak exit 1                      |
| `KETIK_REVIEW_WORKER_INTERVAL_MS` | 5000                   | Integer 250–60000                                                              |
| `KETIK_REVIEW_WORKER_IDLE_MAX_MS` | `max(30000, interval)` | Integer 250–300000, minimal interval                                           |
| `KETIK_REVIEW_WORKER_SHUTDOWN_MS` | 10000                  | Integer 250–30000                                                              |
| `KETIK_REVIEW_WORKER_HEALTH_PORT` | 3014                   | Integer 0–65535; 0 untuk port ephemeral tes; standalone saja                   |
| `KETIK_REVIEW_WORKER_DEADLINE_MS` | Tidak diset            | Khusus `NODE_ENV=test`, integer 250–3600000; ditolak di production/development |

Concurrency per proses = 1. Lease dihitung dari timeout primary dan fallback pada kebijakan model yang di-resolve saat claim: `max(600, ceil((2 * timeoutPrimaryMs + timeoutFallbackMs) / 1000) + 120)` detik. Budget mencakup satu retry kompatibilitas primary, satu fallback yang dikonfigurasi, dan 120 detik grace; tidak mengasumsikan provider fallback tertentu. Tiga claim maksimum per permintaan manual. Crash/timeout dapat mengulangi panggilan provider; tidak ada jaminan exactly-once billing. SDK yang terlambat selesai tidak boleh memublikasikan hasil setelah token lease hilang/kedaluwarsa.

Saat antrean kosong atau polling gagal, jeda polling berlipat hingga batas idle; enqueue di proses yang sama segera membangunkan worker. Sinyal ini tidak lintas proses: enqueue dari API lain (misalnya Coolify dengan worker nonaktif) atau ke worker standalone menunggu polling berikutnya hingga `KETIK_REVIEW_WORKER_IDLE_MAX_MS`.

Lifecycle host memakai status eksplisit `idle/running/stopping/stopped/faulted`, dengan fase kerja `waiting/claiming/processing/releasing/release_timed_out`. Deadline pemrosesan normal tetap 30 detik sebelum lease habis. Release pada deadline dan shutdown memakai helper yang sama, dibatasi `min(KETIK_REVIEW_WORKER_SHUTDOWN_MS, 20000)` ms. Release yang masih berjalan dibagi oleh kedua jalur, bukan dikirim ulang; varian phase `releasing` menyimpan claim beserta promise yang diikuti kedua jalur. Bila deadline release timeout, worker mencatat `ketik_review_worker.deadline_release_timeout`, meninggalkan claim untuk pemulihan lease, lalu tetap mengambil job lain. Health standalone turun dengan `errorClass=ReleaseTimeout` sampai poll DB berikutnya berhasil; embedded worker hanya menyediakan log, bukan endpoint health worker.

Override `KETIK_REVIEW_WORKER_DEADLINE_MS` hanya untuk E2E lokal (`NODE_ENV=test`): memperpendek deadline tanpa mengubah lease DB dan tidak dapat memperpanjang deadline normal. Jangan set pada service production; parser menolak start bila override ini hadir di luar mode test. E2E menahan lock row history dari sesi PostgreSQL terpisah untuk membuktikan worker tetap maju saat release benar-benar macet. Timeout aplikasi tidak membatalkan RPC/provider yang sudah dikirim; hasil terlambat tetap dipagari token dan expiry.

Transisi host ilegal melempar `HostTransitionError` dan menghentikan worker pada status terminal `faulted`. Log `ketik_review_worker.host_faulted` hanya memuat jenis event dan status host, tanpa ID/token claim. Health worker tidak sehat dengan `errorClass=HostFaulted` (diturunkan dari status terminal, tanpa field JSON baru), dan job baru tidak diambil; proses API embedded tetap melayani HTTP karena rejection loop ditangani. Shutdown dari `faulted` langsung masuk jalur `shutdown_recovery_deferred` (exit 1 pada kedua host); lease expiry menjadi backstop pemulihan. Ini berbeda dari deadline release timeout biasa yang tetap mengizinkan poll berikutnya. Timeout claim lama yang sudah tidak aktif saat shutdown dimulai tidak membuat shutdown gagal; keputusan ini berasal dari state, bukan `errorClass` health.

SIGTERM/SIGINT menutup admission dan menunggu pekerjaan aktif sampai deadline shutdown. Bila belum selesai, claim dilepas memakai token sebelum proses keluar; bila DB tidak merespons, expiry lease menjadi jalur pemulihan dan log `shutdown_recovery_deferred` harus diinvestigasi. Restart worker memulihkan queued atau lease expired tanpa pemicu browser. Endpoint GET `/api/v1/ketik/worker` retired (410), sehingga browser/request HTTP tidak menjadi worker kedua. Di proses API, SIGTERM menghentikan worker KETIK dan Telefun secara paralel, lalu menutup HTTP dan keluar (exit 1 bila klaim KETIK tidak sempat dilepas). Mematikan worker embedded cukup dengan menghapus `KETIK_REVIEW_WORKER_ENABLED` lalu redeploy API.

**Status prod 2026-10-17 (izin Fajar):** worker embedded aktif di service API production. Commit `92e0cda4` ter-deploy dengan log `ketik_review_worker.disabled`; antrean `queued`/`processing` kosong sebelum aktivasi; `KETIK_REVIEW_WORKER_ENABLED=true` diterapkan (deployment `10d33c38…` SUCCESS, API HTTP 200, log `ketik_review_worker.started` `embedded:true`). Satu telaah uji dari aplikasi prod selesai `completed` dalam 32 detik (`attempt_count=1`, tanpa `error_message`; job dibuat 09:20:45 UTC). Tidak ada service Railway worker terpisah.

Rollback: pause pemicu → drain queued/processing dengan worker sehat → stop worker → kembalikan artifact API D selama traffic masih dipause → jalankan rollback migration E yang direview → buka kembali traffic sesuai build lama. Rollback SQL menolak job queued/processing dan tidak menghapus review, typo, atau skor yang sudah dipublikasikan. Jangan memaksa rollback dengan mengubah job aktif di database remote. Hasil rerun lama dipertahankan sampai publikasi pengganti berhasil; failure job tidak menghapusnya.
