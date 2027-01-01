# Deployment Guide

> **Status provider Telefun (25 Desember 2026):** jalur lama GPT/OpenAI Realtime lewat browser (WebRTC, id `gpt-realtime-*`, transport `openai-audio`/`openai-webrtc`) tetap pensiun dan tidak boleh dinyalakan lagi; baris lama dan pembersihan `DELETE` milik pemilik tetap tersedia, dan `TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY` bukan feature flag. Yang berjalan sekarang: server Telefun meneruskan panggilan ke OpenAI Realtime, OpenAI GPT-Live, dan ElevenLabs (`docs/telefun.md`), dan API menilai rekaman Telefun dengan GPT 6.3 Astra sebagai bawaan (`docs/TELEFUN_ASSESSMENT_CONTRACT.md`). Karena itu `OPENAI_API_KEY` dipakai di API (teks KETIK/PDKT dan penilaian Telefun) dan di Telefun (model OpenAI saat panggilan).

> **Status hosting (19 Desember 2026):** web, API, dan Telefun produksi berjalan di VPS lewat Coolify. Setiap push atau merge ke `main` membangun image bersamaan dengan CI, lalu meminta Coolify men-deploy ulang setelah CI untuk commit itu lulus (`.github/workflows/coolify-images.yml`, lihat [Dari merge sampai deploy](#dari-merge-sampai-deploy)), jadi merge ke `main` sama dengan deploy ke prod. Vercel hanya cadangan untuk web. Bagian Railway di bawah adalah catatan lama: Railway tidak lagi melayani produksi.

## Dari merge sampai deploy

Workflow `Coolify images` membangun image API/Telefun dan web dengan tag commit itu, sambil menunggu CI untuk commit yang sama:

| Hasil CI di `main` | Yang terjadi |
| --- | --- |
| Lulus | Tag `latest` dipindah ke image commit itu, lalu Coolify diminta men-deploy `api-image`, `web-image`, dan `telefun-image`. |
| Gagal | `latest` tidak dipindah dan tidak ada deploy. Versi lama tetap berjalan. |
| Dibatalkan karena ada commit yang lebih baru | Selesai tanpa deploy dan tanpa tanda gagal. Commit yang lebih baru sudah berisi perubahan ini dan men-deploy keduanya. |
| Dibatalkan padahal masih commit terbaru | Ditandai gagal dan tidak ada deploy. Jalankan ulang CI, lalu workflow ini. |

Workflow yang dijalankan manual (`workflow_dispatch`) tidak menunggu CI.

## Coolify (VPS) Environment Variables

Templat per service ada di `deploy/coolify/`: `api.env.example`, `telefun.env.example`, `web.env.example`. Tempel isinya di Coolify (Environment Variables → Developer view) lalu ganti setiap nilai `GANTI_...`. Variabel `VITE_*` web tidak dibaca dari Coolify; nilainya ditanam saat image dibangun dari GitHub Actions Variables.

## Coolify rolling update (deploy tanpa jeda)

Dengan rolling update, Coolify menyalakan container baru, menunggu health check-nya lulus, menunggu "Rolling update drain time" (Advanced; isi 10 detik), lalu baru menghentikan container lama dengan SIGTERM. Proxy di VPS ini Caddy, jadi label Caddy di bawah wajib dipasang. Supaya tidak ada permintaan atau panggilan yang putus:

| Service | Health check (path, port 3000) | `SHUTDOWN_DRAIN_DELAY_MS` | `TELEFUN_DRAIN_TIMEOUT_MS` | Stop Grace Period |
| --- | --- | --- | --- | --- |
| api-image | `GET /api/health` | `15000` | – | 60 detik |
| web-image | `GET /health` | `15000` | – | 30 detik |
| telefun-image | `GET /health` | `15000` | `960000` (16 menit) | 1020 detik |

- Setelah SIGTERM, health check menjawab 503 (`{"status":"draining"}`), sementara container lama tetap melayani permintaan biasa selama `SHUTDOWN_DRAIN_DELAY_MS`. Health check Coolify (Docker) sendiri tidak menghentikan lalu lintas dari Caddy: Caddy berhenti memakai container lama karena label `health_uri` di bawah, atau saat container itu benar-benar berhenti. Jadi permintaan yang masih masuk selama jeda tetap terjawab.
- Telefun: panggilan yang sedang berjalan dibiarkan selesai sampai `TELEFUN_DRAIN_TIMEOUT_MS`; yang masih tersambung setelah itu ditutup dengan kode 1001 seperti sebelumnya. Batas 16 menit sama dengan panggilan terlama yang diizinkan server (`TELEFUN_MAX_CALL_SECONDS`), jadi panggilan yang sudah berjalan tidak terputus oleh deploy. Stop Grace Period harus lebih panjang dari jeda + batas tunggu + 30 detik shutdown (15 + 960 + 30 = 1005; Coolify menerima sampai 3600). Selama itu deploy Telefun di Coolify tetap berjalan, jadi deploy di luar jam latihan selesai paling cepat (tanpa panggilan aktif container lama berhenti setelah jeda saja).
- Nilai 0 (bawaan bila variabel tidak diisi) mematikan jeda: perilaku sama seperti sebelum rolling update.
- Syarat Coolify: tidak ada port yang dipublikasikan ke host (Ports Mappings kosong; Ports Exposes 3000 tetap), nama container bawaan (bukan "Consistent name" atau Custom Container Name), tanpa `--ip`. Image juga punya `HEALTHCHECK` sendiri sebagai cadangan, tetapi health check yang diisi di Coolify yang dipakai.
- Label Caddy (wajib): Caddy langsung memakai container baru begitu container itu menyala, sebelum aplikasinya siap. Tanpa label berikut, deploy api pada 12 Des 2026 memunculkan 502 sekitar 4 detik. Di setiap layanan, ubah Container Labels ke "Managed manually", biarkan label yang ada, lalu tambahkan enam baris ini ke setiap blok yang berisi `{{upstreams 3000}}`, dengan awalan blok itu sendiri. Di web-image cukup blok `caddy_0`, karena `caddy_1` (www) hanya redirect. Ganti `health_uri` menjadi `/health` untuk web-image dan telefun-image.

```text
caddy_0.handle_path.0_reverse_proxy.lb_try_duration=10s
caddy_0.handle_path.0_reverse_proxy.lb_try_interval=250ms
caddy_0.handle_path.0_reverse_proxy.fail_duration=10s
caddy_0.handle_path.0_reverse_proxy.health_uri=/api/health
caddy_0.handle_path.0_reverse_proxy.health_interval=2s
caddy_0.handle_path.0_reverse_proxy.health_timeout=2s
```

- Karena labelnya manual, Coolify tidak lagi menulis ulang label. Kalau domain layanan diganti atau ditambah, label `caddy_N=https://...` dan blok barunya harus diubah sendiri, termasuk enam baris di atas.
- Jangan tekan "Reset To Defaults" di editor label dan jangan kembalikan mode ke "Managed by Coolify": keduanya mengganti label dengan hasil generate Coolify, yang tidak berisi enam baris di atas, sehingga deploy berikutnya kembali memunculkan 502 sesaat. Kalau terlanjur, pasang lagi enam barisnya.
- Selama mode manual, pengaturan Authentication (basic auth) di halaman General tidak bisa diubah dari form Coolify ("Authentication is managed through labels"); kalau perlu, tulis label auth-nya sendiri.
- Mengubah label (atau Ports Mappings) membuat Coolify menghentikan container lama tanpa menunggu ("The proxy labels changed, so the old containers stop without waiting"). Deploy pertama setelah perubahan seperti itu bisa memunculkan 502 sesaat; deploy berikutnya tidak. Lakukan perubahan semacam ini di luar jam latihan.
- Cek setelah deploy: `docker exec <container caddy> cat /config/caddy/Caddyfile.autosave` menunjukkan kedua container di `reverse_proxy` selama pergantian, dan `/traffic/access.log` di container Caddy tidak berisi status 502 selama deploy.
- Selama pergantian, versi lama dan baru berjalan bersamaan dengan satu database Supabase. Migration harus tetap cocok untuk kode lama: tambah kolom/tabel dulu (nullable atau ber-default), pindahkan kode, baru hapus atau ganti nama kolom lama di deploy berikutnya. Worker penilaian Telefun dan review KETIK juga sempat berjalan dua kali beberapa detik; klaimnya memakai lease, jadi tidak diproses ganda.

## Batas panggilan Telefun

Keduanya env opsional di telefun-image; perubahan berlaku setelah redeploy.

| Env | Bawaan | Arti |
| --- | --- | --- |
| `TELEFUN_MAX_CALL_SECONDS` | `960` (15 menit + 1 menit) | Server mengakhiri panggilan yang lebih lama. Panggilan tetap tersimpan dan bisa dinilai. |
| `TELEFUN_MAX_CONCURRENT_CALLS` | `8` | Panggilan berikutnya ditolak dengan pesan "Semua jalur Telefun sedang dipakai", dan jatah latihannya dikembalikan. |

Angka 8 mengikuti perkiraan audit 10 Des 2026 untuk batas belanja Gemini Tier 1 per 10 menit. Perkiraan Tier 2 sekitar 40 dan Tier 3 sekitar 160; cek tier di Google AI Studio sebelum menaikkannya, karena kunci yang sama juga dipakai modul lain.

## Railway Environment Variables (lama)

> Catatan lama. Railway tidak lagi melayani produksi; aturan `VITE_API_URL` di bawah tetap berlaku untuk API di Coolify.

### Catatan Penting: VITE_API_URL

**VITE_API_URL harus suffix `/api/v1`**, bukan hanya domain API. Alasan:

- API routes di-prefix `basePath("/api")` + route `/v1/sidak/...`
- Frontend menggunakan pattern: `fetch(ApiBase + "/sidak/dashboard/...")` = `VITE_API_URL + "/sidak/dashboard/..."`
- Jika `VITE_API_URL = https://api.trainerssuperapp.my.id` saja → request ke `https://api.trainerssuperapp.my.id/sidak/...` → **404** (tanpa prefix `/api/v1`)
- Jika `VITE_API_URL = https://api.trainerssuperapp.my.id/api/v1` → request ke `https://api.trainerssuperapp.my.id/api/v1/sidak/...` → **OK**

## Troubleshooting

### Web Service OOM / Exit 137 (lama, khusus Railway)

Jika log Web di Railway menampilkan `@trainers/web dev`, `> vite`, atau `Exit status 137`, service masih menjalankan start command development (`vite`). Ubah Start Command di pengaturan service itu ke `pnpm run start:web`. Web produksi di Coolify memakai `Dockerfile.web`, jadi tidak terkena.

Repo memiliki guard (`scripts/deployment/guard-no-railway-dev.mjs`) yang memblokir `pnpm --filter @trainers/web dev` jika env Railway terdeteksi.

### CORS "Missing Allow Origin"

1. **Pastikan `NODE_ENV=production`** di-set di service API Coolify (`api-image`). Tanpa ini, CORS cuma allow `localhost:3000`.
2. **Pastikan `ALLOWED_ORIGINS`** di-set di service API Coolify (nilai utama: `https://trainerssuperapp.my.id`; tambahkan domain Vercel hanya saat cadangan dipakai).
3. **Redeploy API** di Coolify setelah mengubah env vars.

### API Returns 404

Request dari browser menuju domain API tanpa prefix `/api/v1`. Pastikan `VITE_API_URL` pada web produksi (VPS) atau Vercel cadangan suffix-nya `/api/v1`. Contoh: `https://api.trainerssuperapp.my.id/api/v1`.

### Telefun WebSocket Tidak Connect

1. Cek URL WebSocket di `VITE_TELEFUN_WS_URL`: `wss://telefun.trainerssuperapp.my.id` (bukan `ws://`). Nilai ini ditanam saat image web dibangun, jadi setelah diganti, image web harus dibangun ulang.
2. Cek `ALLOWED_ORIGINS` di service Telefun Coolify mencakup domain web.
3. Cek service `telefun-image` di Coolify berjalan dan `GET /health` menjawab 200.
4. Permintaan yang lewat Cloudflare Worker selalu ditolak 403 `WORKER_PROXY_BLOCKED` (`docs/architecture.md`).

### Supabase Auth URLs

Tambahkan exact production paths di Supabase Dashboard → Authentication → URL Configuration:

```text
Site URL:
https://<web-domain>

Additional Redirect URLs:
https://<web-domain>/
https://<web-domain>/auth/callback
https://<web-domain>/reset-password
```

### CORS Preflight Verification

Sebelum mengalihkan trafik ke domain web lain (mis. Vercel cadangan), verifikasi CORS preflight dari domain itu:

```bash
curl -i -X OPTIONS \
  'https://api.trainerssuperapp.my.id/api/v1/me' \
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

- `VITE_API_URL` di Vercel cadangan harus menunjuk ke API produksi di Coolify, bukan Vercel. **Suffix `/api/v1` wajib.**
- Setiap ganti `VITE_*` di Vercel Dashboard, **wajib redeploy** (Vite inline nilai saat build time, tidak runtime).
- Hapus API-only vars (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) dari Vercel env.
- Web produksi utama berjalan di VPS (Coolify, `https://trainerssuperapp.my.id`). Vercel hanya cadangan bila VPS terganggu; dalam keadaan normal `vercel.json` mengalihkan `trainers-superapp.vercel.app` ke domain utama (307). Web mana pun tetap tidak berfungsi bila API atau Telefun di Coolify down.
- Custom domain direkomendasikan untuk production yang stabil.
