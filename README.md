# Trainers SuperApp

Trainers SuperApp adalah aplikasi kerja untuk trainer yang mengumpulkan banyak kebutuhan pelatihan dalam satu tempat. Di sini ada simulasi chat, email, dan suara, ditambah alat untuk analisis kualitas, pengelolaan data peserta, dan dashboard admin.

Kalau Anda baru pertama kali membuka repo ini, anggap README ini seperti peta singkat: apa fungsi aplikasinya, modul-modul utamanya apa saja, lalu bagaimana cara menjalankannya di komputer Anda.

## Gambaran Singkat

- **SIDAK** dipakai untuk analisis kualitas dan input audit.
- **KETIK** dipakai untuk simulasi chat.
- **PDKT** dipakai untuk simulasi email.
- **Telefun** dipakai untuk simulasi panggilan suara.
- **Profiler** dipakai untuk mengelola data peserta.
- **Dashboard Admin** dipakai untuk ringkasan, pengelolaan pengguna, kelompok akses, dan log aktivitas.

## Modul yang Tersedia

| Modul | Penjelasan Sederhana | Route |
|---|---|---|
| Dashboard | Tempat melihat ringkasan aplikasi, aktivitas, dan beberapa pengaturan penting | `/dashboard`, `/dashboard/*` |
| SIDAK | Ruang kerja untuk audit kualitas, ranking, input data, dan laporan | `/sidak`, `/sidak/*` |
| KETIK | Simulasi percakapan chat untuk latihan komunikasi | `/ketik`, `/ketik/*` |
| PDKT | Simulasi balasan email untuk latihan menghadapi pesan pelanggan | `/pdkt`, `/pdkt/*` |
| Telefun | Simulasi panggilan suara lewat WebSocket, beserta riwayat dan putar ulang | `/telefun`, `/telefun/*` |
| KLASIK | Latihan layanan walk-in dan verifikasi data SLIK; masa uji coba, hanya untuk admin; Walk-in dan Verifikasi data bisa dijalankan sendiri atau bersama, dan hasilnya disimpan di riwayat | `/klasik` |
| Ruang nonton | Menonton simulasi KETIK secara langsung; tamu tanpa akun masuk lewat tautan tamu | `/ruang-nonton`, `/ruang-nonton/*`, `/ruang-tamu` |
| Profiler (di layar bernama KTP) | Pengelolaan data peserta, impor, ekspor, dan analitik | `/profiler`, `/profiler/*` |
| TNA | Prioritas coaching per agen, analisis kebutuhan training, rencana, katalog, dan evaluasi pasca-training (EFEK) | `/tna`, `/tna/*` |
| Monitoring | Riwayat penggunaan AI, biaya, harga, model, dan pemakaian akun | `/monitoring`, `/monitoring/*` |
| Kegiatan | Halaman publik kegiatan trainer | `/kegiatan` |
| Account | Profil akun, penggantian password, dan logout semua perangkat | `/account` |

## Struktur Proyek

```text
apps/
  api/          Backend Hono API untuk validasi, business logic, AI, dan mutasi database
  web/          Frontend Vite + React untuk UI dan interaksi pengguna
  telefun/      Service WebSocket untuk simulasi suara
packages/
  types/        Skema Zod dan tipe TypeScript yang dipakai bersama
supabase/
  migrations/   Skema database dan perubahan schema
docs/
  rebuild-logs/  Catatan per fase pengerjaan
  *.md          Dokumentasi teknis dan panduan operasional
```

## Mulai Cepat

Kalau Anda ingin menjalankan proyek ini secara lokal, cukup pakai perintah berikut:

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm lint
```

- `pnpm install` juga memasang hook git di `.githooks/` (cek changelog dan aturan repo saat commit).
- `pnpm dev` menjalankan web, API, dan Telefun sekaligus.
- `pnpm build` membuat build untuk production.
- `pnpm typecheck` dan `pnpm lint` mengecek tipe dan kualitas kode.
- Perilaku aplikasi dibuktikan dengan tes Playwright E2E, bukan unit test. Cara menjalankannya ada di `docs/e2e-testing.md` dan `docs/AGENT_WORKFLOW.md`.
- `pnpm test` menjalankan unit test lama, dan CI menjalankannya di setiap PR (job `unit-tests`). Tanyakan Fajar dulu sebelum menambah unit test baru (`AGENTS.md`, bagian Tests).

## Environment Variables

File `.env` dan `.env.local` di root diabaikan oleh git. Untuk kerja lokal, pakai `.env.local` sebagai tempat utama menyimpan rahasia dan override, lalu salin template yang tersedia jika perlu.

Daftar lengkap ada di templat, bukan di README ini:

- `.env.example` untuk kerja lokal.
- `deploy/coolify/api.env.example`, `deploy/coolify/telefun.env.example`, dan `deploy/coolify/web.env.example` untuk production di Coolify, lengkap dengan mana yang wajib dan mana yang opsional.

Yang paling sering dicari:

### Frontend (`apps/web`)

Gunakan prefix `VITE_` untuk variabel yang dibaca langsung saat build frontend. Di production, nilainya ditanam saat image dibangun di GitHub Actions, bukan dibaca dari Coolify.

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL` (wajib berakhiran `/api/v1`)
- `VITE_TELEFUN_WS_URL`

### Backend (`apps/api`)

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGINS`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY` (juga dipakai penilaian rekaman Telefun, yang berjalan di API)
- `SUMOPOD_API_KEY`
- `TELEFUN_INTERNAL_TOKEN` (nilai acak yang sama dengan di Telefun)

### Telefun (`apps/telefun`)

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGINS`
- `GEMINI_API_KEY` (wajib, untuk Gemini Live)
- `OPENAI_API_KEY` dan `ELEVENLABS_API_KEY` (opsional; tanpa itu, model OpenAI atau ElevenLabs ditolak saat panggilan dimulai)
- `TELEFUN_INTERNAL_TOKEN`

### Script Sinkronisasi Database

Kalau Anda menjalankan script sinkronisasi database, salin template `.env.migration` lalu isi `OLD_DB_URL` dan `NEW_DB_URL`.

## Migrasi Database

Contoh perintah yang sering dipakai:

```bash
# Sync May qa_temuan (dry-run dulu)
node scripts/database-parity/sidak-may-incremental-sync.mjs
node scripts/database-parity/sidak-may-incremental-sync.mjs --apply

# Verifikasi post-sync
node scripts/database-parity/sidak-post-sync-verify.mjs --check-mv

# Backfill dashboard summaries
node scripts/database-parity/sidak-post-sync-verify.mjs --refresh-summaries
```

## Dokumentasi Lanjutan

Kalau Anda ingin masuk lebih dalam, ini halaman yang paling berguna:

- `docs/architecture.md` — gambaran arsitektur monorepo dan alur data
- `docs/modules.md` — atribusi peserta simulasi dan endpoint pencarian peserta Profiler
- `docs/telefun.md` — model dan provider Telefun
- `docs/glossary-qa.md` — istilah QA dan SIDAK
- `docs/decisions.md` — catatan keputusan yang mengubah perilaku aplikasi
- `docs/deployment.md` — panduan deployment
- `docs/database.md` — skema, RLS, dan keamanan database
- `docs/checklist-audit-trainers-superapp.md` — checklist audit parity
- `docs/rebuild-logs/` — catatan pengerjaan per fase

## Catatan Penting

- Build production tidak otomatis menjalankan migrasi Supabase.
- File backup lokal ada di `local-backups/` dan tidak seharusnya ikut masuk ke git.
- Kalau Anda butuh panduan teknis yang lebih detail, mulai dari `docs/README.md`.

## License

Private
