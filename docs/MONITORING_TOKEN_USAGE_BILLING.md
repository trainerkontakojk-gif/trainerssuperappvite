# Monitoring Token Usage & Billing

Dokumen ini menjelaskan kontrak fitur monitoring token bulanan, billing Rupiah, editor pricing/kurs, dan quick-view usage di modul simulasi.

## Tujuan Fitur

Fitur ini menambahkan observabilitas usage AI lintas modul dengan dua permukaan utama:

- `/monitoring` untuk rekap lintas akun dan review sesi
- quick-view usage bulanan di modul `KETIK`, `PDKT`, dan `TELEFUN` untuk user login

Tujuan utamanya:

- melihat jumlah call sukses, token input/output/total, dan estimasi billing Rupiah per akun
- menyimpan snapshot harga dan kurs saat request terjadi agar histori biaya tidak berubah saat setting baru disimpan
- menjaga pelacakan usage tetap server-side (backend Hono) untuk data lintas akun

## Permukaan UI

### 1. Dashboard Monitoring

Halaman monitoring dengan tab `Riwayat` (`/monitoring`), `Biaya AI` (`/monitoring/biaya`), `Harga & kurs` (`/monitoring/harga`), `Model` (`/monitoring/model`), dan `Pemakaian akun` (`/monitoring/pemakaian`). Riwayat dibagi per halaman di server; detail sesi ada di `/monitoring/sesi/:modul/:id`.

Tab `Biaya AI` (`/monitoring/biaya?bulan=YYYY-MM&modul=…&q=…`):

- default ke bulan berjalan WIB / `Asia/Jakarta`; tombol bulan sebelumnya/berikutnya dan pilihan bulan sejak Januari 2025
- filter modul: KETIK, PDKT, Telefun, Analisis QA (modul yang mencatat `ai_usage_logs`); bulan, modul, dan pencarian tersimpan di alamat
- satu baris ringkas: Total biaya, Simulasi, Penilaian, Lainnya, Panggilan AI, Token; ketiga jenis biaya menjumlah ke Total
- tabel per pengguna (termahal dulu) dan tabel per model + modul + jenis, masing-masing dengan baris Total; di HP per pengguna tampil sebagai daftar ringkas
- pencarian `Cari pengguna` mencakup nama akun (`full_name`) dan email, disaring di browser
- baris pengguna membuka `/monitoring/biaya/:pengguna` (UUID akun): ringkasan, tabel per model dengan token masuk/keluar terpisah, dan tautan "Lihat sesinya di Riwayat" (`?q=email&dari=…&sampai=…` bulan itu)
- leader hanya melihat biaya akun yang tertaut (`profiler_peserta.trainer_id`) ke peserta di tim yang aksesnya disetujui (modul `sidak`/`all`), sama seperti Riwayat; leader tanpa persetujuan melihat daftar kosong
- `GET /ai/monitoring/aggregation` menerima `year`, `month`, `module`, `action_category`, dan `user_id` (UUID)

Tab `Harga & kurs`:

- hanya tersedia untuk `trainer` dan `admin`
- menampilkan editor harga input/output per model
- menampilkan editor kurs USD/IDR

Tab `Pemakaian akun` (`/monitoring/pemakaian`):

- hanya tersedia untuk `trainer` dan `admin` (capability `monitoring.accountUsage.read`)
- menjawab "akun mana yang membuat egress Supabase naik": per akun jumlah permintaan ke API, data yang dibaca API dari Supabase untuk akun itu, menu terbanyak (bagian pertama alamat `/api/v1/<menu>`), dan terakhir aktif; terbesar dulu; pilihan 7, 30, atau 90 hari terakhir (WIB)
- pekerjaan tanpa akun (proses latar belakang seperti polling antrean, rute publik) tampil satu baris per server (`instance`: `coolify`, `railway`, atau `API_USAGE_INSTANCE`)
- cara menghitung: semua klien Supabase di `apps/api/src/lib/supabase.ts` memakai `meteredFetch` (`apps/api/src/lib/usage-meter.ts`), yang menghitung `content-length` respons atau, bila tidak ada, byte isi respons saat dibaca. `requestLogger` menjalankan tiap permintaan di dalam meteran (AsyncLocalStorage) dan menetapkan akunnya setelah auth. Angka dikumpulkan di memori dan dikirim ke RPC `record_api_usage` setiap 5 menit dan saat server berhenti; bila gagal, angka disimpan untuk percobaan berikutnya
- tabel `api_usage_daily` (satu baris per hari WIB, akun, menu, server; disimpan 90 hari) hanya bisa dibaca dan ditulis `service_role`; `GET /ai/monitoring/account-usage?days=1..90` memanggil RPC `get_api_usage_summary`
- kecepatan: setiap baris juga menyimpan `duration_ms` (jumlah lama semua permintaan, dari masuk sampai jawaban selesai dibuat di API) dan `slow_requests` (permintaan yang butuh 1 detik atau lebih), sejak migration `20261220090000_api_usage_duration.sql` (rencana percepatan, `plans/markdown/ukur-kecepatan-api.md`). Rata-rata per modul: `sum(duration_ms) / sum(requests)` dari `api_usage_daily`; belum ditampilkan di Monitoring. Lama ini tidak termasuk perjalanan jaringan antara browser dan server
- angka mendekati, tidak sama persis, dengan egress di dashboard Supabase: foto dan file yang dibuka langsung dari browser, server Telefun (`apps/telefun`), dan skrip di luar API tidak terhitung

#### Kontrak UI Monitoring

Permukaan `/monitoring` memakai primitive UI lokal bergaya shadcn/Base UI:
`Button`, `Card`, `Input`, `Select`, `Tabs`, dan `Badge` dari
`apps/web/src/components/ui/`. Styling tetap memakai token CSS aplikasi,
Tailwind, CVA, dan Lucide; jangan mencampur library UI kedua untuk pola yang
sama.

Aturan visual dan responsif yang perlu dipertahankan:

- Tab utama menggunakan line-style dengan label minimal `text-sm`, target
  interaksi yang nyaman, jarak antartab yang jelas, dan foreground plus
  underline `primary` untuk state aktif.
- Variant `line` pada `TabsList` memakai tinggi otomatis; tinggi fixed hanya
  berlaku untuk variant default agar label tab tidak terpotong.
- Tabel riwayat mempertahankan horizontal-scroll region yang dapat difokuskan
  keyboard, header sticky, kolom `Aksi` sticky di kanan, dan kolom waktu
  `nowrap` agar action utama tetap dapat dijangkau pada tabel lebar.
- Breadcrumb route dimiliki oleh app header; halaman monitoring tidak
  menambahkan breadcrumb kedua.

Riwayat Simulasi menampilkan histori penuh per modul dengan detail served-consumer yang relevan:

- KETIK: nama konsumen, telepon, kota, durasi simulasi, transcript lengkap, dan score review native. Jika nama konsumen tidak ada, API menjaga nilainya null dan UI menampilkan unavailable, bukan placeholder buatan.
- PDKT: identity, consumer type, recipient/contact context, snapshot config yang sudah allow-list normalized, email thread penuh, evaluasi lengkap, error, dan timing.
- TELEFUN: consumer metadata, parsed voice assessment, communication profile, hold assessment, transcript, recording metadata, dan coaching recommendations runtime-normalized dari `telefun_coaching_summary`; legacy-only rows tetap explicit/incomplete dan recording path yang disigning harus aman serta dimiliki sistem.
- Row Telefun canonical `telefun_history` menang atas row legacy `results` dengan ID yang sama; row legacy-only tetap ditandai sebagai incomplete/legacy dan detailnya tidak mengarang assessment/coaching canonical.
- Daftar Telefun memakai metrik sumber apa adanya (score, WPM, intonasi, artikulasi, filler, tone) dan tidak mengarang submetric dari score.

### 2. Quick-view Modul

Halaman awal KETIK, PDKT, dan Telefun punya tombol `Pemakaian AI` (`Pemakaian` saja di layar kecil). Tombol ini membuka panel kecil `UsagePopover`, bukan modal.

Scope quick-view:

- KETIK hanya menghitung `module = 'ketik'`
- PDKT hanya menghitung `module = 'pdkt'`
- TELEFUN hanya menghitung `module = 'telefun'`

Isi panel:

- judul `Pemakaian AI · <periode>`, total biaya bulan itu dalam Rupiah, dan jumlah permintaan AI
- biaya per jenis, termahal dulu, misalnya `Simulasi chat` dan `Penilaian AI` di KETIK
- biaya sesi terakhir bila ada sesi baru
- keterangan "Perkiraan biaya dari pemakaian AI."

Jumlah token tidak ditampilkan di panel ini. QA Analyzer ikut tercatat dalam monitoring usage bulanan, tetapi tidak memiliki quick-view.

#### Indikator Kenaikan Biaya Sesi (`+Rp`)

Setelah sesi selesai, tombol `Pemakaian AI` menampilkan indikator kenaikan biaya yang disebabkan oleh sesi terakhir.

**Prinsip Utama:**
Indikator ini memprioritaskan pertambahan biaya dalam **Rupiah** untuk memberikan visibilitas langsung terhadap konsumsi saldo AI.

**Cara kerja:**

1. Saat user memulai sesi baru, sistem mengambil snapshot usage bulan berjalan ke baseline sesi aktif.
2. Saat user menutup sesi, sistem menghitung delta terhadap baseline sesi aktif.
3. Delta ditampilkan sebagai badge kecil di tombol `Pemakaian AI` dan sebagai kalimat di panel: "Sesi terakhir memakai Rp… (… permintaan AI)." PDKT memakai "Balasan terakhir" dan Telefun "Panggilan terakhir". Selama belum selesai dihitung, kalimatnya "Pemakaian sesi terakhir masih dihitung…".

#### Kebijakan Backfill Biaya (Rp0)

Jika ditemukan data penggunaan (`ai_usage_logs`) pada **bulan berjalan** yang memiliki `estimated_cost_idr = 0` padahal jumlah token positif, sistem mendukung backfill terbatas.

**Aturan Backfill:**

- Hanya berlaku untuk baris pada bulan berjalan (WIB).
- Hanya menyasar baris dengan `estimated_cost_idr = 0` dan token > 0.
- Menggunakan harga model dan kurs terbaru saat ini.
- Baris yang sudah memiliki nilai biaya non-zero **tidak disentuh**.

## Boundary Waktu

Seluruh agregasi bulanan menggunakan WIB / `Asia/Jakarta`:

- awal bulan: tanggal 1 pukul `00:00:00.000 WIB`
- akhir bulan: hari terakhir pukul `23:59:59.999 WIB`

## Kontrak Logging

### Usage (AI Calls)

Usage dicatat untuk setiap AI call, baik sukses maupun gagal/timeout di backend.

Yang dicatat pada setiap row `ai_usage_logs`:

- `request_id` unik, `user_id`, `provider`, `model_id`, `module`, `action`
- `status`: `'success'`, `'failed'`, atau `'timeout'`
- `error_message`: pesan error jika gagal/timeout (maks 1000 char); `null` jika sukses
- `input_tokens`, `output_tokens`, `total_tokens` (OpenAI tetap memakai angka dari `usage` pada respons gagal atau tidak lengkap, nol bila tidak tersedia)
  - Untuk teks Gemini, `output_tokens` = `candidatesTokenCount` + `thoughtsTokenCount`, karena Google menagih token berpikir (thinking) sebagai output.
  - Token gambar hasil generate (`candidatesTokensDetails` modality `IMAGE`) dihargai dengan `capabilities.imageOutputPriceUsdPerMillion` model di `packages/types/src/ai-models.ts` (Nano Banana 2: $60/1M), bukan harga output teks di tab Harga. Token ini tetap masuk `output_tokens` dan `estimated_cost_*`, tapi tidak masuk `output_unspecified_tokens`.
- `input_price_usd_per_million`, `output_price_usd_per_million`
- `usd_to_idr_rate`, `estimated_cost_usd`, `estimated_cost_idr` (OpenAI tetap memakai angka dari `usage` pada respons gagal atau tidak lengkap, nol bila tidak tersedia)
- Telefun Live only: `session_duration_ms`, `per_minute_cost_usd`, `per_minute_cost_idr`, `final_cost_usd`, `final_cost_idr`

Untuk Telefun Live, `usageMetadata` diakumulasi per turn karena Gemini Live menagih seluruh Session Context Window pada setiap turn. `estimated_cost_*` menyimpan biaya token hasil SUM per turn. `per_minute_cost_*` menyimpan estimasi durasi audio sebagai fallback/sanity floor. `final_cost_*` adalah angka reporting: `MAX(estimated_cost_*, per_minute_cost_*)`.

Secara bawaan, setup Gemini Live memangkas konteks saat mencapai 14.000 token ke 10.000 token. Instruksi sistem tetap tersedia dan giliran terlama dibuang. Admin dan trainer bisa mengubah kebijakan global di **Pengaturan Telefun → Sesi & AI → Pangkas konteks panggilan panjang**. Saat dimatikan, Gemini memakai konfigurasi pemangkasan bawaannya (`slidingWindow: {}`).

Server membaca kebijakan saat memulai tiap sesi Gemini Live dan memakai setup yang sama saat menyambung ulang sesi tersebut. Panggilan baru tetap memakai batas 14.000 → 10.000 jika pembacaan gagal atau database belum menyimpan kebijakan.

`GET` dan `PUT /api/v1/ai/monitoring/telefun-live-policy` masing-masing memakai kapabilitas `monitoring.models.read` dan `monitoring.models.write`. `PUT` menerima `{ contextCompressionEnabled: boolean }`. Kedua metode mengembalikan nilai kebijakan, sumber (`default` atau `policy`), waktu perubahan, dan nama pengubah. RPC `telefun_live_policy_set` mengubah singleton dan mencatat nilai lama, nilai baru, pengubah, dan waktu dalam satu transaksi. Tabel kebijakan, audit, dan RPC hanya dapat diakses melalui `service_role`.

Rincian `promptTokensDetails`/`responseTokensDetails` (TEXT, AUDIO) dari Gemini bisa sedikit kurang dari total; rincian itu tetap dipakai (TEXT dengan tarif teks, AUDIO dengan tarif audio) dan sisanya dicatat sebagai `*_unspecified_tokens` dengan tarif flat model. Rincian dibuang hanya bila jumlahnya melebihi total.

Paragraf di atas adalah **behavior Gemini saat ini**. Fallback per-menit tersebut tidak boleh diterapkan ke provider OpenAI.

Kolom tambahan untuk audit:

- `live_turn_count` — jumlah turn yang di-bill
- `latest_input_tokens`, `latest_output_tokens`, `latest_total_tokens` — snapshot terakhir dari Gemini
- `context_rebilled_cost_usd`, `context_rebilled_cost_idr` — biaya token dari context-window re-billing
- `raw_usage_metadata` — JSON detail semua turn

Referensi:

- https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing
- https://ai.google.dev/api/live

Aturan penting:

- request sukses dan gagal/timeout sama-sama dicatat, dengan `status` yang membedakan
- retry/fallback internal tidak boleh menghasilkan row tambahan (setiap request_id unik)
- jika provider tidak memberi metadata token, flow user tetap lanjut tetapi usage tidak dicatat
- jika pricing model belum tersedia, flow user tetap lanjut tetapi usage tidak dicatat (cost 0)

### Archived historical OpenAI Realtime row interpretation

This subsection covers reconciliation of stored `ai_usage_logs` and pricing
snapshots for the retired `gpt-realtime-*` model IDs. Current Telefun OpenAI
relay calls use the distinct `openai-gpt-live-1.2`, `openai-gpt-live-1.1`, `openai-realtime-2.1`, and
`openai-realtime-2.1-mini` IDs. Pricing for retired IDs remains read-only.

- A stored terminal `response.done` usage snapshot is deduplicated by its
  historical response identity; duplicate persisted evidence is not charged
  twice.
- Stored text/audio/cached modality counters and six-rate snapshots are read as
  captured. Cached input remains reconciled with the historical cached rate.
- Stored `provider`, `model_id`, modality rates, currency, and cost remain
  immutable. The UI must not relabel those rows as Gemini or recompute them.
- Missing historical usage stays a diagnostic/missing state; the system does
  not fabricate tokens, costs, a per-minute amount, or Gemini fallback usage.
- References to OpenAI retries/reconnects in pre-retirement records are archive
  context only and cannot schedule a Telefun OpenAI request.

### Activity Logs (Audit Trail)

Mutasi penting di setiap modul dicatat ke tabel `activity_logs` via shared helper `logActivity()` di `apps/api/src/services/activity-log-service.ts`.

Format: `{ user_id, user_name, action, module, type }`

Cakupan per modul:

| Modul     | Events Tercatat                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------------- |
| SIDAK     | create/delete period, delete temuan, publish/supersede rule version, save/delete report archive, upload batch temuan |
| KTP       | create/delete year, create/delete folder, create/update/delete peserta, move peserta, create/delete team             |
| USER_MGMT | update status/role, delete user, reset password, access approval mutations                                           |

## Action Map per Modul

Action `usageContext` yang saat ini aktif:

| Modul         | Action                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ketik`       | `chat_response`, `session_timeout`, `generate_consumer_response`                                                                          |
| `pdkt`        | `init_email`, `generate_ai_images`, `generate_scenario_images`, `generate_template`, `evaluate_response`, `async_evaluate_agent_response` |
| `telefun`     | `voice_live`, `voice_tts`, `chat_response`, `first_message`, `score_generation`                                                           |
| `qa-analyzer` | `report_generation`                                                                                                                       |

Catatan:

- `generate_consumer_response` dihitung sebagai biaya simulasi KETIK pada ringkasan usage bulanan.
- `init_email` dihitung sebagai biaya create email PDKT.
- `generate_ai_images` dan `generate_scenario_images` dihitung sebagai biaya lampiran AI PDKT.
- `evaluate_response` dan `async_evaluate_agent_response` dihitung sebagai biaya penilaian AI PDKT.
- `/ai/usage/summary` tetap mengembalikan `simulationCostIdr` dan `reviewCostIdr`, serta menambahkan `breakdownItems` untuk label detail seperti `Create Email`, `Lampiran AI`, dan `Penilaian AI`.

## Pricing dan Kurs

### Pricing Model

Editor pricing selalu dibangun dari dua sumber:

- `SELECTABLE_MODELS` di `packages/types/src/ai-models.ts`, diekspor melalui `apps/api/src/lib/ai-models.ts`: diturunkan dari pilihan KETIK/PDKT (`KETIK_PDKT_MODEL_IDS`), model teks OpenAI langsung (`OPENAI_TEXT_MODEL_IDS`: GPT 6 Luna (OpenAI) dengan id registry `openai-gpt-6-luna` karena id `gpt-6-luna` sudah dipakai SumoPod, GPT 6.1 Terra, GPT 6.3 Astra, dan GPT 5.4 Mini; `providerModelId` di registry adalah nama model yang dikirim ke OpenAI), registry `TELEFUN_LIVE_MODELS`, dan model gambar PDKT. Sejak 2026-12-24 GPT 6 Luna (OpenAI) dan GPT 6.1 Terra juga ada di `KETIK_PDKT_MODEL_IDS`, jadi bisa dipilih untuk simulasi KETIK/PDKT dan tugas `ketik_review`, `ketik_review_fallback`, `pdkt_evaluation`, dan `default_text`, yang semuanya dibatasi ke daftar itu lewat `modelIds`. `pdkt_evaluation` tanpa baris kebijakan mengikuti model simulasi PDKT, bukan `codeDefault`. `telefun_coaching` menerima OpenAI, Gemini dan SumoPod. `TEXT_MODELS`/`AI_MODELS` tetap menyimpan metadata legacy; penambahan metadata saja tidak menambah baris harga aktif. `/ai/models` dan pilihan kebijakan tugas memakai allowlist yang sama; tugas GenerateContent mengecualikan Live.
- row yang sudah tersimpan di `ai_pricing_settings`

Perilaku editor:

- semua model di `SELECTABLE_MODELS` muncul dengan `editable: true`, walau tabel pricing masih kosong
- baris tersimpan di luar allowlist hanya muncul di grup "Model lama, hanya untuk riwayat" dengan `historical: true`, `editable: false`; PUT ditolak. Harga dan snapshot biaya historis tidak dihapus atau dihitung ulang
- nilai `0` berarti usage model tersebut belum dihitung biayanya secara bermakna

Target editor mendukung dua mode kompatibel:

- **Legacy/simple:** `input_price_usd_per_million` dan `output_price_usd_per_million`.
- **Realtime modality:** text input, cached text input, text output, audio input, cached audio input, dan audio output. Rate aktif disalin ke row usage agar histori tidak berubah ketika pricing diedit.

Baseline OpenAI resmi (USD per satu juta token):

| Model                   | Text input | Cached text input | Text output | Audio input | Cached audio input | Audio output |
| ----------------------- | ---------: | ----------------: | ----------: | ----------: | -----------------: | -----------: |
| `gpt-realtime-2.1`      |       4.00 |              0.40 |       24.00 |       32.00 |               0.40 |        64.00 |
| `gpt-realtime-2.1-mini` |       0.60 |              0.06 |        2.40 |       10.00 |               0.30 |        20.00 |

Historical seed rates are retained for display and reconciliation only; they are not an enablement path and cannot be edited. Stored usage rows keep their original modality snapshots. Direct OpenAI text pricing (`gpt-5.6-luna`, `gpt-5.4-mini`) is active and editable again since 2026-12-16, because both models rejoined the allowlist for the SIDAK forecast task. Since 2026-12-19 the allowlist has `openai-gpt-6-luna` and `gpt-6.1-terra` in place of `gpt-5.6-luna` (short-context rates only; OpenAI bills requests above 272K input tokens at the Long rate), and `gemini-helium` replaces `gemini-4-hydrogen` as a choice; Hydrogen and GPT 5.6 Luna stay as legacy metadata for old usage rows.

Cache dan tingkat berpikir OpenAI (GPT-5.6 ke atas): menulis cache ditagih 1,25x harga input, membaca cache 0,05x (Terra) atau 0,1x (Luna). Model bertanda `explicitPromptCache` selalu dikirim dengan `prompt_cache_options.mode = "explicit"`, sehingga permintaan sekali pakai (email, review, penilaian, forecast) tidak menulis cache. Hanya balasan chat KETIK yang menulis cache, karena instruksinya sama di setiap giliran; status waktu dikirim di pesan giliran supaya awalannya tidak berubah. Token cache dibaca dari `input_tokens_details.cached_tokens` dan dihitung dengan `cached_input_text_price_usd_per_million`. Kelebihan 0,25x saat menulis cache (sekali per chat, sekitar Rp2 di Luna) belum dihitung di Monitoring. Thinking level dikirim sebagai `reasoning.effort`: MINIMAL menjadi `none`, LOW `low`, MEDIUM `medium`, HIGH `high`; token berpikir ikut ditagih sebagai output.

GPT 6.3 Astra (`gpt-6.3-astra`, penilaian rekaman Telefun): $8 input, $0,40 cache, $40 output per 1 juta token. OpenAI menghitung rekaman sebagai 1.200 token input per menit (sudah termasuk pengali 2x), jadi tidak ada tarif audio terpisah. Harganya masuk lewat migration `20261224120000_add_gpt63_astra_pricing.sql`; sebelum migration itu diterapkan, model ini ditolak dengan `MODEL_NO_PRICING`. Setiap penilaian Telefun, Gemini maupun OpenAI, mencatat dua baris: `voice_assessment` (mendengar rekaman) dan `voice_assessment_report` (menulis penjelasan), keduanya di kelompok "Penilaian AI". Baris lama `voice_transcription` tetap dihitung di kelompok itu.

Bila coaching digabung, pemakaiannya termasuk dalam laporan, tanpa baris tambahan. Bawaan pascapanggilan adalah Astra untuk penilaian dan Terra untuk coaching. Tanpa harga efektif positif untuk Astra dan Terra, penilaian bawaan berhenti sebelum menghubungi OpenAI. Batas token keluaran termasuk reasoning adalah 3.072 untuk mendengar atau coaching terpisah, 16.384 ketika perlu transkripsi, dan 8.192 untuk laporan atau anotasi. Setiap permintaan OpenAI Telefun dapat diulang sekali untuk HTTP 429 atau 5xx. Batas ini terpisah dari percobaan ulang pekerjaan antrean.

Cache Gemini 4: mulai 2027-01-12 Google menagih penulisan cache Gemini 4 sebesar 1,25x harga input, sedangkan baca cache tetap 0,05x. Panggilan GenerateContent SuperApp tidak mendapat baca cache (0 token cache di `ai_usage_logs` November–Desember 2026), jadi model yang ditandai `disableCacheWrites` di `packages/types/src/ai-models.ts` (Gemini 4 Neon, Hydrogen, dan Helium) mengirim `cacheControl: { mode: "OFF" }` di setiap permintaan (`apps/api/src/lib/gemini.ts`). Karena itu biaya input tetap dihitung 1,0x dan Monitoring tidak perlu tarif tulis cache. Telefun Live (`gemini-4-live`) tidak lewat jalur ini dan tidak diubah.

### Kurs USD/IDR

Kurs aktif dibaca dari baris singleton di `ai_billing_settings` (`key='default'`).

Saat admin/trainer menyimpan kurs baru:

- Tabel hanya memiliki 1 baris (upsert pattern — tidak ada duplikat)
- Kurs baru langsung berlaku untuk semua pengguna dan semua AI logging
- Histori lama tetap memakai snapshot kurs yang sudah tersimpan di `ai_usage_logs`
- Code memiliki legacy fallback: jika column `key` belum ada (pre-migration), otomatis query by `ORDER BY created_at DESC LIMIT 1`

## Access Matrix

| Fitur                                 | Admin | Trainer | Leader | Agent |
| ------------------------------------- | ----- | ------- | ------ | ----- |
| Monitoring histori lintas akun        | Ya    | Ya      | Ya     | Tidak |
| Monitoring usage lintas akun          | Ya    | Ya      | Ya     | Tidak |
| Hapus riwayat simulasi (Atomic)       | Ya    | Ya      | Tidak  | Tidak |
| Editor pricing model                  | Ya    | Ya      | Tidak  | Tidak |
| Editor kurs USD/IDR                   | Ya    | Ya      | Tidak  | Tidak |
| Pemakaian akun (egress per akun)      | Ya    | Ya      | Tidak  | Tidak |
| Quick-view `Pemakaian AI` di modul    | Ya    | Ya      | Ya     | Ya    |

### Penghapusan Riwayat (Atomic Delete)

Penghapusan riwayat simulasi dari tab `Riwayat` dilakukan secara **atomik** untuk menjamin integritas data.

**Aturan Teknis:**

- Operasi dilakukan melalui PostgreSQL RPC `delete_monitoring_history`.
- Hanya dapat dijalankan oleh role `trainer` atau `admin` melalui `service_role` client di backend.
- Penghapusan satu entri riwayat akan menghapus seluruh data terkait (cascade) dalam satu transaksi:
  - **KETIK**: `ketik_history`, `ketik_session_reviews`, `ketik_typo_findings`, dan `ketik_review_jobs`.
  - **PDKT**: `pdkt_history`.
  - **Telefun**: `telefun_history`, `telefun_coaching_summary`, dan `telefun_replay_annotations`.
- Mendukung penghapusan data legacy Telefun dari tabel `results` (menggunakan UUID yang sama).
- Jika terjadi kegagalan pada salah satu tabel child, seluruh operasi akan dibatalkan (rollback).
- Sistem memberikan respon jujur: HTTP 404 jika ID tidak ditemukan, dan HTTP 500 jika terjadi kegagalan database.

Catatan:

- akses lintas akun dilakukan server-side di backend (Hono API), bukan direct browser read
- `leader` boleh melihat usage lintas akun, tetapi tidak menerima data editor pricing/kurs

## Smoke Test Manual

- Simpan harga input/output untuk satu model yang sebelumnya bernilai `0`, lalu pastikan refresh editor tetap menampilkan seluruh daftar model
- Ubah kurs USD/IDR, lalu pastikan nilai kurs aktif ikut berubah tanpa menghapus histori lama
- Jalankan satu sesi KETIK sukses, lalu cek quick-view dan monitoring bertambah
- Jalankan satu sesi PDKT sukses, lalu cek quick-view `pdkt`
- Jalankan flow Telefun yang memicu AI call, lalu cek usage muncul untuk modul `telefun`
- Jalankan pembuatan narasi laporan QA Analyzer, lalu cek usage muncul untuk modul `qa-analyzer`
- Login sebagai `leader`; pastikan tab `Biaya AI` ada dan hanya berisi akun tim yang disetujui, tetapi tab `Harga & kurs` tidak ada

## Transport Auth & Error Handling (v35 hardening)

Semua API call monitoring di frontend (`apps/web/src/routes/monitoring/*.tsx`) memakai Hono RPC melalui `aiClient` dari `apps/web/src/lib/api/rpc-client.ts` dan `unwrapResponse()`. Transport ini tetap menginjeksi `Authorization: Bearer <token>` dari `localStorage.auth_token`; tidak ada raw `fetch()` tanpa auth header dan tidak ada ketergantungan pada helper legacy `getApi`/`putApi`/`postApi`/`deleteApi`.

### Error Mapping

Error dari backend dimap ke pesan human-friendly:

| Backend Error                    | Pesan User                                        |
| -------------------------------- | ------------------------------------------------- |
| `Unauthorized` / `Invalid token` | Sesi Anda berakhir. Silakan masuk lagi.           |
| Pesan lain                       | Ditampilkan apa adanya                            |
| Network error                    | Terjadi kesalahan koneksi. Periksa jaringan Anda. |

### Toast Feedback

Operasi save pricing dan billing memberikan feedback via sonner toast:

- Sukses: "Harga berhasil disimpan." / "Harga baru dijadwalkan." / "Jadwal harga dibatalkan." / "Kurs berhasil disimpan."
- Gagal: "Gagal menyimpan harga." / "Gagal membatalkan jadwal." / "Gagal menyimpan kurs." + pesan error.

## Batasan v1

- tidak ada backfill histori lama
- tidak ada export CSV/XLSX untuk tab usage token; CSV export tersedia di `/dashboard/activities` untuk activity logs
- quick-view tersedia untuk KETIK, PDKT, dan TELEFUN; QA Analyzer hanya lewat monitoring pusat
- jika model belum punya pricing atau provider tidak memberi metadata token, request user tetap berjalan tetapi usage tidak tercatat

## Referensi

- `apps/api/src/lib/ai-models.ts` — Model registry
- `apps/api/src/lib/ai-usage.ts` — Usage logging
- `apps/web/src/lib/api/rpc-client.ts` — Authenticated Hono RPC client (`aiClient` + `unwrapResponse`, inject bearer token)
- `apps/web/src/routes/monitoring/MonitoringPage.tsx` — Monitoring page dan lima tab
- `apps/web/src/routes/monitoring/components/HistoryTab.tsx` — Filter dan tabel riwayat
- `apps/web/src/components/ui/tabs.tsx` — Primitive tabs dan variant line
- `apps/web/src/routes/monitoring/components/BiayaTab.tsx` + `BiayaUserPage.tsx` — Biaya AI dan rincian per orang
- `apps/web/e2e/monitoring-biaya.spec.ts`, `apps/web/e2e/monitoring-biaya-api.spec.ts` — E2E Biaya AI (hermetic dan backend nyata)
- `apps/web/src/routes/monitoring/SessionPage.tsx` + `components/SessionReview.tsx` — Halaman detail sesi `/monitoring/sesi/:modul/:id`
- `apps/web/e2e/monitoring-riwayat.spec.ts`, `apps/web/e2e/monitoring-sesi.spec.ts` — E2E Riwayat dan detail sesi
- `docs/modules.md`
- `docs/database.md`
- `docs/auth-rbac.md`
- [`docs/telefun.md`](telefun.md) — model Telefun, provider yang diteruskan server, dan cara pemakaiannya dicatat
- [`docs/adr/telefun-realtime-provider-adapters.md`](adr/telefun-realtime-provider-adapters.md) — keputusan arsitektur adapter
