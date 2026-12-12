# Deployment Guide

> **Telefun provider status:** GPT/OpenAI Realtime Telefun work is concluded and permanently disabled for all users. Deployments must not enable a new WebSocket, WebRTC, sideband, or OpenAI scoring path. Historical rows and owner-bound DELETE cleanup remain available. The optional Telefun cleanup reference key is not a feature flag. `OPENAI_API_KEY` remains required for direct OpenAI text operations in the API, outside Telefun. Do not use paid/provider smoke calls as evidence for this change.

## Coolify (VPS) Environment Variables

Templat per service ada di `deploy/coolify/`: `api.env.example`, `telefun.env.example`, `web.env.example`. Tempel isinya di Coolify (Environment Variables → Developer view) lalu ganti setiap nilai `GANTI_...`. Variabel `VITE_*` web tidak dibaca dari Coolify; nilainya ditanam saat image dibangun dari GitHub Actions Variables.

## Coolify rolling update (deploy tanpa jeda)

Dengan rolling update, Coolify menyalakan container baru, menunggu health check-nya lulus, mengalihkan lalu lintas, lalu baru menghentikan container lama dengan SIGTERM. Supaya tidak ada permintaan atau panggilan yang putus:

| Service | Health check (path, port 3000) | `SHUTDOWN_DRAIN_DELAY_MS` | `TELEFUN_DRAIN_TIMEOUT_MS` | Stop Grace Period |
| --- | --- | --- | --- | --- |
| api-image | `GET /api/health` | `15000` | – | 60 detik |
| web-image | `GET /health` | `15000` | – | 30 detik |
| telefun-image | `GET /health` | `15000` | `600000` (10 menit) | 660 detik |

- Setelah SIGTERM, health check menjawab 503 (`{"status":"draining"}`), sehingga proxy berhenti mengirim lalu lintas ke container lama, sementara container itu tetap melayani permintaan yang masih datang selama `SHUTDOWN_DRAIN_DELAY_MS`. Nilainya harus lebih besar dari interval × retries health check (5 detik × 2 = 10 detik).
- Telefun: panggilan yang sedang berjalan dibiarkan selesai sampai `TELEFUN_DRAIN_TIMEOUT_MS`; yang masih tersambung setelah itu ditutup dengan kode 1001 seperti sebelumnya. Stop Grace Period harus lebih panjang dari jeda + batas tunggu + 30 detik shutdown. Selama itu deploy Telefun di Coolify tetap berjalan, jadi deploy di luar jam latihan selesai paling cepat (tanpa panggilan aktif container lama berhenti setelah jeda saja).
- Nilai 0 (bawaan bila variabel tidak diisi) mematikan jeda: perilaku sama seperti sebelum rolling update.
- Syarat Coolify: tidak ada port yang dipublikasikan ke host (Ports Mappings kosong; Ports Exposes 3000 tetap), nama container bawaan (bukan "Consistent name" atau Custom Container Name), tanpa `--ip`. Image juga punya `HEALTHCHECK` sendiri sebagai cadangan, tetapi health check yang diisi di Coolify yang dipakai.
- Selama pergantian, versi lama dan baru berjalan bersamaan dengan satu database Supabase. Migration harus tetap cocok untuk kode lama: tambah kolom/tabel dulu (nullable atau ber-default), pindahkan kode, baru hapus atau ganti nama kolom lama di deploy berikutnya. Worker penilaian Telefun dan review KETIK juga sempat berjalan dua kali beberapa detik; klaimnya memakai lease, jadi tidak diproses ganda.

## Railway Environment Variables

### Catatan Penting: VITE_API_URL

**VITE_API_URL harus suffix `/api/v1`**, bukan hanya domain API. Alasan:

- API routes di-prefix `basePath("/api")` + route `/v1/sidak/...`
- Frontend menggunakan pattern: `fetch(ApiBase + "/sidak/dashboard/...")` = `VITE_API_URL + "/sidak/dashboard/..."`
- Jika `VITE_API_URL = https://api.up.railway.app` saja → request ke `https://api.up.railway.app/sidak/...` → **404** (tanpa prefix `/api/v1`)
- Jika `VITE_API_URL = https://api.up.railway.app/api/v1` → request ke `https://api.up.railway.app/api/v1/sidak/...` → **OK**

## Troubleshooting

### Web Service OOM / Exit 137

Jika log Railway Web PRODUCTION auxiliary menampilkan `@trainers/web dev`, `> vite`, atau `Exit status 137`, service masih menjalankan start command development (`vite`). Periksa auxiliary service settings (tabel di atas) — override manual Start Command ke `pnpm run start:web`.

Repo memiliki guard (`scripts/deployment/guard-no-railway-dev.mjs`) yang memblokir `pnpm --filter @trainers/web dev` jika env Railway terdeteksi.

### CORS "Missing Allow Origin"

1. **Pastikan `NODE_ENV=production`** di-set di API Railway service. Tanpa ini, CORS cuma allow `localhost:3000`.
2. **Pastikan `ALLOWED_ORIGINS`** di-set di API Railway service (nilai utama: `https://trainerssuperapp.my.id`; tambahkan domain Vercel hanya saat cadangan dipakai).
3. **Redeploy API** setelah mengubah env vars.

### API Returns 404

Request dari browser menuju domain API tanpa prefix `/api/v1`. Pastikan `VITE_API_URL` pada web produksi (VPS), Vercel cadangan, atau Railway Web staging suffix-nya `/api/v1`. Contoh: `https://api-xxx.up.railway.app/api/v1`.

### Telefun WebSocket Tidak Connect

1. Cek URL WebSocket: `wss://<telefun-url>.up.railway.app` (bukan `ws://`).
2. Cek `ALLOWED_ORIGINS` di Telefun service mencakup Web URL.
3. Cek Telefun service status di Railway dashboard — harus Active.

### Supabase Auth URLs

Tambahkan exact production paths di Supabase Dashboard → Authentication → URL Configuration:

```text
Site URL:
https://<web-domain>

Additional Redirect URLs:
https://<railway-web>.up.railway.app/**  # only if auxiliary Web is retained
https://<web-domain>/
https://<web-domain>/auth/callback
https://<web-domain>/reset-password
```

### CORS Preflight Verification

Sebelum mengalihkan trafik ke domain web lain (mis. Vercel cadangan), verifikasi CORS preflight dari domain itu:

```bash
curl -i -X OPTIONS \
  'https://<railway-api>.up.railway.app/api/v1/me' \
  -H 'Origin: https://<web-domain>' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: authorization,content-type'
```

Expected response headers:

```text
Access-Control-Allow-Origin: https://<web-domain>
Access-Control-Allow-Credentials: true
```

### Catatan

- `VITE_API_URL` di Vercel harus menunjuk ke Railway API, bukan Vercel. **Suffix `/api/v1` wajib.**
- Setiap ganti `VITE_*` di Vercel Dashboard, **wajib redeploy** (Vite inline nilai saat build time, tidak runtime).
- Hapus API-only vars (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) dari Vercel env.
- Web produksi utama berjalan di VPS (Coolify, `https://trainerssuperapp.my.id`). Vercel hanya cadangan bila VPS terganggu; dalam keadaan normal `vercel.json` mengalihkan `trainers-superapp.vercel.app` ke domain utama (307). Web mana pun tetap tidak berfungsi bila Railway API atau Telefun down.
- Custom domain direkomendasikan untuk production yang stabil.
