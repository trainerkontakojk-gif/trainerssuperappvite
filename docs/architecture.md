# System Architecture

> **Telefun status:** Gemini Live is the only active Telefun realtime provider. GPT/OpenAI Realtime Telefun work is concluded and permanently disabled for all users. Historical OpenAI rows remain readable for review, recording, usage, and read-only pricing; only authenticated owner-bound DELETE cleanup for an already-bound historical WebRTC call remains. Direct OpenAI text wrappers and metadata outside Telefun remain for legacy compatibility, but OpenAI models are no longer selectable in active catalogs or task policies.

Dokumen ini menjelaskan arsitektur teknis, tumpukan teknologi, dan struktur direktori proyek Trainers SuperApp (Monorepo Rebuild).

## Tech Stack

Aplikasi ini dibangun menggunakan arsitektur monorepo modern dengan pemisahan frontend dan backend yang jelas:

- **Monorepo Tool**: [Turborepo](https://turbo.build/) + [pnpm](https://pnpm.io/)
- **Frontend**: [Vite](https://vitejs.dev/) + [React 19](https://react.dev/) + [TanStack Router v1](https://tanstack.com/router)
- **Backend**: [Hono](https://hono.dev/) (Node.js API server)
- **Bahasa**: [TypeScript](https://www.typescriptlang.org/)
- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/)
- **Backend as a Service**: [Supabase](https://supabase.com/) (Auth, PostgreSQL, RLS, Storage)
- **Animasi**: [Framer Motion / Motion](https://www.framer.com/motion/)
- **Visualisasi Data**: [Recharts](https://recharts.org/)
- **Ikon**: [Lucide React](https://lucide.dev/)
- **API Type Safety**: Hono RPC (`hc<AppType>`) untuk full type-safety antara frontend dan backend
- **Validasi**: [Zod](https://zod.dev/) (shared schemas di `packages/types`)

## High-Level Architecture

Production host ownership is split: `apps/web` is canonical on Vercel, while
`apps/api` and `apps/telefun` remain canonical Railway services. Railway Web is
an allowed normal STAGING target; only a Railway Web PRODUCTION deployment is
auxiliary/noncanonical and cannot by itself prove the Vercel Web release state.

```mermaid
graph TD
    User((User)) -->|Browser| ViteApp[Vite React SPA]
    ViteApp -->|"Hono RPC (fetch)"| HonoAPI[Hono API Server]
    HonoAPI -->|SQL / Auth| Supabase[(Supabase / PostgreSQL)]
    ViteApp -->|"supabase-js: Auth + Storage upload"| Supabase
    ViteApp -->|WebSocket Voice| TelefunProxy[Telefun Node Proxy]
    TelefunProxy -->|Provider Adapter| RealtimeProvider[Realtime Provider]
    RealtimeProvider -->|Gemini Live only| GeminiLive[Gemini Live API]
    HonoAPI -->|AI Analysis| AIProviders[Gemini / SumoPod]
```

### Penjelasan Alur:

1. **Frontend (`apps/web`)**: Vite + React SPA dengan TanStack Router. Semua route di-lazy load via `React.lazy()`.
2. **Backend (`apps/api`)**: Hono API server dengan route handlers di `src/routes/`. Business logic di `src/services/`.
3. **Hono RPC**: Frontend mengonsumsi API via `hc<AppType>` dari Hono RPC — full type-safety tanpa perlu definisi API terpisah.
4. **Supabase**: Menangani autentikasi user, penyimpanan data persisten, RLS, dan media Storage. Frontend memakai `supabase-js` langsung hanya untuk Auth dan satu upload Storage: rekaman Telefun (`apps/web/src/routes/telefun/sessionFinalizer.ts`, bucket privat `telefun-recordings`, sampai 50 MB, dijaga RLS Storage per pemilik). Upload ini adalah pengecualian yang disetujui Fajar (2026-11-16) dari aturan backend-first di `AGENTS.md`, karena file sebesar itu tidak layak dilewatkan API; jangan menambah mutasi frontend lain. Foto Profiler di-upload lewat `POST /api/v1/profiler/foto` (`profiler.write`; data URL JPEG/PNG/WebP/GIF maks. 5 MB, tipe dicek dari isi byte, disimpan apa adanya lewat service role di `profiler-foto/<peserta id>/…`). Supabase Realtime tidak dipakai (tidak ada `.channel()`/`postgres_changes`).
5. **RLS (Row Level Security)**: Memastikan keamanan data di tingkat database berdasarkan role user (Admin, Trainer, Leader, Agent).
6. **Telefun Proxy (`apps/telefun`)**: Service Node terpisah untuk memvalidasi token Supabase lalu meneruskan audio hanya ke Gemini Live. Metadata OpenAI Realtime yang tersisa adalah historical compatibility dan tidak menjadi provider adapter atau start path.
7. **AI Providers**: Modul simulasi dan laporan memakai provider abstraction server-side di backend (Hono) yang aktifnya Gemini dan SumoPod. SumoPod (`apps/api/src/lib/sumopod.ts`, OpenAI-compatible Chat Completions, kunci `SUMOPOD_API_KEY`) melayani model teks GPT 6 Luna, DeepSeek V4.1 Flash, Claude Sonnet 5.5, dan Claude Opus 5.5 untuk KETIK, PDKT, dan kebijakan tugas teks; tanpa kunci, model itu gagal tertutup. Model Claude di SumoPod tidak menegakkan `json_schema` (balasan bisa dibungkus fence Markdown dengan field tambahan), jadi pemakai JSON wajib lewat `extractJsonObjectText`/`parseJsonFromModelText` di `apps/api/src/lib/ai-json.ts`. Telefun, `telefun_assessment`, dan `sidak_forecast` tetap Gemini saja. Wrapper OpenAI direct tersisa untuk kompatibilitas legacy. Semua AI calls dicatat ke `ai_usage_logs`.
8. **Shared Types (`packages/types`)**: Zod schemas dan TypeScript interfaces yang dipakai bersama oleh frontend dan backend.

### Telefun realtime boundary (Gemini-only; historical cleanup retained)

- **Baseline produksi**: `LiveSession`/`GeminiLiveAdapter` adalah satu-satunya Telefun live runtime; historical `openai-audio`/`openai-webrtc` values are normalized before browser start.
- **Historical WebRTC cleanup only**: `apps/web/src/routes/telefun/services/openaiWebRtc/` tidak menyediakan POST/SDP/start. DELETE owner-bound tetap tersedia untuk already-bound historical calls.
- **Single-flight session creation**: landing Telefun coalesces overlapping Gemini session creation before `POST /telefun/sessions`; startup never consults an OpenAI capability.
- **Removed dead OpenAI code (2026-10-17)**: the unwired OpenAI WebSocket adapter, tool coordinator, voice assessment, scoring-audio, rollout gate and the browser WebRTC session/recording/interruption modules were deleted; git history holds them. The observer/sideband code still imported by the cleanup path stays. It is unwired from active Telefun runtime.
- **Retired data plane**: browser WebRTC media, SDP POST, sideband, and OpenAI scoring are permanently disabled; no new provider call is possible.
- **Prompt/context authority**: the Gemini context builder is the active browser/runtime path. Historical WebRTC prompt metadata is readable evidence only and is never used to construct a provider session.
- **Permanent guardrail**: all `TELEFUN_OPENAI*` rollout/cohort/model inputs are retired no-ops. POST remains 404; authenticated owner-bound DELETE is the narrow cleanup exception. No paid/manual provider smoke is evidence for this change.

### Historical WebRTC cleanup boundary

The durable WebRTC boundary is retained only for historical cleanup. An
exact-origin authenticated owner `DELETE` reads a server-only encrypted
provider reference, decrypts and validates an existing call ID, then issues a
hangup and durable terminalization. It cannot create calls, construct SDP, open
a sideband, write usage, or score audio.

`204` means durable terminalization (or proven no-attempt terminalization).
Missing/invalid key or reference, failed hangup, and durability errors remain
retryable and return `503`; lifecycle conflict remains `409`. Historical
recordings, assessments, and usage snapshots stay readable under their existing
owner/RLS rules. Terminal uncached historical scoring is permanently suppressed,
not requeued.

### Archived pre-retirement Phase 5 WebRTC notes (not runtime guidance)

> The material in this subsection records the former production-hardening
> candidate. It is archived evidence only: no described lease, sideband,
> network-recovery, broker-start, or provider-admission path is active.

- `telefun_realtime_leases` menjadi authority quota/concurrency lintas replica. Claim, renew, release, expiry cleanup, dan provider/user cap dijalankan melalui RPC atomic; binding in-memory hanya cache untuk routing provider. Kehilangan lease memicu provider hangup/finalisasi `network_lost`, lalu release bertoken tetap dicoba agar row terminal tidak menunggu orphan sweep.
- Renewal coordinator mengklasifikasikan kehilangan authority secara bounded sebagai `local_expiry`, `rpc_error`, `invalid_response`, closed RPC reason, atau `renewal_rejected`; raw exception/reason tidak diteruskan. Migration `20260811044655` mengualifikasi `lease.expires_at`, mengambil row lock, dan memisahkan `lease_not_found`/`owner_mismatch`/`inactive`/`expired`/`invalid_ttl`. Database production canonical sudah memuat dan memverifikasi function repair ini; candidate aplikasi dengan reason taxonomy baru masih memerlukan staging deploy.
- `telefun_realtime_rate_limits` memakai scope user/session/provider dan window atomic di database. Kegagalan RPC limiter bersifat fail-closed untuk jalur WebRTC.
- Worker orphan cleanup historis telah dihapus pada 2026-11-10. Outcome lifecycle historis adalah `completed`, `failed`, `network_lost`, dan `orphaned`.
- Recovery browser/network tidak melakukan silent recreate. Recreate yang disetujui harus menghasilkan attempt/session boundary baru dan `discontinuity` yang dapat direkonsiliasi; kegagalan network dikirim sebagai `network_lost`.
- Provider call ID disimpan sebagai encrypted opaque reference server-side. Browser hanya menerima session/attempt boundary dan pesan aman; OpenAI key, provider secret, sideband URL, canonical config, SDP diagnostics, dan raw provider error tidak pernah diteruskan ke browser/log.
- Metric names dibatasi untuk cost reconciliation, sideband disconnect, duplicate write, missing usage, orphan, dan session cap. UUID user diubah menjadi SHA-256 `user_id_hash` sebelum persistence; missing/unpriceable usage tetap audit state, bukan biaya sintetis.

Historical OpenAI WebRTC rows have no production start deployment. `GET /health` remains non-billable and Gemini-readiness-only. Exact-origin authenticated DELETE cleanup remains server-owned; no provider start, sideband, scoring, or usage path is opened.

### Archived pre-retirement Phase 7 browser notes (not runtime guidance)

Phase 7 candidate menambahkan controller browser khusus untuk lifecycle output
OpenAI WebRTC. Controller membedakan response yang masih dibuat provider, output
buffer yang sedang dimainkan, dan elapsed media yang benar-benar maju. Server
tetap memiliki canonical session configuration (`server_vad` dengan
`interrupt_response=false`); browser tidak mengirim `session.update`.

Pada speech start, hanya response audible yang sudah mempunyai kemajuan playback
yang ditargetkan. Response yang masih in progress menerima scoped
`response.cancel`, kemudian output WebRTC di-clear. Pada transport WebRTC,
`output_audio_buffer.clear` menjadi authority truncation conversation; browser
tidak mengirim explicit `conversation.item.truncate` kedua dengan estimasi
`audio_end_ms`. Clear untuk response aktif hanya dikirim setelah scoped cancel
berhasil masuk DataChannel; kegagalan send membiarkan event berikutnya mencoba
ulang urutan cancel-then-clear. Event stale/duplicate dan rapid repeats dideduplikasi; autoplay
block, pause/stall/end, serta hold tidak dapat memicu interruption. DataChannel
browser tetap bukan persistence authority:
transcript/usage/finalization server-side tetap dimiliki sideband dan lifecycle
Phase 4–6.

Metrics server-VAD, hold, dan interruption ditutup pada finalization. Canonical
session mempertahankan `server_vad`, tetapi menetapkan `create_response=false`
dan `interrupt_response=false`: provider hanya memotong serta meng-commit audio,
sedangkan browser menjadi satu-satunya owner `response.create`. Speech start
menahan generation sampai event `input_audio_buffer.committed` dengan `item_id`
unik; commit itu kemudian meminta tepat satu response ber-marker internal bounded
di `response.metadata`.

Time cue tetap membuat system control item lebih dahulu. Jika cue berimpit dengan
turn VAD, response aktif, atau create yang belum diakui, event create lengkap
ditunda dan pending terakhir dicoalesce sambil mempertahankan `event_id`. Commit
VAD melepas barrier input dan memakai pending cue yang sama, sehingga satu
response melihat seluruh item conversation yang sudah committed. Semua
`response.created` ber-ID tetap dianggap aktif oleh interruption controller;
metadata absent/null, shape lain, atau marker mismatch adalah origin unknown dan
tidak pernah mengaku sebagai create Telefun. Hanya marker exact diikuti terminal
response yang sama yang melepaskan acknowledgement create. Shutdown membuang
seluruh pending/barrier secara sinkron. Kontrak single-owner ini menghilangkan
dual authority yang menghasilkan `conversation_already_has_active_response` pada
dua acceptance production sebelumnya. Recording memilih variant MediaRecorder
yang didukung dan mempertahankan MIME output aktual.

Single-owner menghilangkan collision response-create pada acceptance production
ketiga, tetapi call itu gagal setelah tiga response dan dua interruption dengan
provider code `invalid_value`. Sideband lama hanya mempertahankan code, jadi exact
provider `param` tidak tersedia. Korelasi timeline dan kontrak WebRTC menjadikan
double truncation (`output_audio_buffer.clear` lalu explicit item truncate)
kandidat terkuat; repair menghapus writer kedua dan mempertahankan hanya `param`
provider yang masuk allowlist bounded untuk diagnosis berikutnya. Live production
PASS setelah repair terbaru belum diklaim. Physical browser/device lintas browser,
Mini, dan keputusan deprecation OpenAI WebSocket tetap di luar evidence candidate
ini. Gemini dan legacy OpenAI WebSocket tidak diubah.

Untuk maintainability, browser orchestrator `openaiWebRtcSession.ts` dibatasi
menjadi 999 baris pada merge-preparation. Response-create arbitration, connect
diagnostics, session metrics, dan recording callback/URL ownership hidup di
controller/helper terpisah. Ekstraksi ini mempertahankan kontrak provider-free
yang sama dan tidak mengubah feature flag atau transport default.

History list/detail untuk sesi `openai-webrtc` berstatus `completed`
memproyeksikan field `feedback` secara deterministik dari `voice_assessment`
tervalidasi ketika kolom legacy `feedback` kosong. Nilai feedback yang sudah
dipersist tetap menang. Ini membuat hasil worker WebRTC—yang
menyimpan assessment lewat RPC service-role—terlihat setara pada ReviewModal
tanpa memberi browser authority menulis scoring.

## Directory Structure

Struktur folder monorepo:

```text
├── apps/
│   ├── web/                    # Frontend Vite + React + TanStack Router
│   │   ├── src/
│   │   │   ├── routes/         # Page components per module (37 routes, all React.lazy())
│   │   │   ├── components/     # Shared UI components (Layout, Sidebar, dll)
│   │   │   ├── hooks/          # Custom React hooks
│   │   │   ├── lib/            # Utilities, API client (Hono RPC), config
│   │   │   └── router.tsx      # Centralized TanStack Router v1 route definitions
│   │   ├── index.html          # Entry point dengan resource hints
│   │   └── vite.config.ts      # Vite config dengan code splitting
│   ├── api/                    # Backend Hono API server
│   │   ├── src/
│   │   │   ├── routes/         # Hono route handlers — decomposed per module:
│   │   │   │   ├── sidak.ts    #   barrel (import + route registration 7 sub-modules)
│   │   │   │   ├── sidak/      #   sub-modules: core, dashboard, forecast, temuan, rule-versions, reports, simulations
│   │   │   │   ├── telefun.ts  #   barrel (import + route registration 4 sub-modules)
│   │   │   │   ├── telefun/    #   sub-modules: sessions, recordings, settings, annotations
│   │   │   │   ├── ketik.ts    #   KETIK endpoints
│   │   │   │   ├── pdkt.ts     #   barrel (re-export from ./pdkt/index)
│   │   │   │   ├── pdkt/       #   sub-modules: index, simulation, mailbox, history, settings, route-utils
│   │   │   │   ├── ai.ts       #   AI monitoring endpoints
│   │   │   │   ├── profiler.ts #   Profiler endpoints
│   │   │   │   └── admin.ts    #   Admin endpoints
│   │   │   ├── services/       # Business logic — decomposed per module:
│   │   │   │   ├── sidak-service.ts   # barrel (14+ sub-modules: shared-constants, access-scope,
│   │   │   │   │                   #   period-indicator, temuan-service, agent-directory,
│   │   │   │   │                   #   rule-versions, service-trends, dashboard-*, report-*,
│   │   │   │   │                   #   dashboard-forecast)
│   │   │   │   ├── sidak/            #   SIDAK sub-modules
│   │   │   │   ├── sidak-ranking-service.ts  #   Ranking extraction
│   │   │   │   ├── ketik-service.ts
│   │   │   │   ├── pdkt-service.ts  #   barrel (re-export 5 sub-modules + ai-json)
│   │   │   │   ├── pdkt/            #   PDKT sub-modules: catalog, session, evaluation,
│   │   │   │   │                   #   mailbox, shared-utils, image-generation, mailbox-session
│   │   │   │   ├── profiler-service.ts
│   │   │   │   ├── admin-service.ts
│   │   │   │   ├── monitoring-history-service.ts
│   │   │   │   └── activity-log-service.ts
│   │   │   ├── lib/            # AI models, scoring, usage logging, Supabase clients,
│   │   │   │                   #   math-utils, telefun-communication-profile
│   │   │   ├── middleware/      # auth, role, rate-limit middleware
│   │   │   └── index.ts        # Hono app entry point + AppType export
│   │   └── vitest.config.ts    # API test config
│   └── telefun/                # Gemini Live WebSocket proxy plus historical cleanup compatibility
│       ├── src/                # Server, auth, usage, env handling
│       └── src/realtime-webrtc/ # Owner-bound historical encrypted-reference cleanup modules
├── packages/
│   └── types/                  # Shared Zod schemas & TypeScript interfaces
│       └── src/                # 8 domain files + barrel index.ts (common, sidak, ketik, pdkt, telefun, ai, profiler, admin)
├── reference-repo/             # Sumber referensi logic dari codebase lama (Next.js)
│   ├── app/                    # Next.js App Router (referensi saja)
│   └── docs/                   # Dokumentasi legacy (referensi)
├── supabase/
│   └── migrations/             # DB schemas (000 profiles, 001 SIDAK, 002 KETIK/PDKT/AI, 003 Telefun, 004 Admin, 005 carbon copy, 006 user settings, 007 report archives, 008 profile admin policies, 009 storage RLS, 010 activity_logs index)
├── docs/                       # Dokumentasi teknis sistem
│   ├── rebuild-logs/           # Per-phase completion logs (phase-1 onward, including current profiler fixes)
│   └── superpowers/            # Plans dan specs dari superpowers skills
├── opencode.json               # Project-level opencode config dengan context7 MCP
├── AGENTS.md                   # Panduan development untuk AI agents
└── package.json                # Root package.json (pnpm workspace + Turborepo)
```

## Data Flow Pattern

Proyek ini mengutamakan pola **Centralized Service Layer** di backend:

- Logic database tidak diletakkan langsung di dalam komponen UI frontend.
- Semua query kompleks berada di `apps/api/src/services/` (contoh: `sidak-service.ts` — barrel dari 13 sub-modules, `profiler-service.ts`).
- Route handlers didekomposisi per modul: sub-modul di `apps/api/src/routes/sidak/` (7 file), `apps/api/src/routes/telefun/` (4 file), dan `apps/api/src/routes/pdkt/` (6 file), dengan barrel file `sidak.ts`/`telefun.ts`/`pdkt.ts` sebagai entry point.
- Frontend mengonsumsi API via Hono RPC client (`hc<AppType>`) untuk full type-safety.
- Hybrid Client Pattern untuk Supabase:
  - Default: Gunakan User JWT untuk menghormati RLS.
  - Admin Client (Service Role): Hanya di backend untuk AI logging, background jobs, dan heavy reports.
- Monitoring lintas akun dan usage billing menggunakan server-side access via admin client, bukan direct browser read terhadap tabel sensitif.
- History simulasi KETIK/PDKT menggunakan tabel modul masing-masing sebagai sumber utama.
- PDKT memisahkan mailbox read path menjadi list ringan dan detail lengkap. List memilih kolom scalar saja dan mengembalikan `PdktMailboxListItem`; empat kolom snapshot JSON yang dapat membawa base64 tidak diambil. Detail per-id mengembalikan `PdktMailboxItem` lengkap secara lazy setelah item dipilih. Browser tidak membaca tabel secara langsung: kedua read tetap melewati Hono API memakai user JWT agar RLS berlaku.
- Module settings (KETIK, PDKT, Telefun) disimpan namespaced di `user_settings.settings.<module>` agar tidak saling timpa. Setiap modul wajib membaca existing settings sebelum menulis. Landing dan workspace PDKT meneruskan serta menyinkronkan revision `x-settings-version` agar reuse data awal tidak melemahkan optimistic concurrency.
- **KETIK assignment**: `routes/ketik-assignments.ts` → `services/ketik/configuration-assignments.ts` memisahkan sumber trainer dari salinan training pribadi penerima. Sumber aktif/salinan aktif tetap pada namespace `user_settings` masing-masing akun; tabel `ketik_configuration_assignments` hanya snapshot provenance. Backend mengotorisasi mutasi lintas akun dan memakai satu RPC service-role-only untuk copy + publikasi snapshot dengan tiga version checks. Identitas/template trainer tidak disalin. UI Penugasan trainer/admin memakai kontrak yang sama; agen/leader tanpa assignment tidak dapat memulai sesi.
- **KETIK sessions**: `routes/ketik-sessions.ts` → `services/ketik/server-sessions.ts` mengambil snapshot settings/subjek di backend. RPC service-role-only menjaga ownership, expiry, idempotensi dan fencing tanpa transaksi panjang selama provider. Append pesan agen dan pemicu balasan dipisah: `/sessions/:id/messages` langsung mempersist teks berdasarkan `agent_version`, sedangkan `/sessions/:id/respond` memakai response lease setelah quiet/read window. Append tetap berjalan saat provider aktif. Jika konteks agen berubah, hasil pertama dibuang dan provider dipanggil ulang maksimal sekali; perubahan kedua men-terminalkan request sebagai superseded tanpa publish, lalu browser menjadwalkan request baru. Semua panggilan provider, termasuk hasil yang dibuang, tetap melewati usage logging. Setelah waktu habis, klaim `/respond` berikutnya menjadi satu pesan pamit konsumen (alasan mengakhiri chat, atau tanpa pesan bila sudah pamit) dan publikasi apa pun sesudah expiry menandai `consumer_closed`; agen tetap boleh append pesan penutup sampai finalisasi, tetapi tidak ada balasan AI lagi. Transkrip aktif berada di `ketik_sessions`; finalisasi atomik memindahkannya ke `ketik_history` dan mengosongkan messages operasional. URL `?sesi=<id>&tahap=chat` dapat di-resume; sesi aktif yang sudah expired dan konsumennya belum menutup chat tetap memproyeksikan `awaitingResponse` serta `pendingResponse` processing/failed untuk pesan pamit, meskipun pesan terakhir berasal dari konsumen. Resume memulihkan request yang sama; pamit gagal tetap memerlukan retry eksplisit. Sesi ended/discarded tidak memproyeksikan balasan tertunda. Endpoint `/turns` lama hanya kompatibilitas, dan POST generate/history lama selalu 410. Review manual memakai antrean/worker persisten; legacy diberi penanda dari provenance database.
- **KETIK backend chat lifecycle**: migration `20261116160000_ketik_session_status_transitions.sql` memusatkan UPDATE status sesi/legacy-turn/response pada `transition_ketik_session_status` (event tertutup, SECURITY INVOKER/service-role-only). Migration `20261116180000_ketik_consumer_close_transition.sql` memusatkan perubahan `consumer_closed` melalui event `consumer_close`, yang hanya memindahkannya dari `false` ke `true` sekali. Setiap status UPDATE memakai expected state/status; owner-bound session lock, lease fencing, retry konteks satu kali dan terminal replay dipertahankan. INSERT hanya inisialisasi. RPC claim/publish/settle/fail/finish mendelegasikan transisi tanpa mengubah kontrak HTTP; cleanup `/turns` lama memakai `fail_ketik_session_turn`, bukan UPDATE tabel dari TypeScript. Kegagalan cleanup tidak menutupi error provider. History/transkrip/status tetap satu transaksi. Migrasi harus mendahului API baru; rollback DB dilakukan setelah API lama dipulihkan dan writes dihentikan. Ini tidak mencakup lifecycle worker review. Rincian graph/rollback di `docs/database.md`.
- **KETIK client lifecycle**: alur halaman (home/pilih peserta/start/resume/chat/finish/telaah), chat, dan review memakai reducer dengan status union serta transisi bernama terpusat (`sessionLifecycle.ts`, `chatLifecycle.ts`, `reviewLifecycle.ts`). Append dan response adalah region independen karena pesan agen tetap boleh disimpan ketika AI berjalan/reply sedang ditampilkan bertahap. Reducer chat juga menyimpan turn legacy tertunda; append ditahan selama turn legacy belum selesai, tanpa menahan append untuk response modern. Loading/typing/error/retry diturunkan dari status, bukan flag lifecycle terpisah. Snapshot reducer sinkron hanya dipakai untuk guard scheduler/reentrancy sebelum render React. Resume response gagal tidak memicu AI otomatis; retry mempertahankan request ID, sementara kegagalan polling memerlukan retry baca status, bukan request AI baru. Gagal finalisasi mempertahankan chat; run fencing review mengabaikan respons sesi lama. Status read di dalam run yang sama dipagari watermark read terakhir yang berhasil diterapkan (termasuk detail load): respons yang lebih lama dari read yang sudah diterapkan dibuang, sehingga tidak bisa menurunkan hasil yang sudah dipublikasikan; read yang gagal hanya melaporkan kesehatan polling dan tidak menggantikan read sebelumnya, sehingga tidak membuang hasil yang sedang dimuat. Penugasan memakai `assignmentLifecycle.ts` untuk load sumber → cek penerima → siap/simpan/sukses/gagal, dengan snapshot versi terikat penerima dan reload konflik eksplisit. Pemuatan replay/penghapusan riwayat serta ekspor CSV memakai `historyActionLifecycle.ts`; hasil terlambat dipagari request/generation dan pergantian akun membatalkan operasi UI lama. Pemutaran replay memakai `replayLifecycle.ts` (`closed/paused/playing/ended`), menghentikan timer saat ditutup, dan menampilkan 0/0 tanpa kontrol aktif untuk transkrip kosong. Alur async pendukung pemakaian AI (`useKetikUsageDelta.ts`: idle/capturing/tracking/polling/ready/unavailable) juga memakai status union/reducer, bukan pengecualian boolean busy. Baseline/result pemakaian terikat akun/sesi/request; hasil lama tidak menimpa sesi baru, dan start yang ditolak mempertahankan hasil sesi terakhir. Angka tetap estimasi selisih ringkasan bulanan memakai helper lama, bukan ledger biaya per sesi. "Unduh PDF" telaah (KETIK, PDKT, Telefun) mencetak halaman telaah itu sendiri lewat dialog cetak peramban (`src/lib/printReviewPage.ts` + `@media print` di `index.css`), sehingga PDF sama dengan tampilan aplikasi; Telefun menunggu catatan trainer termuat lewat reducer `idle/preparing` sebelum mencetak. State form/filter, dialog sederhana, dan clock tetap state lokal biasa.
- **KETIK history**: `routes/ketik-history.ts` → `services/ketik/history-read.ts` memisahkan daftar tanpa messages (cursor `(date DESC,id DESC)`, limit 1–100, q/status server-side), detail terotorisasi/transkrip/perbandingan skor, dan summary backend (count bulan WIB/processing serta lima reviewed). RPC baca `ketik_history_page` SECURITY INVOKER hanya dapat dieksekusi service_role, owner berasal dari JWT middleware. Error DB tidak menjadi daftar kosong. Browser memakai pagination berurutan; CSV mengambil seluruh hasil filter dalam halaman 100 (maksimum 10.000 sesi/100 request), gagal tanpa unduhan parsial. Detail/deep-link tidak bergantung halaman pertama. Export lintas request bukan snapshot transaksi.
- **KETIK historical attachments**: detail history menambahkan `attachments` (index marker asli, src, alt) lewat `history-attachments.ts`. Sesudah otorisasi `read_ketik_review`, backend mengambil snapshot sesi ended dengan history_id dan owner kanonik yang sama; hanya indeks gambar pada pesan konsumen/sistem tersimpan yang diproyeksikan. Marker yang diketik agen tidak membuka gambar yang belum dikirim. List/summary tetap tanpa lampiran/snapshot, script dan gambar yang belum dikirim tidak dikembalikan. Sumber hanya http(s), path root lokal, atau raster image data URL; tidak ada fetch file eksternal di backend. Legacy tanpa snapshot mengembalikan array kosong; kegagalan query tetap error detail. Tidak ada migrasi atau pembacaan pengaturan terkini untuk merekonstruksi riwayat.
- **KETIK review durable**: `routes/ketik-reviews.ts` hanya enqueue manual (202 untuk queued/processing), tidak memanggil AI. RPC backend-only mengunci history lalu job untuk enqueue/claim/publish, memakai token lease per claim, tiga attempt maksimum, dan publikasi review/typos/skor/job atomik. Rerun mempertahankan hasil lama sampai pengganti berhasil; status polling read-only dan tidak memalsukan timeout. `workers/ketik-review-worker-runtime.ts` adalah worker opt-in serial dengan satu status union host (`idle/running/stopping/stopped/faulted`) dan transisi fase kerja terpusat, termasuk `release_timed_out`. Outcome shutdown disimpan di state dan hanya timeout claim yang aktif saat stop yang menandai deferred recovery. Transisi ilegal men-terminalkan host sebagai `faulted`, menghentikan admission dan menurunkan health; rejection loop ditangani agar proses API embedded tetap hidup, sedangkan shutdown melaporkan deferred recovery dengan lease expiry sebagai pemulihan. Deadline/shutdown memakai satu bounded release (maksimum `min(shutdownMs, 20000)` ms); deadline release timeout menurunkan health sampai poll sukses berikutnya dan tidak menghalangi claim job berikutnya. Saat deadline habis atau shutdown melepas claim, worker membatalkan request provider, melepas claim, lalu menunggu penyelesaian pemrosesan dengan batas waktu; hasil attempt yang dibatalkan tidak dipublikasikan maupun dihitung sebagai gagal. Pembatalan provider hanya di sisi client: request yang sudah berjalan tetap dapat ditagihkan, tetapi fallback dan retry setelah pembatalan tidak dimulai. RPC/provider terlambat tetap dipagari token/expiry. Worker ini berjalan **di dalam proses API** lewat `api-runtime.ts` bila `KETIK_REVIEW_WORKER_ENABLED=true`, seperti worker scoring Telefun, dengan backoff saat idle dan wake enqueue hanya dalam proses yang sama; `workers/ketik-review-worker-entrypoint.ts` tetap tersedia sebagai host standalone cadangan dengan health loopback. Daftar/summary history tetap self; detail sesi, review dan status memakai owner/admin atau trainer yang mengelola assignment penerima. RPC baca memotret hasil/score/job dalam satu statement. Token lease tidak diberi SELECT ke JWT pengguna. Aktivasi/rollback di `docs/deployment.md`, tanpa aktivasi remote otomatis.
- **SIDAK Simulation History**: Agent detail reads canonical KETIK/PDKT/Telefun history through `apps/api/src/routes/sidak/simulations.ts`. The service filters exact participant attribution, resolves leader service scope before reading history, and loads transcript/review only for the detail request. Monitoring detail panels are reused as renderers through preloaded review data.
- **SIDAK reference data cache**: API processes cache global periods, active indicators, published rule versions, rule-indicator snapshots, and service weights for 60 seconds. API writes invalidate the affected local cache; write guards and temuan validation read fresh. Railway and Coolify have separate caches, so writes on one instance can remain unseen on the other for up to the TTL. The same limit applies to out-of-process writes including migrations, seeds, `scripts/database-parity/*`, the dashboard SQL editor, and direct calls to `publish_sidak_rule_version` outside the API. User-JWT TNA and EFEK reference queries remain uncached.
- **SIDAK temuan row cache** (`services/sidak/temuan-row-cache.ts`): one year of `qa_temuan` rows (every service, peserta, and phantom row; no long text) is cached per instance and shared by the dashboard (`getDashboardData`, so also ranking and forecast), the dashboard trend (`fetchPaginatedTrendData` with a year), and the agent directory. Each cached year stores the version read before its row scan; `SIDAK_TEMUAN_VERSION_CHECK_MS` defaults to 10 seconds and bounds how long an unchanged version is trusted. Out-of-process and other-instance writes (Railway ↔ Coolify) become visible to dashboard/trend reads on the first version check after the write, rather than waiting for the former 60-second row TTL. A year above 150,000 rows is not cached. Each caller applies its own scope, service, period, folder, phantom, and exclusion filters in memory; access scope is never part of the key or value. Reads without a year and single-agent dashboard reads (`peserta_id`, e.g. quickview) remain uncached. The dashboard's `profiler_peserta` columns and the unscoped scored directory in `getAgentDirectorySummary` (used by `GET /sidak/agents` and Home "agents below target") retain their separate 60-second caches; scope and folder/jabatan exclusion are applied per request. For `GET /sidak/agents?month=latest` or `month=1…12`, the cache keeps compact score summaries per agent, period and service. The API selects the shared month and counts audit presence after applying scope and exclusions. Monthly scores use the effective period rule snapshot with the legacy fallback. Requests without `month` retain the latest-score-per-agent projection. API writes to `qa_temuan` (batch, perfect-score session, update, delete) and `profiler_peserta` (create, update, delete, bulk/copy, move, folder rename/delete/duplicate) still invalidate the affected local caches immediately. Version-check failure triggers one full scan for that request and does not cache the result. See `app_internal.qa_temuan_year_versions` and `get_qa_temuan_year_version()` in `docs/database.md`.
- **SIDAK Dashboard Performance**: Endpoint dashboard utama menghitung ringkasan secara real-time dari data temuan mentah via scoring engine aplikasi. Materialized view (`mv_qa_period_summary`) dan tabel cache/summary (`qa_dashboard_period_summary`) dipelihara terpisah untuk kompatibilitas database, workflows backfill, dan offline analytics, namun tidak digunakan pada read-path dashboard utama.
- **SIDAK Dashboard Forecast**: Prediksi dashboard menggunakan batch forecast persistence dengan SHA-256 fingerprinting. 3-state lifecycle (`missing`/`fresh`/`stale`) dengan visual attention effects. Angka menggunakan regresi linear deterministik, narasi menggunakan Gemini 3.8 Flash (`SIDAK_FORECAST_MODEL`). Snapshot disimpan di tabel `sidak_dashboard_forecast_snapshots` dengan akses terbatas ke `service_role` saja. `cacheOnly` lookup di mount page — Gemini hanya dipanggil saat user klik "Perbarui Prediksi".
- **Beranda "Perlu perhatian"** (`GET /api/v1/home/attention`, `routes/home.ts` → `services/home/attention.ts`): agregat ringan untuk Beranda staff. Tiap sumber hanya dijalankan bila capability peran mengizinkan dan memakai ulang fungsi halaman asalnya — permintaan akses leader dari sumber `/admin/leader-requests/pending` (`admin.leaderAccess`), agen di bawah target 95 dari `getAgentDirectorySummary` dengan scope yang sama seperti direktori agen (`sidak.read`, leader terbatas pada timnya), periode QA bulan berjalan WIB yang belum dibuat (`sidak.config.manage`), dan satu peserta dengan ulang tahun terdekat dari `getUpcomingBirthdays(1)` yang sama dengan `/profiler/peserta/upcoming-birthdays` (`participants.readAll`, jadi hanya admin/trainer; item `upcoming_birthday` dengan `birthday { pesertaId, nama, tglLahir, batchName, daysUntil, age }`, "hari ini" dalam WIB, selalu dikirim selama ada peserta bertanggal lahir). Sumber dijalankan dengan `Promise.allSettled`; item berhitungan 0 tidak dikirim, dan sumber yang gagal hanya menghilangkan itemnya dengan `partial: true`. Kontrak di `packages/types/src/home.ts`; item `agents_below_target` menyertakan `worstAgents` opsional (maksimal tiga `{ agentId, nama, score }`, urut skor naik lalu nama) dari direktori yang **sudah** dibatasi scope pemanggil. Tidak ada query di luar fungsi sumber asalnya dan tidak ada panggilan AI.
- **Soft-delete Exclusion**: Semua query SIDAK (dashboard, agents, data reports) otomatis mengecualikan peserta yang terhubung ke profile soft-deleted/inactive, dengan opsi `show_archived=true` untuk override. Riwayat simulasi memakai atribusi sesi exact dan tidak memakai fallback legacy.

## AI Integration Pattern

- Integrasi AI dipusatkan di backend service wrapper (`apps/api/src/lib/gemini.ts`, `apps/api/src/lib/openai.ts`).
- Pemilihan model mengikuti canonical mapping. Telefun realtime registry aktif berisi tiga Gemini Live model; historical GPT realtime metadata is separate read-only compatibility and never derived from env or used for admission. Direct text IDs (`gpt-5.6-luna`, `gpt-5.4-mini`) remain in the legacy metadata registry but are no longer selectable. KETIK and PDKT users can only pick `KETIK_PDKT_MODEL_IDS` (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`); `coerceKetikPdktModelId` in `packages/types` maps any other saved or requested choice to Flash-Lite when it was a Flash-Lite model and to `gemini-3.8-flash` otherwise. Sessions created before the change keep the model stored in their snapshot; KETIK chat and PDKT text calls coerce retired selections at the provider boundary without rewriting that snapshot.
- Semua AI calls wajib dicatat (logged) dari backend ke tabel `ai_usage_logs` via `logAiUsage()`.
- `logAiUsage()` sekarang menerima parameter `status` (`'success'` | `'failed'` | `'timeout'`) dan `errorMessage`. Jika gagal/timeout, token di-set ke 0 dan error message dicatat.
- `resolveModelProvider()` mencari provider via `MODEL_REGISTRY` lookup. Provider aktif hanya `gemini` dan `openai`.
- OpenAI direct memakai Responses API wrapper (`POST /v1/responses`) dengan `instructions`, `input`, `text.format`, dan usage token counters.
- Gemini tetap memakai retry/fallback jika `developer instruction not enabled`.
- KETIK review memakai kebijakan primary/fallback yang di-resolve sekali saat claim. Bawaan primary `gemini-3.8-flash`, satu fallback `gemini-3.5-flash-lite`; keduanya Gemini, sehingga outage provider menyeluruh tidak dipulihkan oleh fallback.
- PDKT image generation hanya memakai jalur Gemini-native; tidak ada fallback OpenRouter/DeepSeek untuk lampiran gambar.
- KETIK memisahkan prompt policy dari orkestrasi provider: `prompt-policy.ts` menyerialisasi scenario/history sebagai escaped JSON data blocks, sedangkan `review-policy.ts` mendefinisikan prompt dan normalisasi lima dimensi review. Field konfigurasi atau chat tidak boleh diinterpolasi sebagai instruksi mentah.
- Sapaan konsumen KETIK dan Telefun membaca nama perkenalan agen dari percakapan aktual. Nama yang belum diketahui atau ambigu menggunakan “Kak” atau tanpa sapaan; nama bukan kepastian gender. Koreksi eksplisit agen mengalahkan perkiraan sebelumnya. Nama konsumen/contoh skrip dan suara bukan acuan pasti gender agen.
- **PDKT score explanations**: `edu.dimensionExplanations` is an optional map of five evaluation dimensions to `{reason, quote}`. `buildPdktEdu` retains only bounded, nonempty reasons with quotes found in the agent reply; existing private-reference redaction also covers this nested field. Telaah shows explanations and advice at all scores, distinguishes advice from evidence, and discloses missing explanations for old/incomplete results. The synchronous evaluate endpoint projects `edu` too. Scores and recipient-conflict caps remain unchanged; general recipient advice follows reply intent. Quote presence does not establish semantic correctness of an AI diagnosis.
- **Telefun review navigation and grouping**: Telaah groups concrete agent notes by `good`/`fix` verdict independently of voice scores. All voice aspects, existing feedback and drills appear under Penjelasan skor, accessible from aspect labels. Legacy content review stays explicitly unavailable. Every transcript marker activation can refocus the same note after returning to the transcript; scrolling respects reduced motion.
- **KETIK score explanations**: `review-policy.ts` meminta diagnosis indikator yang terpenuhi/terlewat dan kutipan `evidence` untuk lima aspek. Backend memeriksa kutipan/ID terhadap transkrip melalui `review-transcript.ts`, menyimpan `source=transcript` hanya bila bukti dan narasi lengkap tersedia; selain itu `source=general` dengan pemberitahuan alasan spesifik belum tersedia. Field opsional pada kontrak bersama menjaga review lama tetap terbaca; guidance lama tanpa provenance tidak dianggap terverifikasi oleh UI Telaah. Skor aspek tetap dari AI dan final tetap rata-rata lima aspek; pemeriksaan kutipan tidak membuktikan kebenaran penalaran AI atau kalibrasi numerik. Penyimpanan tetap JSONB `education`, tanpa migrasi. Strengths/weaknesses kosong tidak diisi klaim buatan.
- KETIK review baru menggunakan lima dimensi (`empathy`, `probing`, `resolution`, `typo`, `compliance`). `resolution_score` nullable menjaga backward compatibility; consumer wajib memperlakukan nilai null/absen sebagai review lama, bukan skor 0.
- Caller modul tidak boleh mengasumsikan bentuk response SDK/provider selalu stabil; ekstraksi `text` harus defensif.
- Usage AI dicatat server-side setelah request final (sukses maupun gagal). Setiap `request_id` unik — retry/fallback internal tidak menghasilkan row tambahan. Response tanpa metadata token tidak boleh menghasilkan usage log palsu.

## Environment & Runtime

### Frontend (`apps/web`) — prefix `VITE_`:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TELEFUN_WS_URL`

### Backend (`apps/api`) — variabel langsung:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY` (wajib untuk text generation direct via Responses API)
- `WFM_SCHEDULE_*` (server-only, lihat bagian Jadwal Shifting di bawah; **tidak boleh** ber-prefix `VITE_`)

### SIDAK — Jadwal Shifting (WFM Dash Pro, read-only)

Dua endpoint jadwal WFM, keduanya `admin`/`trainer` dan hanya-baca:

- `GET /api/v1/sidak/jadwal-shifting?date=YYYY-MM-DD` — satu hari, lengkap dengan `activities` dan `shiftPrev`. Dipakai format **Hari ini** (siapa masuk/libur + rincian jam). `activities` berasal dari kolom `wfm_schedules.activities`; nilai interval `LB` berarti Long Break dan slot bersebelahan digabung menjadi rentang 15 menit. Jam mulai/pulang memakai mapping kode shift H (07:45–16:50), S1 (06:00–15:00), S2 (08:00–17:00), S3 (13:00–22:00), atau S4 (22:00–07:00). Jika interval `LB` tidak ada, waktu istirahat ditampilkan sebagai `—`; kode shift yang tak terpetakan tidak diberi jam buatan. Format kalender bulanan tidak berubah.
- `GET /api/v1/sidak/jadwal-shifting/month?month=YYYY-MM` — satu bulan penuh (maksimal 31 hari per permintaan), proyeksi minimum `nama`, `tl`, `channel`, `shift`, `date` tanpa `activities`/`shiftPrev`. Dipakai format **Kalender**: matriks agen × hari di mana sel berisi kode shift apa adanya dari WFM (`H`, `S1`–`S4`, `TBCCI`, `CUTI`, `OFF`) dan rekap per agen dihitung di klien dari kode tersebut. Kodenya ditampilkan mentah, bukan dipetakan ke enum baru, supaya tidak ada kode yang hilang diam-diam. Tanpa `month`, backend memilih bulan berjalan pada `WFM_SCHEDULE_TIMEZONE`; bulan wajib beririsan dengan jendela `WFM_SCHEDULE_MAX_DATE_OFFSET_DAYS`.

**Batas trust adapter (`apps/api/src/services/sidak/wfm-schedule.ts`):**

- **Credential backend-only.** Adapter membaca `WFM_SCHEDULE_SUPABASE_URL`, `WFM_SCHEDULE_SUPABASE_KEY`, dan `WFM_SCHEDULE_API_ALLOWED_ORIGINS` dari `process.env`; ketiganya tidak boleh ber-prefix `VITE_`. URL harus cocok persis dengan exact-origin allowlist sebelum key dikirim lewat header HTTPS. Key tidak pernah masuk URL, query string, log, respons, browser, atau fixture.
- **Transport langsung dan read-only.** Backend hanya melakukan `GET /rest/v1/wfm_schedules`, membatasi query ke satu tanggal (`date=eq.`) atau satu bulan (`date=gte.` + `date=lte.`), kolom pada proyeksi minimum masing-masing jalur, dan `limit = maxRows + 1`. Redirect ditolak; tidak ada Apps Script `/exec`, `f.req`, login WFM, endpoint lain, pagination ke belakang, atau operasi tulis.
- **Otorisasi dan response allowlist.** Role `admin`/`trainer` harus lolos sebelum query; role lain ditolak tanpa menyentuh upstream. Browser hanya memanggil API Trainers dan menerima `JadwalShiftingResponse` (harian) atau `JadwalShiftingMonthResponse` (bulanan); NIK, identitas WFM, alasan aktivitas, swap, dan konfigurasi sistem tidak termasuk kontrak.
- **Kegagalan tidak pernah jadi "kosong".** Env hilang/invalid menghasilkan `WFM_NOT_CONFIGURED` (503); upstream 401/403 menjadi `WFM_UNAUTHORIZED` (502); network/timeout/HTTP upstream menjadi `WFM_UNAVAILABLE` (502); JSON/shape rusak menjadi `WFM_INVALID_RESPONSE` (502). Respons upstream mentah tidak diteruskan.
- **Log bebas rahasia.** Log kegagalan hanya mencatat kode, penanda konfigurasi, dan host yang direduksi. Tidak ada URL lengkap, query string, key, body upstream, atau baris jadwal.
- **Hak akses key masih gate produksi.** Gunakan key yang secara eksplisit disetujui pemilik untuk backend ini dengan akses baca minimum dan RLS/pembatasan yang sesuai. Jenis dan izin key yang tersedia belum terverifikasi; jangan memasang service-role key tanpa persetujuan serta review akses. Konfigurasi runtime kosong membuat adapter gagal tertutup.
- **Tanggal, bulan, dan timezone.** Parameter `date` divalidasi sebagai tanggal kalender asli dan `month` sebagai `YYYY-MM` dengan bulan 01–12; keduanya dibatasi oleh `WFM_SCHEDULE_MAX_DATE_OFFSET_DAYS` (bulan diuji terhadap irisan dengan jendela itu). `WFM_SCHEDULE_TIMEZONE` hanya diperlukan untuk nilai default ketika `date`/`month` tidak dikirim; zona yang dikonfirmasi adalah `Asia/Jakarta`. Label slot 15 menit diturunkan dari indeks tanpa konversi zona. `data.date`, `data.month`, `data.from`, dan `data.to` selalu nilai yang benar-benar di-query.
- **Batas baris.** Harian memakai `WFM_SCHEDULE_MAX_ROWS` (default 500), bulanan memakai `WFM_SCHEDULE_MAX_MONTH_ROWS` (default 3000). Keduanya menandai `truncated: true` saat terlampaui; pemotongan tidak pernah diam-diam.
- **Tidak ada persistensi.** Jadwal tidak disimpan di database Trainers, tidak di-cache, dan tidak ada operasi tulis atau pemanggilan AI.

**Status verifikasi.** Pada 29 September 2026, request REST langsung read-only dengan key yang tersimpan aman menghasilkan 78 baris untuk satu tanggal. Ini membuktikan endpoint REST dan key tersebut pernah dapat membaca tanggal uji, bukan otorisasi permanen atau izin seluruh histori. Adapter Node kini memakai jalur direct PostgREST, tetapi yang sudah diuji pada kode adalah E2E lokal dengan key sintetis dan stub loopback; belum ada smoke test live dari adapter/service runtime. Alur lama melalui `google.script.run` adalah bukti historis saja dan tidak dipakai adapter. Karena tipe/izin key, RLS, konfigurasi runtime, dan role smoke test belum diverifikasi pada environment target, production tetap **NO-GO**.

**Verifikasi production — 10 Oktober 2026.** Production kini **berjalan dan terverifikasi live untuk role `admin` dan `trainer`**:

- Keempat env `WFM_SCHEDULE_*` ada pada service API Railway; origin cocok dengan allowlist; timezone `Asia/Jakarta`. Key bertipe publishable (`sb_publishable_…`), bukan service-role.
- Tanpa token, endpoint menjawab `401`.
- Sebagai admin di `https://trainers-superapp.vercel.app/sidak/jadwal-shifting`, format **Hari ini** menampilkan "78 jadwal pada 2026-10-10" dan format **Kalender** (Oktober 2026) menampilkan matriks shift tanpa pesan error. Log Railway: `GET /api/v1/sidak/jadwal-shifting` `200` dan `GET .../month` `200`, tanpa baris `WFM_*` di jendela itu.
- Angka 78 sama dengan hitungan count-only langsung ke `wfm_schedules` untuk tanggal yang sama, jadi adapter membaca WFM, bukan data cadangan.

- Pada hari yang sama, akun ber-role trainer (dikonfirmasi Fajar) membuka format **Hari ini** dan melihat data jadwal. Log Railway mencatat `GET /api/v1/sidak/jadwal-shifting` `200` dari sesi yang berbeda dengan sesi admin.

Yang belum terbukti live: penolakan `leader`/`agent` (masih dibuktikan oleh E2E lokal saja). **Temuan terbuka (milik pemilik WFM):** RLS `wfm_schedules` mengizinkan pembacaan dengan key publishable, sehingga siapa pun yang memegang key itu dapat membaca jadwal; ini kebijakan di project WFM, bukan di Trainers SuperApp.

Penempatan env dan gate rilis ada di [`.env.example`](../.env.example) serta [`docs/deployment.md`](deployment.md#sidak--jadwal-shifting-wfm-dash-pro).

### Telefun Server (`apps/telefun`) — variabel langsung:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY` (direct text operations live in API; optional server-only historical cleanup credential is not an enablement flag)
- `TELEFUN_OPENAI_ENABLED` (retired/no-op; permanently disabled)
- `TELEFUN_OPENAI_WEBRTC_POC_ENABLED` (retired/no-op; POST and capability permanently unavailable)
- `TELEFUN_OPENAI_WEBRTC_ALLOWED_USER_IDS` (retired/no-op; historical cleanup does not use rollout membership)
- `TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS` (retired/no-op; historical IDs are read/cleanup compatibility only)
- `TELEFUN_OPENAI_WEBRTC_PROVIDER_TIMEOUT_MS` (retired/no-op; no upstream start)
- `TELEFUN_OPENAI_WEBRTC_SIDEBAND_TIMEOUT_MS` (retired/no-op; no sideband start)
- `TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY` (optional server-only historical cleanup reference; never enablement)
- `TELEFUN_OPENAI_WEBRTC_LEASE_TTL_MS`, `TELEFUN_OPENAI_WEBRTC_LEASE_HEARTBEAT_MS` (historical cleanup-data compatibility only; never admission)
- `TELEFUN_OPENAI_WEBRTC_MAX_USER_SESSIONS`, `TELEFUN_OPENAI_WEBRTC_MAX_PROVIDER_SESSIONS` (retired/no-op; no active provider session exists)
- `TELEFUN_OPENAI_WEBRTC_RATE_LIMIT_PER_MINUTE` (retired/no-op; never an admission limit)
- `ALLOWED_ORIGINS` (exact HTTPS allowlist in production; applies to historical DELETE cleanup)

### MCP / Tools:

- `CONTEXT7_API_KEY` — disimpan di `.env.local` untuk context7 MCP server.

File `.env` dan `.env.local` di root diabaikan oleh git, tapi isinya harus disinkronkan ke masing-masing apps jika diperlukan.

## Commands & Verification

```bash
# Install dependencies
pnpm install

# Development (menjalankan web, api, dan telefun secara paralel)
pnpm dev

# Build production
pnpm build

# Lint seluruh workspace
pnpm lint

# Test seluruh workspace (1056+ API + 500+ web tests)
pnpm test

# Test API only
pnpm --filter @trainers/api test

# Test Web only
pnpm --filter @trainers/web test

# Format code
pnpm format

# Telefun standalone
pnpm --filter @trainers/telefun dev
```

Catatan:

- Build tidak menerapkan migration Supabase. SQL di `supabase/migrations/` tetap harus dipush atau dieksekusi ke target Supabase.
- Artifact backup berada di `local-backups/` dan tidak boleh masuk git.

## Security Model

### API publik Kegiatan Trainers

`GET /api/public/kegiatan` adalah route non-`/v1` tanpa autentikasi untuk laman `/kegiatan`. Handler memakai Supabase anon client sehingga RLS hanya mengembalikan item `trainer_activities` yang terbit; metadata actor dan status publikasi tidak ikut dikirim. Route publik dibatasi middleware rate limit `/public/*`. Mutasi tetap melalui `/api/v1/kegiatan` dengan capability `kegiatan.manage`, JWT pengguna, dan RLS.

Keamanan aplikasi dijaga di beberapa sisi:

1. **Frontend Route Guards**: TanStack Router dengan lazy loading dan auth checks di komponen Layout.
2. **Backend Middleware**: Hono middleware chain — `authMiddleware` (JWT validation, global via app.ts) + `requireRole()` (per-route) applied to 48+ endpoints across Profiler, PDKT, AI monitoring, KETIK, SIDAK, and Admin. Duplicate authMiddleware removed from all 7 sub-routers.
3. **Database RLS**: Filter data di tingkat PostgreSQL sehingga user hanya bisa melihat/mengubah data sesuai hak akses mereka. Semua 32 tabel RLS-enabled. Policy gaps closed: write_trainer for dashboard summary tables, admin profiles policies (migration 008).
4. **Admin Server Boundary**: Service role hanya dipakai di backend (Hono) untuk operasi yang membutuhkan akses lintas akun.
5. **Hono RPC Type Safety**: `hc<AppType>` memastikan frontend tidak bisa mengirim payload yang tidak sesuai dengan validasi Zod di backend.
6. **Fungsi di schema yang diekspos**: kontrol akses fungsi Postgres ada di dalam body fungsi, bukan di GRANT/REVOKE (lihat di bawah).
7. **Rate limit API**: rate limit umum API (`apps/api/src/middleware/rateLimit.ts`) punya dua lapis, masing-masing 200 request/menit. Lapis pertama (`rateLimitMiddleware`, sebelum auth, di `/api/v1/*` dan `/api/public/*`) dihitung per IP; request yang lolos `authMiddleware` mengembalikan jatah IP-nya, jadi bucket IP hanya terisi request tanpa login (tanpa token, token salah, akun diblokir, atau route publik). Lapis kedua (`userRateLimitMiddleware`, sesudah auth di `/api/v1/*`) dihitung per user id hasil verifikasi token oleh Supabase Auth, bukan dari header, sehingga banyak trainer di balik satu IP kantor tidak lagi berbagi satu jatah. IP klien memakai hop **paling kanan** `X-Forwarded-For`, yaitu alamat yang ditambahkan edge proxy; hop di kirinya bisa diisi pemanggil sehingga tidak dipakai (juga untuk fallback IP limiter AI). Penyimpanannya in-memory per proses; menjalankan API lebih dari satu replica butuh store bersama.

### Kontrak: fungsi di schema yang diekspos (`public`, `graphql_public`)

Di Supabase Postgres 17.6.1.x, memanggil fungsi yang EXECUTE-nya di-revoke dari role pemanggil bisa membuat backend Postgres crash (signal 11), bukan mengembalikan error izin (upstream supabase/postgres#2377, #2495, supabase/supabase#50900). Production (17.6.1.121) dianggap mungkin terdampak. Latar belakang dan bukti: `plans/markdown/postgres-revoked-execute-crash-mitigation.md` beserta laporan T0–T4.

- **Jangan pernah** `REVOKE EXECUTE` dari `anon` atau `authenticated` pada fungsi non-trigger di `public`/`graphql_public`. Default privileges Supabase sudah memberi EXECUTE ke keduanya; biarkan.
- **Fungsi khusus service-role**: `SECURITY DEFINER`, owner `postgres`, `SET search_path = ''`, dan statement pertama setelah `BEGIN` adalah `PERFORM app_internal.assert_service_role();`. Guard membaca `request.jwt.claims ->> 'role'` dan menolak selain `service_role` dengan `42501 SERVICE_ROLE_REQUIRED` (HTTP 401 anon / 403 authenticated). `DECLARE` hanya boleh berisi inisialisasi konstan, karena inisialisasi dijalankan sebelum guard. Fungsi `LANGUAGE sql` atau `SECURITY INVOKER` harus dikonversi dulu ke plpgsql `SECURITY DEFINER`.
- **Publikasi aturan SIDAK**: backend memakai `publish_sidak_rule_version` dengan guard service-role untuk memvalidasi dan menerbitkan draft serta menggantikan versi sebelumnya dalam satu transaksi. Publikasi untuk layanan dan periode yang sama diserialkan. Terapkan migration `20261107181115_sidak_atomic_rule_publish.sql` sebelum memperbarui API; jika rollback, kembalikan API sebelum menghapus fungsi database. Perubahan database jarak jauh memerlukan izin tersendiri.
- **Fungsi untuk user login**: tolak `anon` di awal body (mis. `auth.uid() IS NULL` atau `auth.role() = 'anon'`) sebelum membaca atau menulis data; EXECUTE untuk `anon` tetap diberikan.
- **Fungsi tanpa pemanggil PostgREST**: pindahkan ke schema non-exposed `app_internal`. Schema ini tidak memberi `USAGE` ke `PUBLIC`/`anon`/`authenticated` dan **tidak boleh** ditambahkan ke `PGRST_DB_SCHEMAS`. Fungsi yang dipanggil backend lewat `supabase.rpc()` tetap harus di `public`, karena service-role juga lewat PostgREST. Yang sudah dipindah: `get_leader_approved_scope_items`, serta `consume_rate_limit` dan `get_service_trend_dashboard` (legacy khusus production, `20261103100000`; E2E `function-move-legacy-definer-api.spec.ts`).
- Guard tidak berlaku untuk sesi SQL langsung tanpa JWT claims (SQL editor, migration). Tidak ada cron atau koneksi `pg` langsung di runtime saat ini; kalau nanti ditambahkan, pemanggil itu harus membawa claims `service_role` atau memakai fungsi terpisah di `app_internal`.
- **pg_graphql**: setelah EXECUTE diberikan, fungsi yang di-guard bisa muncul sebagai field GraphQL di project yang mengaktifkan pg_graphql. Ini diterima karena guard ada di dalam body, sehingga jalur GraphQL mendapat `42501` yang sama.
- TNA memakai guard sendiri `tna_internal.assert_service_role()` dengan semantik yang sama.
- **`search_path` selalu di-pin**: setiap fungsi di `public` yang bukan milik extension memakai `SET search_path` (pilih `''` dengan nama ber-schema, atau path eksplisit dengan `pg_temp` terakhir), supaya nama tanpa schema tidak bisa dibayangi objek di path pemanggil (advisor lint 0011). Migration `20261103090000_pin_function_search_path.sql`; E2E `apps/web/e2e/function-search-path-api.spec.ts` (project `function-search-path-real-backend`) gagal jika ada fungsi `public` tanpa `search_path`.
- **Penegakan**: migration `20261008150001_restore_anon_execute_client_rpcs.sql` diakhiri self-check global yang gagal jika ada fungsi non-trigger di `public`/`graphql_public` tanpa EXECUTE untuk `anon`/`authenticated`. E2E `apps/web/e2e/exposed-function-guard-api.spec.ts` (project `db-guard-real-backend` di `playwright.api.config.ts`, hanya target loopback) memeriksa invariant yang sama, posisi guard, dan matriks penolakan.
- **Batas snapshot D5.1**: invariant global "tidak ada revoked exposed function" dibuat sebelum RPC backend-only yang ditambahkan sesudahnya (KETIK sesi/review/riwayat/assignment, backfill lampiran skenario, kuota/limit latihan, Riwayat monitoring, tautan akun profiler, end-all-logins, retirement scoring OpenAI Telefun, kegagalan permanen scoring Telefun, refresh ringkasan dashboard SIDAK, kebijakan model dan thinking level AI (Monitoring → Model), versi tahun `qa_temuan` SIDAK, dan pemakaian Periode QA SIDAK). RPC tersebut sengaja memakai ACL service_role-only dan tidak boleh diberi EXECUTE anon/authenticated untuk memenuhi precondition legacy. `exposed-function-guard-api.spec.ts` mencatat setiap signature tersebut secara persis di `SERVICE_ROLE_ONLY_BY_DESIGN`: fungsi revoked lain tetap menggagalkan D5.1, dan entri yang tidak lagi revoked dari anon+authenticated juga gagal. Test D5.9 di spec yang sama memanggil setiap entri lewat PostgREST sebagai anon (401) dan authenticated (JWT admin, 403) dan mewajibkan `42501` `permission denied for function …`, koneksi sentinel tetap hidup, dan jumlah baris tabel terkait tidak berubah; spec modul KETIK sesi, kuota latihan, antrean scoring Telefun, lockdown ringkasan dashboard SIDAK (`qa-dashboard-summary-lockdown-api.spec.ts`), dan cache baris temuan SIDAK (`sidak-temuan-row-cache-api.spec.ts`) juga menegaskan denial yang sama. Fungsi baru di `public` tetap harus memilih salah satu: masuk allowlist ini dengan alasan (dan otomatis tercakup D5.9), atau memakai pola guard di atas.
- Sejak migrasi atribusi pembalas PDKT (`20261023090000`), wrapper Group B `submit_pdkt_mailbox_reply` dan `submit_pdkt_mailbox_reply_with_outcome` mendelegasikan ke `submit_pdkt_mailbox_reply_with_subject`; anon tetap ditolak dengan pesan `Unauthorized`, tetapi kode errornya `42501` (HTTP 401), bukan `P0001`.
- Rollback `supabase/rollbacks/rollback_20261008150000_*.sql` dan `rollback_20261008150001_*.sql` mengembalikan eksposur crash; hanya dipakai dengan persetujuan Fajar.

## AI Model Policy per Task & Fallback

Kebijakan penentuan model AI untuk tugas sistem (`ketik_review`, `ketik_review_fallback`, `telefun_assessment`, `sidak_forecast`, `default_text`) diatur secara terpusat:

- **Registry & Capabilities**: Didikte oleh `packages/types/src/ai-model-policy.ts` dan `ai-models.ts`. `SELECTABLE_MODEL_IDS` diturunkan dari pilihan KETIK/PDKT, Telefun Live, dan image generation; penambahan metadata legacy ke `TEXT_MODELS` tidak otomatis mengaktifkan model. Daftar `/ai/models`, pilihan kebijakan, dan harga aktif memakai allowlist yang sama. Setiap tugas tetap menyaring kapabilitas/provider dan menolak model realtime Live untuk tugas GenerateContent.
- **Harga aktif vs historis**: Model dalam allowlist memiliki `editable: true` di `/monitoring/pricing`. Baris database di luar allowlist tetap tersedia sebagai `historical: true`, `editable: false`; PUT ditolak. Tidak ada penghapusan harga atau perhitungan ulang log lama.
- **Penyimpanan Kebijakan**: Tabel `ai_model_policy` (backend-only, RLS enabled, no public access) dan audit log `ai_model_policy_audit`.
- **Primary & Fallback**:
  - Primary path: Resolver `resolveTaskModel(task)` membaca kebijakan dari database dengan local cache 60s (`createTtlCache`).
  - Bounded fallback: Jika database kosong, gagal dibaca, atau model yang tersimpan tidak lagi eligible, sistem otomatis menggunakan konstanta kode bawaan (`codeDefault`) tanpa melempar error ke pengguna.
  - Untuk proses berdurasi panjang (mis. KETIK review atau Telefun scoring), model di-resolve tepat satu kali di awal proses kerja (tidak berganti di tengah jalan).
- **Manajemen UI**: Admin dan Trainer dapat mengatur model per tugas secara dinamis melalui tab **Monitoring → Model** (`/monitoring/model`) tanpa deploy ulang kode. Model yang belum memiliki pricing aktif dicegah untuk dipilih agar menghindari logging biaya nol.
- **Urutan pilihan di UI**: KETIK, PDKT, Telefun, dan Monitoring menampilkan model dari yang paling baru tersedia di aplikasi. Saat mengaktifkan model baru, tambahkan ID-nya sesuai urutan tersebut di `packages/types/src/ai-models.ts`. Opsi yang belum tercatat di urutan itu tampil di akhir.

AI model policy constraints: SIDAK forecast and Telefun assessment accept Gemini models only,
matching their Gemini provider implementation. Pricing eligibility uses the same effective current/due-schedule
lookup as usage billing; a future schedule alone is insufficient. Reset and its audit record are atomic.
Telefun scoring carries one resolved model through transcription, assessment and follow-up coaching.
KETIK review claims derive their lease from resolved primary/fallback timeouts.

## Gemini Thinking Level Policy

Thinking level untuk Gemini GenerateContent diatur per use case di **Monitoring → Model**.
API memakai capability `monitoring.models.read` dan `monitoring.models.write`, sama dengan
kebijakan model: Admin dan Trainer boleh membaca serta mengubahnya; role lain ditolak.
Tabel `ai_thinking_policy` dan audit `ai_thinking_policy_audit` hanya dapat diakses backend
melalui `service_role`. RPC set/reset menulis kebijakan dan audit secara atomik.

Tanpa baris kebijakan, backend memakai default kode berikut. Nilai `null` yang disimpan
secara eksplisit berarti **Bawaan model** dan mengirim request tanpa `thinkingConfig`.
Reset menghapus override dan kembali ke default kode.

| Use case                | Default kode |
| ----------------------- | ------------ |
| `ketik_reply`           | `LOW`        |
| `ketik_review`          | Bawaan model |
| `pdkt_reply`            | `LOW`        |
| `pdkt_evaluation`       | Bawaan model |
| `telefun_transcription` | `LOW`        |
| `telefun_assessment`    | Bawaan model |
| `telefun_coaching`      | `MEDIUM`     |
| `sidak_forecast`        | `LOW`        |

`resolveAiThinkingLevel(scope, effectiveModelId)` memeriksa level yang telah diverifikasi
untuk model efektif pada setiap panggilan. Provider non-Gemini, model yang tidak dikenal,
model belum terverifikasi, atau pasangan model/level yang tidak didukung menerima request
tanpa `thinkingConfig`; level tidak pernah dipetakan ke nilai lain. Daftar verified levels
mengikuti [panduan thinking Gemini](https://aistudio.google.com/docs/thinking), dengan
batas proyek berikut:

| Model                    | Level yang dikirim                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `gemini-4-neon`          | `LOW`, `MEDIUM`, `HIGH` (panduan juga mencantumkan `xhigh`, belum didukung enum proyek) |
| `gemini-4-hydrogen`      | `LOW`, `MEDIUM`, `HIGH` (panduan juga mencantumkan `xhigh`, belum didukung enum proyek) |
| `gemini-3.8-flash`       | `LOW`, `MEDIUM`, `HIGH`                                                                 |
| `gemini-3.5-flash-lite`  | `MINIMAL`, `LOW`, `MEDIUM`, `HIGH`                                                      |
| `gemini-3-flash-preview` | `MINIMAL`, `LOW`, `MEDIUM`, `HIGH`                                                      |
| `gemini-3.1-pro-preview` | `LOW`, `MEDIUM`, `HIGH`                                                                 |
| `gemini-3.5-flash`       | Belum terverifikasi dalam panduan saat ini                                              |
| `gemini-3.1-flash-lite`  | `MINIMAL`, `LOW`, `MEDIUM`, `HIGH`                                                      |

Level diterapkan pada KETIK reply/review, PDKT reply/evaluation, Telefun transcription,
assessment/coaching dan annotations, serta SIDAK forecast. Gemini image generation dan
Telefun Live sengaja tidak memakai kebijakan ini. Rollback
`rollback_20261123120000_ai_thinking_level_policy.sql` menghapus semua override dan audit;
rollback kode API/web lebih dulu.

Gemini 4 Hydrogen (`gemini-4-hydrogen`) is an additional text/image choice; Gemini 3.8 Flash remains the primary code default; KETIK review fallback defaults to Gemini 3.5 Flash Lite. Hydrogen has `supportsAudioInput` after the subsequent bounded audio/replay annotation verification in commits `b355a999` and `b6b4ba0c`; the initial smoke had failed annotations before the schema correction; see `plans/markdown/telefun-hydrogen-audio.md` for evidence and limits. Standard pricing is USD 1.50 input / 7.50 output (including thinking) / 0.075 implicit cached input per million tokens, seeded by `20261114130615_add_gemini_4_hydrogen_pricing.sql`; that migration was applied to production on 2026-11-14 after explicit approval. Missing Hydrogen pricing logs tokens at zero cost and prevents policy selection (`MODEL_NO_PRICING`). GenerateContent cachedContentTokenCount is a subset of promptTokenCount; the cached subset is priced through the existing cached-input bucket while remaining prompt tokens stay unspecified, so input is counted once. Existing legacy fallback rates for other models are unchanged. The Monitoring model picker bounds its height to the viewport and scrolls the options while retaining visible header/footer actions.

Gemini 4 Neon (`gemini-4-neon`) tersedia di pilihan Model AI untuk simulasi KETIK dan PDKT, serta mendukung input audio (`supportsAudioInput: true`) untuk Penilaian Telefun (`telefun_assessment`). Telaah PDKT mengikuti model yang tersimpan pada sesi tersebut. Untuk Telaah KETIK dan Penilaian Telefun, trainer atau admin dengan akses tulis kebijakan model dapat memilih Neon pada **Monitoring → Model**. Pilihan kebijakan baru memerlukan tarif Neon di database. Implementasi ini mencakup teks, gambar, dan input audio (tanpa generasi audio native).

## Performance Guardrails (FCP/LCP)

- Code splitting & lazy loading sudah diterapkan — semua 37 route di `router.tsx` menggunakan `React.lazy()`.
- Library berat (Recharts >300 kB, ExcelJS/xlsx >400 kB) di-import secara dinamis di komponen yang membutuhkan.
- Resource hints (`modulepreload`, `preconnect`, `dns-prefetch`) ditambahkan di `index.html`.
- Chunk >200 kB yang bukan vendor stabil dipertimbangkan untuk split lanjutan via `manualChunks`.
- Jangan tambah library baru tanpa cek bundle impact-nya.

## Atribusi Subjek Simulasi — Arsitektur

- Backend-first: validasi, auth, resolver snapshot, dan AI orchestration di `apps/api`; frontend (`apps/web`) hanya mengirim selection ID, tidak snapshot.
- Saat membuat email PDKT, snapshot participant yang sudah di-resolve didaftarkan sebagai intent opaque melalui service role, lalu dikonsumsi oleh RPC mailbox dengan user JWT. Caller authenticated langsung hanya dapat meminta resolusi live, bukan memasok metadata frozen.
- Saat membalas PDKT, `POST /pdkt/mailbox/reply` menerima selection `simulationSubject` (omission → self), memakai resolver user-JWT/RLS yang sama dengan create, lalu RPC `submit_pdkt_mailbox_reply_with_subject` memverifikasi actor dan me-resolve nama/batch/tim peserta. History/Riwayat/Monitoring/SIDAK mencatat pembalas; mailbox tetap menyimpan snapshot pembuat. Hanya admin/trainer boleh memilih peserta lain yang ada di Profiler. RPC baru sengaja authenticated-only (pengecualian signature persis `AUTHENTICATED_ONLY_BY_DESIGN` pada guard E2E); ACL wrapper lama tidak berubah. Deploy migration sebelum API/web, rollback API/web sebelum DB; tanpa backfill.
- Kontrak shared di `packages/types/src/simulation-subject.ts` (selection discriminated union strict, snapshot, normalizer undefined→self, mapper row→unknown tanpa lookup).
- Rolling: tambah kolom nullable → deploy backend kompatibel → refresh schema cache → deploy frontend setelah semua replica dukung kontrak. Rollback pertahankan kolom/snapshot/wrapper; tanpa drop/backfill ulang.
