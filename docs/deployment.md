# Deployment Guide

> **Telefun provider status:** GPT/OpenAI Realtime Telefun work is concluded and permanently disabled for all users. Deployments must not enable a new WebSocket, WebRTC, sideband, or OpenAI scoring path. Historical rows and owner-bound DELETE cleanup remain available. The optional Telefun cleanup reference key is not a feature flag. `OPENAI_API_KEY` remains required for direct OpenAI text operations in the API, outside Telefun. Do not use paid/provider smoke calls as evidence for this change.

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
2. **Pastikan `ALLOWED_ORIGINS`** di-set di API Railway service (nilai utama: exact canonical Vercel Web URL; tambah auxiliary origin hanya bila dipakai).
3. **Redeploy API** setelah mengubah env vars.

### API Returns 404

Request dari browser menuju domain API tanpa prefix `/api/v1`. Pastikan `VITE_API_URL` pada Vercel Web kanonik (atau Railway Web staging / Railway Web PRODUCTION auxiliary) suffix-nya `/api/v1`. Contoh: `https://api-xxx.up.railway.app/api/v1`.

### Telefun WebSocket Tidak Connect

1. Cek URL WebSocket: `wss://<telefun-url>.up.railway.app` (bukan `ws://`).
2. Cek `ALLOWED_ORIGINS` di Telefun service mencakup Web URL.
3. Cek Telefun service status di Railway dashboard — harus Active.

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

### Catatan

- `VITE_API_URL` di Vercel harus menunjuk ke Railway API, bukan Vercel. **Suffix `/api/v1` wajib.**
- Setiap ganti `VITE_*` di Vercel Dashboard, **wajib redeploy** (Vite inline nilai saat build time, tidak runtime).
- Hapus API-only vars (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) dari Vercel env.
- Vercel adalah frontend production kanonik. Jika Railway API atau Telefun down, Vercel Web juga tidak berfungsi.
- Custom domain direkomendasikan untuk production yang stabil.
