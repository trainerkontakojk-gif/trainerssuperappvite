# Database Schema & Security

Dokumen ini menjelaskan struktur tabel PostgreSQL di Supabase dan kebijakan Row Level Security (RLS) yang diterapkan, serta model hak akses eksplisit (Explicit Data API Grants) untuk keamanan maksimal.

---

## 🌟 Pengantar untuk Pengguna Umum (Human-Readable Overview)

### Apa itu Struktur Database dan Keamanan Ini?

Database Supabase bertindak sebagai brankas utama tempat seluruh data aplikasi Trainers SuperApp disimpan—mulai dari informasi akun pengguna, hasil simulasi pelatihan, hingga temuan audit kualitas.

Sistem keamanan database kami dirancang dengan prinsip **"Tolak Akses Sejak Awal" (Deny-by-Default)**. Artinya, secara bawaan, tidak ada satu pun orang atau program luar yang diizinkan mengintip atau mengubah isi tabel apa pun, kecuali mereka memiliki kunci atau izin khusus yang secara eksplisit diberikan oleh sistem.

### Manfaat Langsung bagi Pengguna:

1. **Privasi Data Terjamin:** Data pribadi, nilai simulasi, dan rekaman suara Anda sepenuhnya terisolasi. Pengguna lain tidak akan bisa melihat data Anda tanpa otorisasi yang sah.
2. **Perlindungan dari Pihak Luar:** Pihak yang tidak masuk log (_unauthenticated/anon_) tidak memiliki celah untuk menebak-nebak daftar email pengguna atau mengakses fitur apa pun di latar belakang.
3. **Keteraturan Kerja:** Setiap peran (Agent, Leader, dan Trainer) memiliki jalur atau pintu khusus. Hal ini mencegah kekeliruan, seperti Agent tanpa sengaja mengubah pengaturan harga atau menghapus rekaman orang lain.

---

## KETIK — penulisan history hanya melalui backend

Migration `20261015120000_ketik_history_backend_insert_only.sql` mencabut policy
`ketik_history_insert_own`. Dengan RLS aktif dan tanpa policy INSERT, pengguna
`authenticated` tidak bisa menyisipkan history langsung, termasuk skor dan status
review arbitrer. Policy SELECT owner-only, grant tabel, dan trigger atribusi subjek
tidak berubah. Penyimpanan sesi sah tetap melalui API dengan pemeriksaan capability
serta resolver subjek, kemudian RPC `finish_ketik_session()` memakai service-role backend.

Rollback pasangannya mengembalikan policy lama **dan membuka kembali risiko**;
jangan menerapkannya tanpa persetujuan rollback keamanan. SQL migration/rollback
sudah diuji pada Supabase lokal disposable, bukan database remote. Perubahan ini
berdiri sendiri; otoritas transkrip sesi baru disediakan migration sesi server di bawah.

## KETIK — pagination riwayat

Migration `20261015145210_ketik_history_pagination.sql` menambah indeks
`ketik_history_owner_date_id_idx(user_id,date DESC,id DESC)` dan RPC baca
`ketik_history_page(uuid,integer,text,text,timestamptz,uuid)`. RPC SECURITY INVOKER,
search_path kosong, EXECUTE hanya service_role (PUBLIC/anon/authenticated dicabut).
Owner selalu ditentukan backend; SQL parameterized, pencarian literal substring
skenario/konsumen/peserta, filter status, count/average atas seluruh hasil filter,
dan keyset `(date,id)` mempertahankan presisi microseconds. Proyeksi daftar
mengecualikan messages; transkrip hanya di detail owner. Tidak ada perubahan RLS,
policy/grant tabel, data, atau skor lama. Rollback pasangannya menghapus RPC/index
saja; backend yang mengharapkan RPC akan mengembalikan error eksplisit sampai
migration di-reapply. Summary memakai count exact (bukan jumlah row maksimal
PostgREST), rentang bulan WIB, serta query bounded lima reviewed/tiga follow-up.

## KETIK — provenance penugasan konfigurasi

Migration `20261015130000_ketik_configuration_assignments.sql` menambah
`ketik_configuration_assignments` (recipient PK, assigner, snapshot konfigurasi
training sumber, versi settings sumber, versi UUID assignment, waktu penugasan).
Snapshot tidak memuat identitas atau template trainer; settings aktif tetap di
`user_settings.settings.ketik` milik penerima dan boleh diedit secara pribadi.

RPC `assign_ketik_configuration` hanya diberi EXECUTE kepada `service_role`.
Transaksi mengunci profil penerima, memvalidasi role/status dan ownership, memeriksa
versi source/recipient/assignment, lalu menyalin enam field training dan menerbitkan
provenance secara atomik. Identitas/template pribadi, settings modul lain, dan
perubahan yang lebih baru tidak ditimpa. RLS authenticated hanya SELECT untuk
recipient/assigner; INSERT/UPDATE/DELETE dan RPC langsung ditolak.

Rollback menghapus fungsi/tabel provenance, tetapi **mempertahankan settings
pribadi penerima**. Hentikan assignment writes dahulu. Apply/rollback/reapply hanya
diuji di database lokal disposable; tidak ada backfill atau migration remote.
Kewajiban assignment ditegakkan pada endpoint mulai sesi server berikut.

## KETIK — sesi dan transkrip server

Migration `20261015140000_ketik_server_sessions.sql` menambah fondasi sesi;
migration `20261020160000_ketik_durable_agent_messages.sql` memisahkan append
agen dari pemicu balasan:

- `ketik_sessions`: snapshot immutable konfigurasi/skenario/subjek/versi assignment,
  pemilik, waktu server, versi, `agent_version`, dan transkrip aktif. Sesi belum
  selesai tidak masuk History/Monitoring/SIDAK. `agent_version` hanya naik saat
  pesan agen dipersist agar publish konsumen tidak membuat append browser stale.
- `ketik_session_turns`: ledger request UUID dan payload agen untuk idempotensi.
  Append baru langsung terminal `completed`; row lease lama tetap dibaca untuk
  kompatibilitas endpoint `/turns`. Maksimal efektif 100 perubahan transkrip.
- `ketik_session_responses`: request UUID pemicu balasan, versi konteks agen,
  retry count 0/1, status, dan lease/fencing. Hanya satu response aktif per sesi.
  Tabel ini bukan sumber transkrip penilaian kedua.
- `ketik_history.transcript_provenance`: `legacy` untuk row lama dan `server_v1`
  untuk finalisasi sesi baru. Tidak ada backfill atau regrade.

RPC start/legacy-turn/finish serta `append_ketik_session_message`,
`claim_ketik_session_response`, `settle_ketik_session_response`, dan
`fail_ketik_session_response` adalah SECURITY INVOKER dan EXECUTE
service-role-only. Authenticated hanya SELECT owner pada kolom status yang aman
di tiga tabel operasional; token `lease` response tidak diberi SELECT. Start
memeriksa status akun, versi settings dan assignment wajib agen/leader. Append
memvalidasi owner/agent-version/state dan menyimpan pesan agen sekali; setelah
migration closing di bawah, expiry/consumer_closed tidak lagi menolak append. AI
berlangsung di luar transaksi; settle membandingkan context `agent_version`:
perubahan pertama memperbarui snapshot dan memberi satu retry, perubahan kedua
menandai request `superseded` tanpa memublikasikan hasil stale. Respons lease lama
tidak bisa dipublikasikan. Setiap provider call tetap dicatat, tetapi tidak ada
jaminan exactly-once biaya provider ketika crash/reclaim.

Finalisasi atomik menulis history ber-ID sama tanpa skor, lalu mengosongkan
`ketik_sessions.messages`; replay finish membaca history yang sama. Sesi kosong
discarded. Menghapus history menghapus metadata sesi/turn lewat FK; menghapus
metadata operasional tidak menghapus history. Rollback fondasi sesi
`20261015140000` menolak adanya sesi aktif, mempertahankan history/skor, tetapi
menghapus metadata sesi dan label provenance.
Hentikan writes dahulu; pengujian apply/rollback/reapply hanya pada DB lokal
(disposable, ledger CLI tidak diperbarui), bukan izin apply remote.

### KETIK — transisi status chat terpusat

Migration `20261116160000_ketik_session_status_transitions.sql` mengarahkan seluruh
UPDATE status sesi/legacy-turn/response ke `transition_ketik_session_status`.
Status tetap CHECK-constrained, tanpa enum/state baru:

- Sesi: `active → ended | discarded`.
- Turn: `failed → processing`, reclaim `processing → processing` hanya setelah
  lease kedaluwarsa, lalu `processing → completed | failed`.
- Response: `failed → processing | completed` (completed bila tidak ada balasan
  yang masih diperlukan); `processing → completed | superseded | failed`.
  Satu refresh konteks mempertahankan processing dengan retry count 0 → 1;
  reclaim lebih dahulu menandai processing yang expired sebagai failed.

Fungsi SECURITY INVOKER/service-role-only ini mengunci sesi milik user terlebih
dahulu. Setiap UPDATE status memakai expected `state/status`; publish/refresh tetap
memeriksa lease dan expiry, sedangkan failure hanya boleh memakai token lease
request yang sama. Bulk expire/cancel hanya menyentuh processing. Transisi wajib
yang tidak cocok mengembalikan PT409 dan me-rollback transaksi pemanggil;
failure/cancel tanpa row yang cocok adalah no-op. INSERT di start/append/claim
hanya menginisialisasi row, bukan mengubah status row lama. Replay terminal tidak
membuka ulang row. Pembuatan history dan publikasi transkrip tetap atomik.

`fail_ketik_session_turn` menggantikan UPDATE langsung pada cleanup endpoint
`/turns` lama, tanpa menutupi error provider bila cleanup gagal. Tidak ada
perubahan RLS/kolom data, worker review, model, kuota atau pencatatan pemakaian AI.
Rollback khusus migrasi ini mengembalikan enam definisi RPC sebelumnya dan
menghapus dua fungsi baru, tanpa menghapus/mengubah data sesi/history. Terapkan
migrasi sebelum API baru; saat rollback hentikan writes dan pulihkan API lama
sebelum rollback DB. Semua operasi remote tetap perlu izin eksplisit.

## ER Diagram (Overview)

```mermaid
erDiagram
    PROFILES ||--o{ RESULTS : "performs"
    PROFILES ||--o{ PROFILER_PESERTA : "manages"
    PROFILER_YEARS ||--o{ PROFILER_FOLDERS : "contains"
    PROFILER_FOLDERS ||--o{ PROFILER_FOLDERS : "subfolder"
    PROFILER_FOLDERS ||--o{ PROFILER_PESERTA : "contains"
    QA_PERIODS ||--o{ QA_TEMUAN : "timeframe"
    QA_TEMUAN ||--o{ QA_INDICATORS : "details"
    QA_PERIODS ||--o{ QA_SERVICE_RULE_VERSIONS : "defines"
    QA_SERVICE_RULE_VERSIONS ||--o{ QA_SERVICE_RULE_INDICATORS : "contains"
    QA_SERVICE_RULE_VERSIONS ||--o{ QA_SERVICE_RULE_VERSIONS : "supersedes"
```

## Tabel Utama

### KETIK — publikasi balasan pada reveal

Migration `20261118120000_ketik_deferred_consumer_replies.sql` menambahkan
status `held` dan `retry_ready`. Klaim provider memakai lease pada status
`processing`. Hasil valid mengisi `held`, lalu lease dilepas. Reveal pertama
dengan konteks usang mengosongkan payload dan menandai `retry_ready` dengan
retry count 1. Klaim berikutnya mengambil konteks terbaru. Setelah regenerasi,
reveal menerima versi durable terbaru yang sudah ditunggu browser. Versi asli
yang dipakai provider tetap tercatat di `context_agent_version`. Publikasi
mengubah status menjadi `completed` dan memasukkan seluruh batch ke transkrip
di bawah lock sesi yang sama. Finalisasi dan expiry menandai hold yang tidak
terpakai sebagai `superseded`. Expiry meninggalkan satu permintaan pamitan.

Payload hold hanya tersedia bagi service role. Owner JWT dapat membaca metadata
status dan pacing melalui RLS. Rollback mengosongkan payload hold dan
mempertahankan pesan yang sudah dipublikasikan, history, dan catatan usage.

### `qa_temuan` — tanggal bisnis (opsional)

| Kolom             | Tipe        | Arti                                                                                          |
| ----------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `tanggal_layanan` | `date NULL` | Kapan layanan/interaksi yang ditinjau benar-benar terjadi. Dasar mode **Agent** pada heatmap. |
| `tanggal_sampel`  | `date NULL` | Kapan QA memeriksa sampel dan menetapkan temuan. Dasar mode **QA** pada heatmap.              |

Aturan yang berlaku:

- **NULL berarti "belum diisi"**, bukan "tidak berlaku". Kolom kosong tidak pernah diisi default.
- **Tidak ada backfill.** Baris lama tetap NULL. `created_at`/`updated_at` **tidak** dipakai sebagai pengganti — keduanya mencatat kapan baris masuk sistem, bukan kapan interaksi terjadi.
- **Satuan heatmap**: `no_tiket` (nullable) menjadi dasar satuan **Tiket** — heatmap menghitung `distinct no_tiket` per hari; baris tanpa nomor tiket tetap dihitung per baris. Tanpa kolom itu, satuan Tiket tidak mungkin. Tidak ada constraint baru untuk mode ini.
- **Tanpa constraint silang.** Tidak ada CHECK yang mengikat tanggal ke periode audit atau mengurutkan sampel setelah layanan; keduanya perlu persetujuan terpisah.
- **Tidak ada perubahan** pada index, constraint duplikat, policy RLS, atau grant. Policy `read_admin_trainer`/`write_trainer` yang ada sudah berlaku karena tidak membedakan kolom.
- **Format**: API selalu mengirim `YYYY-MM-DD` dan memvalidasinya sebagai tanggal kalender nyata (`2026-02-30` ditolak, leap day mengikuti tahun). Kontrak bersama: `tanggalSchema` di `packages/types/src/sidak.ts`.
- **Penyimpanan per baris.** Satu tiket dapat punya beberapa baris (satu per parameter); tanggal ikut per baris, tidak ada deduplikasi per tiket.

Migration: `20261001120000_add_temuan_business_dates.sql` (nullable `DATE`, idempotent). **Diterapkan ke target `ruosnjmtywcrghjgqugz` pada 2026-10-02** dan tercatat sebagai history `applied`; kolom `date NULL` + komentar terverifikasi, RLS/policy dan grant tidak berubah.

### `qa_temuan` — jam layanan & durasi panggilan (opsional)

| Kolom          | Tipe           | Arti                                                                                                                    |
| -------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `jam_layanan`  | `time(0) NULL` | Jam dinding WIB peristiwa sisi layanan (`chat` = interaksi dimulai, `pencatatan` = tiket dibuat, `slik` = jam layanan). |
| `durasi_detik` | `integer NULL` | Durasi panggilan dalam detik; hanya untuk layanan `call` (`0 <= durasi_detik < 86400`).                                 |

Aturan dan constraint yang berlaku:

- **NULL berarti "belum diisi"**, tanpa DEFAULT dan tanpa backfill di migration; `created_at` tidak pernah dipakai sebagai pengganti.
- **Layanan tanpa analisa jam (`email`, `cso`, `bko`)** tidak memakai kolom mana pun (`SIDAK_TIME_SOURCE` di `packages/types/src/sidak-time.ts`).
- **Penjaga CHECK di database** (menjaga jalur tulis langsung seperti Hermes service-role):
  - `qa_temuan_durasi_detik_range`: `durasi_detik IS NULL OR (durasi_detik >= 0 AND durasi_detik < 86400)`
  - `qa_temuan_durasi_only_call`: `durasi_detik IS NULL OR service_type = 'call'`
  - `qa_temuan_jam_layanan_allowed_service`: `jam_layanan IS NULL OR service_type IN ('chat', 'pencatatan', 'slik')`
  - `qa_temuan_jam_layanan_clock_range`: `jam_layanan < TIME '24:00'`
- **RLS/policy dan grant** tidak berubah; tidak ada index baru di MVP.

Migration: `20261126120000_add_temuan_jam_durasi.sql` + rollback berpasangan `supabase/rollbacks/rollback_20261126120000_add_temuan_jam_durasi.sql`. Replay lokal bersih (`supabase db reset --local`) terverifikasi. **Diterapkan ke produksi `ruosnjmtywcrghjgqugz` pada 2026-11-26** dengan izin Fajar: `supabase db push --linked --dry-run` mencantumkan tepat file ini, lalu `supabase db push --linked --yes` menerapkannya dan mencatat versi `20261126120000` / `add_temuan_jam_durasi`. Verifikasi hanya-baca pasca-apply: kedua kolom (`integer`, `time(0)`), keempat CHECK di atas, versi tercatat, dan 0 baris berisi nilai jam/durasi.

**Catatan Migration Baseline:** Schema aplikasi dikelola di `supabase/migrations/`. Migration Phase 4 di bawah adalah artifact repository yang additive dan transactional; keberadaannya di tree tidak berarti sudah diterapkan ke database remote.

**Core Migrations (000–017):**

- `000_profiles_core.sql` — Profiles & auth tables
- `001_sidak_core.sql` — SIDAK core + Profiler tables (12 tables, all RLS-enabled)
- `002_ketik_pdkt_core.sql` — KETIK, PDKT, AI usage tables
- `003_telefun_core.sql` — Telefun tables
- `004_admin_core.sql` — Admin management tables
- `005_carbon_copy_parity.sql` — KETIK/PDKT carbon copy parity features
- `006_create_user_settings.sql` — User settings table
- `007_report_archives.sql` — Report archives for persistence
- `008_profile_admin_policies.sql` — Admin/trainer SELECT+UPDATE on profiles
- `009_storage_rls_policies.sql` — Storage bucket RLS policies
- `010_activity_logs_index.sql` — Index `activity_logs.created_at`
- `011_materialized_view_dashboard.sql` — Materialized view `mv_qa_period_summary`
- `012_ai_usage_status_error.sql` — AI usage status/error columns
- `013_refresh_mv_function.sql` — RPC `refresh_mv_qa_period_summary()`
- `014_storage_buckets.sql` — Storage bucket policies
- `015_tighten_sidak_rls.sql` — SIDAK RLS tightening
- `016_harden_profiles_rls.sql` — Profiles RLS hardening
- `017_harden_mv_qa_period_summary.sql` — MV hardening (revokes from non-service_role)

**Timestamp Migrations (20260520–20260801):**

| Migration                                                                 | Purpose                                                                                                                      |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `20260520054101_add_is_deleted_to_profiles.sql`                           | Add `is_deleted` column to profiles                                                                                          |
| `20260522093000_profiler_unique_constraints.sql`                          | Profiler unique constraints                                                                                                  |
| `20260523000000_telefun_parity_extensions.sql`                            | Telefun parity extensions                                                                                                    |
| `20260525000100_sidak_dashboard_summary_vite_schema_refresh.sql`          | Target-schema-compatible `refresh_qa_dashboard_summary_for_period`                                                           |
| `20260525000200_restore_mv_qa_period_summary_contract.sql`                | Idempotent MV + refresh function contract repair                                                                             |
| `20260525000300_telefun_history_add_consumer_contact_columns.sql`         | Add consumer_phone and consumer_city to telefun_history                                                                      |
| `20260525000400_telefun_history_add_feedback.sql`                         | Add feedback column to telefun_history                                                                                       |
| `20260525000500_telefun_history_add_metadata_columns.sql`                 | Add metadata columns to telefun_history                                                                                      |
| `20260526090000_reharden_mv_qa_period_summary_after_contract_restore.sql` | Terminal re-hardening: revoke all non-service_role access                                                                    |
| `20260527000000_add_unique_index_qa_temuan_duplicate_input.sql`           | Unique index on qa_temuan for duplicate prevention                                                                           |
| `20260527000001_add_simulation_duration_to_ketik_history.sql`             | Add `simulation_duration` to ketik_history                                                                                   |
| `20260527000002_add_unique_index_ketik_review_jobs_session_id.sql`        | Unique index on ketik_review_jobs                                                                                            |
| `20260602000000_fix_bulk_reorder_profiler_peserta_auth.sql`               | Fix profiler reorder authorization                                                                                           |
| `20260603090000_pdkt_shared_mailbox_policy.sql`                           | PDKT shared mailbox RLS + soft-delete RPC                                                                                    |
| `20260603100000_pdkt_fix_soft_delete_rpc.sql`                             | Fix soft_delete_pdkt_mailbox_item RPC                                                                                        |
| `20260604100000_restore_profiler_foto_bucket.sql`                         | Restore profiler-foto storage bucket                                                                                         |
| `20260605100000_atomic_monitoring_history_delete.sql`                     | Atomic monitoring history delete RPC                                                                                         |
| `20260611100000_fix_telefun_coaching_summary_rpc_contract.sql`            | Fix telefun coaching summary RPC                                                                                             |
| `20260611200000_telefun_scoring_lifecycle.sql`                            | Telefun scoring lifecycle contract                                                                                           |
| `20260611201000_telefun_scoring_retry_queue.sql`                          | Telefun scoring retry queue                                                                                                  |
| `20260612000000_fix_profiles_rls_recursion.sql`                           | Fix profiles RLS recursion                                                                                                   |
| `20260614090000_sidak_dashboard_forecast_snapshots.sql`                   | SIDAK dashboard forecast snapshots table                                                                                     |
| `20260618100000_add_get_profiler_folder_counts_rpc.sql`                   | RPC `get_profiler_folder_counts(uuid[])`                                                                                     |
| `20260618101000_add_access_groups_count_view.sql`                         | View `v_access_groups_with_item_counts`                                                                                      |
| `20260618102000_add_get_leader_scope_snapshot_rpc.sql`                    | RPC `get_leader_scope_snapshot(uuid, text)`                                                                                  |
| `20260618110000_add_mimo_model_pricing.sql`                               | Add MiMo model pricing                                                                                                       |
| `20260618200000_fix_billing_singleton_upsert.sql`                         | Fix billing singleton upsert                                                                                                 |
| `20260618210000_ai_usage_modality_tokens.sql`                             | AI usage modality token columns                                                                                              |
| `20260618220000_ai_usage_reconciliation_view.sql`                         | AI usage reconciliation view                                                                                                 |
| `20260619090000_telefun_live_per_minute_billing.sql`                      | Telefun live per-minute billing columns                                                                                      |
| `20260622150000_repair_telefun_scoring_lifecycle_contract.sql`            | Repair telefun scoring lifecycle contract                                                                                    |
| `20260630003553_add_current_sidak_profiler_lookup_indexes.sql`            | SIDAK profiler lookup indexes                                                                                                |
| `20260801120000_telefun_openai_webrtc_phase4_durable_lifecycle.sql`       | Additive Telefun WebRTC attempt/transcript/usage/finalization, recording readiness, scoring lock, and service-role RPCs      |
| `20260801142542_telefun_openai_webrtc_phase5_production_hardening.sql`    | Distributed WebRTC lease/quota, rate-limit windows, orphan cleanup, hashed-user metrics, and precise network/orphan outcomes |
| `20260811044655_fix_telefun_realtime_lease_renewal.sql`                   | Repair ambiguous lease-expiry reference and add bounded renewal rejection reasons; hosted production canonical verified      |
| `20260904150000_telefun_scoring_claim_fencing.sql`                        | Embedded API scoring worker lease 300s, claim-token fencing, and additive RPC compatibility signatures                       |
| `20260910000000_simulation_subject_attribution.sql`                       | Persist immutable simulation-subject snapshots across KETIK/PDKT/Telefun and extend the authenticated PDKT mailbox batch RPC |
| `20260910120000_ketik_global_quick_templates.sql`                         | Singleton template cepat KETIK standar, backfill dari admin pertama, dan service-role-only persistence                       |

### 1. `public.profiles`

Menyimpan data profil user yang terintegrasi dengan `auth.users`.

- `id` (UUID, Primary Key): ID user dari Supabase Auth.
- `email` (Text, Unique): Email user.
- `full_name` (Text): Nama lengkap user.
- `role` (Text): Role user (`admin`, `trainer`, `leader`, `agent`).
- `status` (Text): Status akun (`pending`, `approved`, `rejected`).
- `created_at` (Timestamptz): Timestamp pendaftaran akun.
- `is_deleted` (Boolean): Flag untuk soft delete akun.

### 2. `public.results`

Menyimpan hasil simulasi legacy/kompatibilitas dari modul Ketik dan Telefun.

- `id` (UUID, Primary Key): ID unik hasil simulasi.
- `user_id` (UUID): Referensi ke `auth.users(id)`.
- `module` (Text): Nama modul.
- `score` (NUMERIC): Skor hasil simulasi.
- `details` (JSONB): Detail hasil, metadata.
- `created_at`, `updated_at` (Timestamptz): Timestamp.

### 3. Modul Simulasi

- **`ketik_history`**: Riwayat sesi KETIK per user, termasuk skenario, identitas konsumen, messages, dan `simulation_duration` (durasi simulasi dalam menit, nullable untuk backward compatibility).
- **`ketik_session_reviews`**: Hasil review AI per sesi KETIK. Berisi skor, rubrik, dan feedback dalam format JSONB.
- **`pdkt_history`**: Riwayat sesi PDKT per user, email thread, config, dan hasil evaluasi async. Migration `20261016153729_pdkt_history_integrity_privacy` mencabut policy INSERT owner serta privilege INSERT/UPDATE client. SELECT authenticated hanya untuk kolom scalar/evaluasi dengan RLS owner; `config`/`emails` tidak dapat dibaca atau difilter langsung. Backend memverifikasi ID lewat JWT user, membaca snapshot privat dalam batch 100 ID (menghindari batas URL gateway), lalu mengirim proyeksi replay tanpa kunci jawaban/persona/arah penerima. RPC balasan SECURITY DEFINER dan evaluator service-role tetap bekerja. Tidak ada backfill atau penghapusan row; rollback mengembalikan akses lama yang tidak aman. Keberadaan migration tidak membuktikan penerapan remote.
- **`pdkt_mailbox_items`**: Kotak masuk simulasi PDKT yang persisten. Menyimpan inbound email, status (`open`, `replied`, `deleted`), thread, serta snapshot scenario/config. Beberapa snapshot dapat memuat attachment inline yang sama; kontrak list API karena itu hanya memproyeksikan kolom scalar, sedangkan email dibaca secara lazy melalui detail per-id. Sejak migration `20261013120000_pdkt_mailbox_hide_snapshot_columns`, role `authenticated` hanya punya `SELECT` per kolom scalar (RLS `pdkt_mailbox_select_all` tetap): empat kolom JSON (`scenario_snapshot`, `config_snapshot`, `inbound_email`, `emails_thread`) tidak bisa dibaca atau difilter langsung oleh client, karena memuat kunci jawaban, karakter konsumen, dan penerima email. Kolom baru tidak otomatis terbaca client sampai di-grant. API detail membaca email setelah visibilitas lolos lewat JWT user, dan RPC SECURITY DEFINER tidak terdampak.
- **`telefun_history`**: Riwayat sesi TELEFUN per user, termasuk skenario, durasi, URL/path rekaman, skor, feedback, dan Phase 4 recording/scoring readiness state.
- **`telefun_replay_annotations`**: Anotasi AI dan manual untuk fitur Replay Telefun.
- **`user_settings`**: Settings modul yang disimpan per user untuk KETIK, PDKT, dan TELEFUN. Untuk KETIK, `quickTemplates` pada namespace tersimpan menjadi daftar template pribadi pemilik; API menggabungkannya dengan template standar global saat membaca settings.
- **`ketik_global_settings`**: Singleton (`key = 'default'`) yang menyimpan `quick_templates` standar KETIK untuk seluruh user. Tabel memakai RLS deny-by-default, mencabut grant dari `anon`/`authenticated`, dan hanya memberi akses ke `service_role`; endpoint API membatasi mutasi ke role `admin`. Migration melakukan backfill satu kali dari template KETIK milik admin pertama yang memiliki row settings, tanpa menghapus row `user_settings` lama.

#### Phase 4 Telefun WebRTC durable schema (hosted contract and repository artifact)

Migration `20260801120000_telefun_openai_webrtc_phase4_durable_lifecycle.sql` menambahkan kontrak additive berikut:

- `telefun_history.recording_status`, `recording_ready_at`, `recording_error`, dan `scoring_ready_at`. Capture failure diberi error bounded; WebRTC readiness hanya membuka scoring setelah session terminal dan path agent seekable yang exact.
- `telefun_realtime_attempts`: satu attempt per session melalui `UNIQUE(session_id)`, finalization key dan usage request ID unik, state `claimed/brokered/sideband_connected/ending/ended`, hashed provider reference, usage status, dan transcript checkpoint sequence.
- `telefun_realtime_transcript_events`: checkpoint transcript per attempt dengan `UNIQUE(attempt_id, dedupe_key)` dan `UNIQUE(attempt_id, sequence)`, speaker/text/start-time bounded, serta partial-update semantics.
- Trigger/function mencegah penghapusan history atau attempt WebRTC yang masih aktif. Attempt dan transcript tables mengaktifkan RLS, mencabut akses `public`, `anon`, dan `authenticated`, lalu hanya memberi grant ke `service_role`.
- RPC server-only meliputi claim/bind/sideband/checkpoint/finalization/usage, `mark_telefun_recording_uploaded`, `mark_telefun_recording_ready`, `complete_telefun_scoring`, `claim_telefun_scoring`, dan `enqueue_telefun_scoring`. Migration mengirim `NOTIFY pgrst, 'reload schema'` di dalam transaction.
- `complete_telefun_scoring(UUID, NUMERIC, JSONB DEFAULT NULL) RETURNS BOOLEAN` mengambil row lock `FOR UPDATE`. Branch WebRTC memerlukan status `completed`, recording state non-failed, `scoring_ready_at`, dan exact `<user>/<session>/agent_only.seekable.webm`; branch Gemini/legacy OpenAI WebSocket mempertahankan gate lama. Capture failure yang beradu dengan scoring `processing` mengubah scoring WebRTC menjadi `failed`, sehingga completion stale mengembalikan `false`.

Rollback artifact `supabase/rollbacks/rollback_20260801120000_telefun_openai_webrtc_phase4_durable_lifecycle.sql` memulihkan body/signature/grant pre-Phase-4 untuk completion/claim/enqueue sebelum menghapus function/trigger/table dan empat kolom Phase 4. Rollback juga transactional dan mengirim schema reload notification. Hosted production inspection pada 2026-08-10 membuktikan migration Phase 4 dan service-role-only boundary terpasang. Standalone rollback Phase 4 tidak dijalankan; operasi tersebut khusus rollback/reapply Phase 5.

#### Phase 5 Telefun WebRTC distributed schema (hosted contract and repository artifact)

Migration `20260801142542_telefun_openai_webrtc_phase5_production_hardening.sql` menambahkan:

- `telefun_realtime_leases` dengan claim/renew/release atomic, advisory locks untuk cap user/provider, TTL, token hash, dan state cleanup orphan. Lease hilang memicu finalisasi `network_lost`; release bertoken tetap dicoba setelah provider ditutup agar row terminal tidak menunggu sweep.
- `telefun_realtime_rate_limits` dan RPC window atomic untuk scope user/session/provider. Semua RPC/table hanya untuk `service_role`; `public`, `anon`, dan `authenticated` dicabut dan RLS diaktifkan.
- Opaque provider call reference terenkripsi untuk cleanup restart, outcome `network_lost`/`orphaned`, counter duplicate/sideband/missing-usage, serta RPC claim/complete orphan yang mengembalikan cleanup gagal ke state retryable.
- `telefun_realtime_metrics` dengan nama metric allowlisted dan SHA-256 `user_id_hash`; UUID user mentah tidak disimpan di row metric. Missing/unpriceable usage tetap audit state dan tidak dibuat menjadi zero sintetis.

Rollback Phase 5 bersifat transactional dan fail-closed jika row outcome `network_lost`/`orphaned` belum didrain. Pada 2026-08-10, setelah explicit operator authorization dan private backup, stale OpenAI WebRTC lifecycle di database production canonical direkonsiliasi lalu canonical rollback/reapply dijalankan dalam satu transaction. Snapshot row lease/rate-limit/metric dan kolom attempt pulih identik; RLS serta 10 function grant tetap service-role-only; migration-history row tetap tepat satu; baseline history/usage Gemini sebelum/sesudah identik. Bukti ini menutup hosted database subgate, bukan deployment/load/paid-provider gate.

Migration additive `20260811044655_fix_telefun_realtime_lease_renewal.sql`
memperbaiki runtime ambiguity di Phase 5: output field `expires_at` dari
`RETURNS TABLE` sebelumnya bentrok dengan referensi kolom yang tidak
dikualifikasi pada `UPDATE`. Candidate baru memakai row lock dan alias tabel
eksplisit, mempertahankan signature serta service-role-only grant, dan
mengembalikan reason bounded `lease_not_found`, `owner_mismatch`, `inactive`,
`expired`, `invalid_ttl`, atau `renewed`. Rollback companion mempertahankan alias
qualification sambil mengembalikan reason contract lama, sehingga rollback tidak
menghidupkan ambiguity. Forward/rollback/reapply dan privilege matrix lulus pada
PostgreSQL 17 lokal. Pada 2026-08-11 migration diterapkan ke production canonical
setelah fresh exact-function backup dan precondition. Hosted definition, owner,
`SECURITY DEFINER`, empty search path, service-role-only grant, service-role RPC,
anon denial, dan Gemini/non-WebRTC aggregate boundary terverifikasi.

### 4. Modul Profiler (KTP)

- **`profiler_years`**: Daftar tahun database.
- **`profiler_folders`**: Batch atau grup peserta (mendukung struktur folder bertingkat).
- **`profiler_peserta`**: Data detail peserta (NIK, Alamat, Foto, dll).
- **`profiler_tim_list`**: Daftar tim operasional yang tersedia.

### 5. Modul SIDAK (QA Analyzer)

- **`mv_qa_period_summary`**: Materialized view untuk ringkasan KPI dashboard per periode. Dibuat via `011_materialized_view_dashboard.sql` dan dijamin kontraknya via `20260525000200_restore_mv_qa_period_summary_contract.sql`. Direfresh via `refresh_mv_qa_period_summary()`.
  - **Migration chain**: `011` (create MV) → `013` (create refresh function) → `017` (intermediate hardening, revokes from non-service_role) → `20260525000200` (contract restore, DROP CASCADE + recreate, regrants to authenticated+service_role) → `20260526090000` (terminal re-hardening, locks down to service_role only).
  - **Final security posture**: `SELECT` and `EXECUTE` on `mv_qa_period_summary` and `refresh_mv_qa_period_summary()` are granted exclusively to `service_role`. Zero client-side grants after the terminal migration.
- **`qa_dashboard_period_summary`**: Summary KPI per periode per service per folder untuk dashboard SIDAK (Vite cache, menggunakan `folder_id` bukan `folder_key`). Dihasilkan oleh `refresh_qa_dashboard_summary_for_period()`.
- **`qa_dashboard_agent_period_summary`**: Skor dan metrik per agent per periode per service (Vite cache, menggunakan `agent_id`). Dihasilkan oleh `refresh_qa_dashboard_summary_for_period()`.
  - **Akses**: Kedua cache hanya untuk `service_role` sejak `20261130130000_qa_dashboard_summary_lockdown.sql`: RLS aktif tanpa policy dan tanpa grant untuk `anon`/`authenticated`. Pembaca dan penulis yang sah hanya backend (`refreshDashboardSummary` di `apps/api` via `supabaseAdmin`) dan script operator lewat koneksi database langsung. Migration yang sama juga mengunci tabel prod-only `qa_dashboard_indicator_period_summary` (tidak dipakai kode). Rollback berpasangan memulihkan grant dan policy trainer/admin hasil replay, bukan drift prod. Guard: `apps/web/e2e/qa-dashboard-summary-lockdown-api.spec.ts`. Rencana: `plans/markdown/qa-dashboard-summary-lockdown.md`.
  - **Peringatan**: Kolom skor (`final_score`, `non_critical_score`, `critical_score`) pada tabel ini bersifat **non-authoritative** untuk aplikasi read path. Migration refresh awal mengisi literal `0` sebagai placeholder, sehingga skor cache bisa tidak merepresentasikan nilai sebenarnya. Agent detail menghitung skor dari `qa_temuan` melalui scoring engine aplikasi (`PeriodScoringContext`), bukan dari tabel cache ini.
- **`qa_periods`**: Definisi periode audit kualitas.
- **`get_qa_period_usage()`**: RPC backend untuk pemakaian semua periode. Satu
  statement mengagregasi `qa_temuan.period_id` dan
  `qa_service_rule_versions.effective_period_id` secara terpisah. Respons JSONB
  membawa seluruh periode dari tahun dan bulan terbaru, termasuk periode kosong
  dengan hitungan nol. Fungsi menggunakan `STABLE`, `SECURITY INVOKER`, dan
  `search_path` kosong. `EXECUTE` hanya diberikan kepada `service_role` untuk
  panggilan API di balik `sidak.config.manage`.
- **`qa_temuan`**: Data utama audit (Agent, Tim, Temuan, Status). Kolom generated `is_countable` memakai fungsi immutable `app_internal.qa_is_countable` dengan whitespace seperti JavaScript `trim()`. Fungsi ini dapat dijalankan oleh role penulis `authenticated` dan `service_role`, bukan `anon`; skema internal tidak diekspos sebagai RPC. Kolom sudah diterapkan dan paritas data produksi terverifikasi; read path dashboard, heatmap, tren layanan, forecast agen, perbandingan agen, dan laporan EFEK memakainya untuk menghitung temuan. Dashboard mengambil teks catatan hanya untuk baris parameter fokus. Query `select(*)` menyertakan kolom tambahan ini.
- **`qa_indicators`**: Daftar parameter penilaian audit sekaligus **identitas parameter** yang dirujuk `qa_temuan.indicator_id` (FK) dan TNA. Parameter yang ditambahkan ke versi aturan lewat `POST /sidak/rule-versions/:id/indicators` tanpa `legacy_indicator_id` otomatis mendapat master: memakai ulang master dengan kunci unik `(service_type, coalesce(parameter_group, ''), name)` bila ada, atau membuat master baru `is_active = false` (identitas saja, tidak ikut daftar master global). Master `is_active = false` yang tidak lagi dirujuk snapshot maupun temuan dihapus saat snapshot terakhirnya dihapus. `legacy_indicator_id` eksplisit wajib menunjuk master layanan yang sama (422 bila tidak).
- **`qa_service_weights`**: Bobot default per service type.
- **`qa_service_rule_versions`**: Versi rule per service+periode dengan status `draft`, `published`, atau `superseded`.
- **`qa_service_rule_indicators`**: Snapshot indikator per rule version. `legacy_indicator_id` (tanpa FK) memetakan snapshot ke master `qa_indicators`; snapshot lama yang masih `NULL` tidak bisa dicatat sebagai temuan dan ditandai "Belum terhubung" di Input Temuan sampai dipetakan (lihat `plans/markdown/sidak-unmapped-indicator-findings.md`). Query read-only produksi 2026-11-07 (TNA Fase 5 T4): 0 snapshot `NULL` dan 0 mapping menggantung dari 102 snapshot di 10 versi, jadi tidak ada backfill (`plans/markdown/tna-phase-5-t4-report.md`).

#### Cache baris temuan per tahun

Migration `20261123130000_qa_temuan_year_versions.sql` menambah tabel internal
`app_internal.qa_temuan_year_versions(tahun integer PRIMARY KEY, version bigint
NOT NULL, changed_at timestamptz NOT NULL DEFAULT now())`. Tabel tidak mendapat
grant langsung ke role API atau client. Tidak ada backfill: tahun yang belum
mempunyai row berarti versi `0`.

Statement trigger AFTER INSERT/UPDATE/DELETE menaikkan versi sekali per tahun
berbeda yang disentuh statement; UPDATE yang memindahkan temuan menaikkan versi
tahun lama dan baru. Nilai `tahun IS NULL` diabaikan karena kolom tetap nullable
dan trigger `fill_tahun_from_period()` hanya dapat mengisi tahun bila period
yang dirujuk ditemukan. BEFORE TRUNCATE menaikkan semua versi yang ada dan
memasukkan versi awal untuk setiap tahun berisi baris sebelum data dihapus.
Keempat trigger `ENABLE ALWAYS`, sehingga tetap mencatat perubahan saat
`session_replication_role = replica`.

Trigger memakai fungsi `SECURITY DEFINER` dengan `search_path` kosong dan nama
schema-qualified. Penulis `qa_temuan` tidak memerlukan grant baru. RPC
`public.get_qa_temuan_year_version(integer)` juga `SECURITY DEFINER`, memanggil
`app_internal.assert_service_role()` pada awal fungsi, menolak `anon` dan
`authenticated`, dan hanya memberi EXECUTE kepada `service_role`; tahun yang
belum mempunyai row mengembalikan `0`.

API membaca RPC sebelum memindai row tahun dan memeriksa ulang setelah
`SIDAK_TEMUAN_VERSION_CHECK_MS` (default 10.000 ms). Kegagalan RPC menjalankan
satu full scan untuk request itu tanpa menyimpan hasil ke cache; kegagalan scan
tetap diteruskan. Rollback hanya menghapus RPC, trigger, tabel versi turunan,
dan fungsi trigger; data temuan tidak berubah.

#### Apply produksi 2026-11-23 (year versions)

- Disetujui Fajar. Preflight read-only: versi terakhir `20261123120000`, migration `20261123130000` belum tercatat, tabel versi dan RPC belum ada; total 8.794 baris `qa_temuan`, 0 baris dengan `tahun IS NULL`.
- `supabase db query --linked -f supabase/migrations/20261123130000_qa_temuan_year_versions.sql`, lalu `supabase migration repair --linked --status applied 20261123130000`; keduanya exit 0 (timestamp UTC persis tidak dicatat).
- Readback read-only: migration tercatat; tabel `app_internal.qa_temuan_year_versions` ada dengan 0 row; trigger `qa_temuan_year_version_{insert,update,delete,truncate}` semuanya `ENABLE ALWAYS` (`A`); `anon` dan `authenticated` tidak memiliki `EXECUTE` pada `get_qa_temuan_year_version`, `service_role` memiliki; total tetap 8.794 baris.
- Migration diterapkan sebelum kode API di-push, karena push ke `main` langsung men-deploy API produksi Railway.

#### Apply produksi 2026-11-09

- Disetujui Fajar. Preflight read-only: versi terakhir `20261109120000`, migration `20261109210000` belum tercatat, kolom dan fungsi belum ada; total 8.519 baris.
- `supabase db query --linked -f supabase/migrations/20261109210000_qa_temuan_is_countable.sql` (15:05:44 UTC), lalu `supabase migration repair --linked --status applied 20261109210000` (15:05:52 UTC).
- Readback read-only: migration tercatat; kolom generated boolean dan fungsi immutable dengan `search_path` kosong ada; `anon` tidak memiliki `EXECUTE`, `authenticated` dan `service_role` memiliki `EXECUTE`; total tetap 8.519, dengan 5.229 baris countable.
- Paritas: sebelum apply 0 perbedaan dari 8.519 baris; sesudah apply 0 perbedaan dari 8.519 baris, termasuk 4 baris Unicode.

**Dashboard Summary Refresh**: Fungsi `refresh_qa_dashboard_summary_for_period(p_period_id, p_folder_key)` didesain ulang agar kompatibel dengan Vite schema — menggunakan `folder_id` dan `agent_id` pada cache tables. Fungsi ini juga diinvoke oleh `scripts/database-parity/sidak-post-sync-verify.mjs --refresh-summaries` untuk backfill summary seluruh periode. Fungsi ini `SECURITY DEFINER`; sejak `20261130130000` `EXECUTE` hanya dimiliki `service_role` (dicabut dari `PUBLIC`, `anon`, `authenticated`), jadi klien tidak bisa memanggilnya lewat PostgREST. Refresh dari aplikasi berjalan lewat `POST /sidak/dashboard/refresh-summary` (trainer/admin).

**Soft-delete Exclusion**: Queries dashboard SIDAK (`getDashboardData`, `getAgents`, `getDataReportRows`) secara otomatis mengecualikan peserta yang masih terhubung melalui `profiler_peserta.akun_id` ke profile soft-deleted (`is_deleted=true`) atau inactive (`status=inactive`), kecuali `show_archived=true` dikirim sebagai query param. Archive tahun/folder Profiler adalah organisasi historis, bukan penanda soft-delete peserta.

### 6. Admin & Access Control

- **`access_groups`**: Definisi access group (nama, deskripsi, scope_type, is_active).
- **`access_group_items`**: Item scope individual (field_name: `peserta_id`, `batch_name`, `tim`, `service_type`).
- **`leader_access_requests`**: Request approval per leader per module.
- **`leader_access_request_groups`**: Join table: satu approved request bisa memiliki >1 access group.
- **`activity_logs`**: Log aktivitas append-only. Ditulis hanya oleh backend lewat `logActivity()` (service role) dan trigger SECURITY DEFINER `log_ketik/pdkt/telefun_activity`; dibaca lewat API admin. Migration `20261130120000_activity_logs_lockdown.sql` menghapus semua policy tabel (termasuk policy drift prod yang membuat setiap user login bisa membaca dan menghapus log semua user) dan mencabut semua grant dari `PUBLIC`, `anon`, dan `authenticated`. Rollback berpasangan memulihkan grant dan policy `004_admin_core.sql`, bukan drift. Rencana: `plans/markdown/activity-logs-lockdown.md`.
- **`transition_leader_access(uuid,uuid,text,uuid[],text)`**: RPC backend untuk approve/reject/revoke/reassign dalam satu transaksi; expected status dan row lock menjaga perubahan status/grup tetap konsisten. Guard service-role di awal fungsi; actor aktif, larangan self-approve/reassign, grup aktif, dan konflik ditolak. Migration `20261108000000_leader_access_transitions.sql` wajib diterapkan sebelum API baru. Tidak mengubah grant/RLS tabel untuk penulis lain.

Migration `20261107181115_sidak_atomic_rule_publish.sql` dan `20261108000000_leader_access_transitions.sql` diterapkan ke produksi canonical pada **2026-11-08** dengan izin Fajar, masing-masing melalui `supabase db query --linked -f` lalu `migration repair --status applied` untuk versi yang sama. Katalog membuktikan body kedua RPC identik dengan file teruji lokal, guard service-role tidak berubah, `search_path` kosong, dan dua versi history tercatat. Verifikasi remote tidak memanggil RPC bisnis; empat warning advisor EXECUTE mengikuti pola guard internal wajib. Perintah, hash, dan batas bukti: [hasil lanjutan state machine](../advisor-plans/hasil-lanjutan-state-machine-2026-11-08.md#apply-remote-berizin--8-november-2026).

### 7. Monitoring AI Usage & Billing

- **`mv_qa_period_summary`**: Materialized view untuk ringkasan KPI dashboard SIDAK per periode. Dipelihara secara terpisah; endpoint dashboard utama menghitung ringkasan secara real-time dari data temuan mentah via scoring engine aplikasi.
- **`ai_usage_logs`**: Log 1 baris per AI call (sukses maupun gagal/timeout). Menyimpan `request_id`, `user_id`, `provider`, `model_id`, `module`, `action`, token, harga, kurs, estimasi biaya, `status` (success/failed/timeout), dan `error_message`.
- **`ai_pricing_settings`**: Harga token input/output per model kanonik.
- **`ai_billing_settings`**: Singleton table — tepat 1 baris (`key='default'`) menyimpan nilai kurs global USD ke IDR. Admin/trainer update via upsert, langsung berlaku untuk semua pengguna. Memiliki fallback legacy untuk kompatibilitas sebelum migrasi `20260618200000`.

#### Target schema: realtime modality dan cached usage

Bagian ini adalah **kontrak target additive** untuk task migration Telefun dual-provider; kolom target belum tersedia pada fase dokumentasi ini. Schema saat ini tetap memakai flat pricing `input_price_usd_per_million` / `output_price_usd_per_million`, ditambah snapshot modality non-cached yang sudah ada pada `ai_usage_logs`.

Target `ai_pricing_settings` menambah rate nullable/default-compatible berikut:

| Kelompok | Kolom target                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------- |
| Text     | `input_text_price_usd_per_million`, `cached_input_text_price_usd_per_million`, `output_text_price_usd_per_million`    |
| Audio    | `input_audio_price_usd_per_million`, `cached_input_audio_price_usd_per_million`, `output_audio_price_usd_per_million` |

Target `ai_usage_logs` mempertahankan snapshot provider/model yang dinamis pada `provider` dan `model_id`, lalu menambah snapshot cached berikut untuk rekonsiliasi:

- `cached_input_text_tokens` dan `cached_input_audio_tokens` — jumlah cached input dari usage upstream; nullable membedakan metadata tidak tersedia dari nilai nol.
- `cached_input_text_price_usd_per_million` dan `cached_input_audio_price_usd_per_million` — rate aktif yang disalin ke row usage saat request terjadi.
- Snapshot modality/rate non-cached yang sudah ada (`input_text_*`, `input_audio_*`, `output_text_*`, `output_audio_*`) tetap digunakan bersama kolom cached baru.
- `raw_usage_metadata` menyimpan payload usage ter-normalisasi untuk audit; dedupe OpenAI dilakukan berdasarkan response ID sebelum insert/final aggregation, bukan dengan menggandakan row.

Kompatibilitas wajib:

- Kolom flat `input_price_usd_per_million` dan `output_price_usd_per_million` **tidak dihapus**. Model legacy dan reader lama tetap dapat memakai kontrak dua-rate.
- Migration harus additive dan idempotent. Historical row tidak di-backfill dengan token atau rate rekaan.
- Nilai provider/model/rate pada `ai_usage_logs` adalah snapshot saat usage diterima; perubahan editor harga berikutnya tidak mengubah histori.
- Jika OpenAI tidak mengirim usage, sistem tidak mengarang token/biaya dan tidak memakai fallback biaya Gemini.
- Grant/RLS tabel pricing dan usage tetap server-side sesuai boundary yang sudah berlaku.

## Keamanan Data (Explicit Grants & RLS Policies)

Sistem otorisasi data kami menggabungkan dua lapisan pertahanan utama: **Explicit Data API Grants** pada tingkat tabel/fungsi dan **Row Level Security (RLS)** pada tingkat baris.

### 🔒 Lapisan 1: Hak Akses Eksplisit (Explicit Data API Grants)

Berdasarkan mitigasi keamanan terbaru, seluruh hak akses bawaan yang luas (`GRANT ALL ON ... TO anon, public`) telah **dicabut secara permanen**.

- **Peran `anon` dan `public`:** Tidak memiliki akses `SELECT`, `INSERT`, `UPDATE`, atau `DELETE` pada tabel aplikasi apa pun, termasuk materialized views (`mv_qa_period_summary`).
- **Peran `authenticated`:** Diberikan hak akses secara terperinci (granular) hanya pada tabel-tabel yang berinteraksi dengan pengguna aktif. Tabel internal tingkat sistem seperti `ai_usage_logs`, `ai_pricing_settings`, dan `ai_billing_settings`, serta materialized view `mv_qa_period_summary` (setelah terminal re-hardening migration `20260526090000`) sepenuhnya **tertutup** dari akses client (_zero client-side grants_) dan hanya dapat dimanipulasi/dibaca melalui klien admin di sisi backend (Hono API menggunakan `service_role`).
- **Remote Procedure Calls (RPC):** Hak eksekusi (`EXECUTE`) umumnya dibatasi ke peran `authenticated` atau `service_role`. Pengecualian eksplisit lima RPC TNA memakai guard service-role di dalam fungsi, bukan penolakan ACL; lihat bagian TNA di bawah. Fungsi refresh materialized view `refresh_mv_qa_period_summary()` dibatasi khusus untuk `service_role` (dipertegas setelah contract restore oleh migration `20260526090000`). Seluruh Phase 4 lifecycle/recording/scoring RPC di migration `20260801120000` secara eksplisit revoke dari `public`, `anon`, dan `authenticated`, lalu grant hanya ke `service_role`.

### 🛡️ Lapisan 2: Row Level Security (RLS)

Setelah pengguna lolos dari lapisan hak akses tabel, RLS memastikan mereka hanya dapat melihat atau memodifikasi baris data yang menjadi haknya. RLS diaktifkan di seluruh tabel tanpa terkecuali.

| Tabel                                  | Role: Agent                                                                 | Role: Leader                                                                | Role: Trainer/Admin                                           |
| -------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `profiles`                             | Update (full_name only), Read (Own); baris dibuat trigger signup            | Update (full_name only), Read (Own); baris dibuat trigger signup            | Read (All); mutasi via Admin Client (service role)            |
| `results`                              | Read/Write (Own)                                                            | Read (Team)                                                                 | Read/Update (All)                                             |
| `profiler_years`                       | No Access                                                                   | Read (Approved KTP scope only)                                              | Full CRUD Access                                              |
| `profiler_folders`                     | No Access                                                                   | No Access (backend service-role, scope `batch_name`)                        | Full CRUD Access                                              |
| `profiler_tim_list`                    | No Access                                                                   | Read (Scoped via `tim`)                                                     | Full CRUD Access                                              |
| `profiler_peserta`                     | No Access (KTP sendiri via backend `GET /profiler/me`)                      | No Access (backend service-role, scope KTP)                                 | Full CRUD Access                                              |
| `tna_*`                                | SELECT 0 baris; DML ditolak                                                 | SELECT 0 baris; DML ditolak                                                 | SELECT; tulis via RPC service-role                            |
| `qa_periods`                           | Read (All)                                                                  | Read (All)                                                                  | Full CRUD Access                                              |
| `qa_indicators`                        | Read (All)                                                                  | Read (All)                                                                  | Full CRUD Access                                              |
| `qa_temuan`                            | No Access (backend service-role)                                            | No Access (backend service-role, scope SIDAK)                               | Full CRUD Access                                              |
| `ketik_history`                        | Read/Delete (Own); insert melalui backend                                                     | No Access                                                                   | No Access                                                     |
| `pdkt_history`                         | Read scalar/evaluation (Own); delete via API, insert/update via RPC/backend | Read scalar/evaluation (Own); delete via API, insert/update via RPC/backend | Read scalar/evaluation (Own); monitoring/mutation via backend |
| `user_settings`                        | Full CRUD (Own)                                                             | Full CRUD (Own)                                                             | Full CRUD (Own)                                               |
| `ketik_session_reviews`                | Read (Own)                                                                  | No Access                                                                   | Read/Delete (Trainer/Admin)                                   |
| `pdkt_mailbox_items`                   | Read/Update (Own)                                                           | Read (Scoped)                                                               | Read/Delete (Trainer/Admin)                                   |
| `telefun_replay_annotations`           | Read/Insert (Own)                                                           | No Access                                                                   | Read/Insert (via server action)                               |
| `access_groups` / `access_group_items` | No Access                                                                   | No Access                                                                   | Full CRUD (Admin/Trainer)                                     |
| `leader_access_requests`               | No Access                                                                   | Read/Insert (Own)                                                           | Full CRUD (Admin/Trainer)                                     |
| `qa_dashboard_period_summary`          | No Access                                                                   | No Access                                                                   | No Access (backend service-role only)                         |
| `qa_dashboard_agent_period_summary`    | No Access                                                                   | No Access                                                                   | No Access (backend service-role only)                         |

**Catatan baca `qa_temuan`, `profiler_peserta`, `profiler_folders`:**

- Replay migration repo memberi ketiga tabel `read_admin_trainer` (dari `015_tighten_sidak_rls.sql`) dan `write_trainer`, keduanya admin/trainer. Agent dan leader membaca lewat backend dengan service-role plus scope, bukan lewat JWT sendiri.
- Prod sempat tetap membawa `read_all` (`auth.role() = 'authenticated'`) dari `001` dan tanpa `read_admin_trainer`, sehingga setiap user login bisa membaca semua temuan dan data pribadi peserta lewat PostgREST. Migration `20261130140000_sidak_profiler_read_all_lockdown.sql` menghapus `read_all` dan memasang ulang `read_admin_trainer`; guard-nya `apps/web/e2e/sidak-profiler-read-lockdown-api.spec.ts`.
- Prod juga punya policy yang tidak ada di migration repo dan sengaja tidak disentuh: "Leaders can view profiler_peserta" (`leader_can_access_peserta(id, 'ktp')`), "Leaders can view qa_temuan" (`leader_can_access_sidak_temuan`), "Agents can view own qa_temuan" (lewat `profiler_peserta.email_ojk`), dan "Trainers can manage …" (`get_auth_role()`). Fungsi `get_auth_role`, `leader_can_access_peserta`, dan `leader_can_access_sidak_temuan` juga hanya ada di prod (SECURITY DEFINER). Tidak ada jalur aplikasi yang memakainya.
- Sejak `20261201090000`, fungsi prod-only itu (beserta `is_approved_trainer`, `is_super_admin`, `leader_has_scope_value`, RPC SIDAK lama, dan `get_upcoming_birthdays`) tidak bisa di-EXECUTE `anon`. `authenticated` tetap memegang EXECUTE: policy prod-only di atas (semuanya `TO authenticated`) memanggil `get_auth_role` dan `leader_can_access_*`, dan fungsi lainnya bisa saja punya pemanggil di luar repo; fungsi itu INVOKER (RLS tetap berlaku) atau DEFINER yang hanya memeriksa pemanggilnya sendiri. Satu-satunya policy `TO public` yang memanggil fungsi ini, "Manage Profiler Foto", ikut dihapus. `publish_rule_version` hanya untuk `service_role`. Enam tabel prod-only tanpa policy (`ketik_personas`, `ketik_scenarios`, `pdkt_scenarios`, `qa_findings`, `qa_indicators_backup`, `qa_temuan_backup`) tidak lagi punya grant ke `anon`/`authenticated`; datanya tidak diubah. Di replay bersih objek-objek ini tidak ada, jadi blok itu no-op.

**Catatan Proteksi `profiles`:**

- Profil signup dibuat trigger `handle_new_user` (`20261201110000`) dalam transaksi yang sama dengan user Auth. `role` diambil dari metadata signup `requested_role` hanya bila nilainya `agent`, `leader`, atau `trainer`; nilai lain (termasuk `admin`) dan nilai kosong menjadi `agent`. `status` selalu `pending`; kunci metadata lain diabaikan. Form "Minta Akses Baru" (`AuthModal`) mengirim `requested_role` dan tidak menulis `profiles`. Tidak ada policy INSERT, jadi setiap insert langsung dengan JWT user mendapat `42501`. Peran ini hanya permintaan; approval admin menentukan peran akhir. Guard: `apps/web/e2e/auth-signup-requested-role.spec.ts` dan `auth-signup-requested-role-api.spec.ts`. Rencana: `plans/markdown/signup-requested-role.md`.
- Self-update dibatasi ke kolom `full_name`: `authenticated` hanya punya grant UPDATE kolom `full_name` (`016_harden_profiles_rls.sql`), dan `profiles_update_own` memakai `USING`/`WITH CHECK` `auth.uid() = id`.
- Mutasi manajerial (change status/role/soft-delete) memakai admin client di backend yang bypass RLS via service role, setelah validasi caller.
- **SELECT membutuhkan RLS policies** — table grant `SELECT` saja tidak cukup. Policy repo: `profiles_select_own` (profil sendiri) dan `profiles_select_admin` (admin/trainer via `is_admin_or_trainer()`). Leader dan agent hanya membaca profil sendiri lewat JWT; pembacaan lintas user oleh leader berjalan di backend dengan service role.
- Migration `008_profile_admin_policies.sql` menambahkan `profiles_select_admin` dan `profiles_update_admin` untuk defense-in-depth via user JWT (sebelumnya hanya via service_role).
- Drift prod (audit 2026-12-01): `authenticated` punya UPDATE seluruh tabel (efek `016` tidak ada), sehingga user bisa mengganti `email` sendiri, dan ada policy prod-only "Admins/Trainers/Leaders can view all profiles", "Users can view own profile", "Users can update own display name", serta `profiles_insert_policy` tanpa batas role/status. Migration `20261201090000_profiles_photo_function_drift_lockdown.sql` mengembalikan grant `016`, menghapus policy prod-only itu, dan mengodifikasi policy insert pending; `20261201110000` menghapus policy insert itu lagi setelah profil signup dibuat trigger. Guard: `apps/web/e2e/profiles-photo-function-lockdown-api.spec.ts`. Rencana: `plans/markdown/profiles-photo-function-drift-lockdown.md`.

**Catatan drift Telefun (diterima, 2026-10-06):**

- Repo mendefinisikan policy owner-only untuk `telefun_coaching_summary` (SELECT) dan `telefun_replay_annotations` (SELECT/INSERT/DELETE) di `20260523000000_telefun_parity_extensions.sql`. Baris tabel di atas mencerminkan kontrak repo itu.
- Preflight read-only remote (2026-10-06, lihat `docs/auth-rbac.md` § Preflight migrasi remote) menemukan **tidak ada policy apa pun** untuk kedua tabel, sementara RLS aktif. Efeknya deny-all untuk akses via user JWT. Tidak ada migrasi di repo yang menghapusnya.
- Drift ini **diterima** karena seluruh akses kedua tabel lewat service-role di backend: `apps/api/src/routes/telefun/annotations.ts`, `routes/telefun/recordings.ts`, `lib/telefun-analysis.ts` (RPC `upsert_telefun_coaching_summary`), `services/monitoring-review-service.ts`, dan `services/monitoring-history-service.ts`. Frontend dan `apps/telefun` tidak menyentuh kedua tabel. Otorisasi ditegakkan di aplikasi (`requireCapability` + `can()`), bukan RLS.
- **Aturan:** jangan membaca/menulis kedua tabel dengan user client (`createUserClient`) sebelum policy owner-only dipulihkan lewat migrasi dan dibuktikan dengan E2E pada DB disposable. Tanpa itu, hasilnya diam-diam kosong di remote meski lulus di lokal.

**Catatan Monitoring AI Usage:**

- `leader` hanya mendapatkan visibilitas usage monitoring dari backend API yang sudah di-gate role.
- Editor pricing dan kurs hanya tersedia untuk `trainer` dan `admin`.
- **Category Breakdown**: API `/ai/usage/summary` sekarang menyediakan rincian penggunaan per kategori (`simulation`, `review`, `uncategorized`), memungkinkan frontend menampilkan rincian biaya simulasi vs penilaian AI secara akurat.
- Akses aplikasi untuk permukaan monitoring dijelaskan lebih detail di `docs/auth-rbac.md` dan `docs/MONITORING_TOKEN_USAGE_BILLING.md`.

## TNA — Training Needs Analysis (Fase 1)

Sumber schema: `supabase/migrations/20261008120000_tna_phase1.sql`. Artefak ini telah diuji pada Supabase lokal. **Diterapkan ke produksi `ruosnjmtywcrghjgqugz` pada 2026-10-08** dengan izin Fajar: hanya file ini lewat `supabase db query --linked -f`, lalu `supabase migration repair --status applied 20261008120000` (bukan `db push`, karena riwayat remote memuat versi lain yang belum sinkron). Verifikasi hanya-baca pasca-apply: 4 tabel, 7 program, 5 fungsi `public.tna_*`, 6 fungsi `tna_internal`, RLS aktif, `authenticated` punya EXECUTE tetapi tanpa INSERT dan tanpa USAGE `tna_internal`, versi tercatat. Guard RPC tidak diuji dengan pemanggilan di produksi. Komentar baris pertama file migrasi ("Apply locally only…") historis dan sengaja tidak diubah setelah apply.

| Tabel public            | Data dan batas penting                                                                                                                                                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tna_programs`          | Katalog seed tujuh program: code unik, nama/deskripsi, gap, klaster pemicu, layanan, modul simulasi, flag aktif. Sejak Fase 5 dikelola di tab Katalog program (lihat [Fase 5](#tna--katalog-program-fase-5)).                                                                                               |
| `tna_needs`             | Layanan, FK parameter master `qa_indicators`, FK periode `qa_periods` (keduanya RESTRICT), pembanding 1–6, snapshot metrik saat validasi, klaster dugaan/tervalidasi, catatan 10–2000 karakter, gap/outcome, actor dan waktu. UPDATE ditolak trigger (append-only pada jalur aplikasi).                     |
| `tna_plans`             | FK kebutuhan/program RESTRICT, judul, intervensi, jadwal (`end >= start`, evaluasi sesudah end), target 0–100, status, snapshot baseline, waktu aktivasi/pembatalan, actor, `updated_at`. Partial unique `uq_tna_plans_open_need` pada need dengan status selain dibatalkan: maksimal satu rencana terbuka. |
| `tna_plan_participants` | FK plan CASCADE, FK peserta SET NULL, snapshot nama/tim, `baseline_findings` nonnegatif dan `was_affected`. Unik plan/peserta. Penghapusan profil boleh men-null-kan FK tanpa mengubah snapshot/baseline.                                                                                                   |

Indeks pencarian: kebutuhan layanan/periode, status rencana, dan peserta per plan. Status yang dicadangkan `evaluasi`/`selesai` belum memiliki transisi Fase 1; hanya draft → aktif/dibatalkan dan aktif → dibatalkan. Transisi evaluasi ditambahkan di [Fase 2](#tna--evaluasi-pasca-training-fase-2).

### RLS dan batas tulis

Keempat tabel mengaktifkan RLS. `PUBLIC`/`anon` tidak mendapat hak tabel; `authenticated` hanya SELECT dengan policy `public.is_admin_or_trainer()`. JWT admin/trainer membaca seluruh TNA; leader/agent mendapat nol baris. Tidak ada policy/grant INSERT/UPDATE/DELETE bagi pengguna, termasuk admin/trainer. Backend membaca menggunakan JWT pengguna; `service_role` mendapat hak tabel untuk mutasi RPC setelah otorisasi API, bukan sebagai jalur baca TNA atau QA.

Kelima entry point public adalah `SECURITY DEFINER`, memakai `search_path = public, tna_internal`, memanggil `tna_internal.assert_service_role()` sebelum validasi bisnis dan `require_actor()` yang memeriksa profil admin/trainer aktif, bukan deleted:

- `tna_create_need(uuid,jsonb)` — menyimpan snapshot validasi hasil hitungan backend dan memeriksa parameter master layanan.
- `tna_create_plan(uuid,jsonb,jsonb)` — kebutuhan training, program aktif, INSERT plan + roster atomik.
- `tna_update_draft_plan(uuid,uuid,timestamptz,jsonb,jsonb)` — row lock, status draft, revision `expected_updated_at`, edit dan penggantian penuh roster atomik.
- `tna_activate_plan(uuid,uuid,timestamptz,jsonb,jsonb)` — row lock/revision, baseline audited dengan temuan > 0, salah satu target membaik, roster baseline cocok; membekukan populasi dan temuan peserta dalam transaksi sama.
- `tna_cancel_plan(uuid,uuid,timestamptz)` — conditional update status/revision; konflik tidak mengubah data.

Snapshot tidak dihitung oleh SQL: TypeScript menghitung semua QA terpaginasikan dengan tiga bucket SIDAK, lalu hanya backend boleh mengirimnya. Payload metrik/actor klien tidak dipercaya. Snapshot validasi disimpan saat validasi; baseline populasi + peserta dibekukan saat aktivasi, bukan saat create draft. Pratinjau draft tetap live. `validation_drift` mencatat selisih findings/auditedAgents dari snapshot validasi.

### Schema privat dan trigger

`tna_internal` tidak diekspos PostgREST; USAGE schema dicabut dari PUBLIC/anon/authenticated, dan akses langsung fungsi helper dicabut juga dari service-role. Fungsi public yang berjalan sebagai owner memanggil helper internal. Fungsi `assert_service_role()` memeriksa role dari claims JWT PostgREST terverifikasi, bukan `current_user`/`session_user` milik SECURITY DEFINER. Claims kosong, hilang, malformed, atau bukan service-role gagal dengan SQLSTATE `42501`, pesan `TNA_FORBIDDEN`.

- `tna_need_immutable` → `guard_need`: menolak UPDATE kebutuhan.
- `tna_plan_guard` → `guard_plan`: state awal draft tanpa baseline/timestamp transisi; identitas immutable; edit field hanya draft; transisi Fase 1 saja; baseline/activated_at tidak boleh diubah sesudah aktivasi. Revision bergerak monoton dengan clock timestamp, minimal +1 mikrodetik.
- `tna_participant_guard` → `guard_participant`: identitas baris immutable; roster boleh berubah hanya draft tanpa baseline. Pada aktivasi, hanya pengisian baseline NULL → nilai final dibolehkan dengan marker transaction-local `tna.activating_plan` yang cocok dengan parent aktif; field lain tidak berubah. Marker tidak bisa membuka INSERT/DELETE atau menimpa baseline yang sudah terisi, dan RPC membersihkannya pada sukses/kegagalan. Pengecualian hanya cleanup FK peserta dan cascade setelah parent dihapus, bukan endpoint delete aplikasi.
- `replace_participants`: validasi array 1–200 peserta unik yang ada; DELETE/INSERT roster dalam transaksi pemanggil sehingga kegagalan rollback seluruh plan/roster.

### Mengapa guard, bukan REVOKE EXECUTE?

Image Supabase Postgres lokal 17.6.1.x pernah crash (`signal 11`) ketika PostgREST memanggil fungsi public yang EXECUTE-nya dicabut. Lima entry point TNA sengaja tetap EXECUTE untuk anon/authenticated/service_role; **grant ini bukan izin bisnis**. Guard pertama menolak caller biasa secara normal, tanpa menyentuh data. Jangan mengganti guard dengan pencabutan EXECUTE pada entry point public tanpa investigasi dan persetujuan terpisah. Bukti/alasan: [investigasi crash](../plans/markdown/tna-postgres-crash-investigation.md), [rencana rev. 7 K6](../plans/markdown/tna-phase-1.md), upstream supabase/postgres #2377/#2495 dan supabase/supabase #50900. Jika guard test memicu signal 11/PGRST001, berhenti; jangan mengulang untuk memaksa hijau.

Bukti API lokal RLS/guard/atomisitas/baseline dan batas verifikasi UI: [laporan T6](../plans/markdown/tna-phase-1-t6-report.md). Akses leader membutuhkan rancangan scope dan RLS baru; tidak boleh hanya menambah role ke capability.

## TNA — Evaluasi pasca-training (Fase 2)

Sumber schema: `supabase/migrations/20261011130000_tna_phase2_evaluation.sql` (fondasi evaluasi) dan `supabase/migrations/20261012150000_tna_need_previous_plan.sql` (writer tautan K15), masing-masing dengan rollback berpasangan di `supabase/rollbacks/`. Keduanya diuji di Supabase lokal (replay bersih, rollback, regresi API). **Diterapkan ke produksi `ruosnjmtywcrghjgqugz` pada 2026-10-14** dengan izin Fajar, mengikuti prosedur di bawah; lihat [catatan apply](#apply-produksi-2026-10-14). Kontrak: [rencana Fase 2](../plans/markdown/tna-phase-2.md).

| Tabel                   | Tambahan Fase 2                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tna_plans`             | `evaluation_period_id` (FK `qa_periods`, RESTRICT), `evaluation_started_at`, `evaluation_snapshot` (objek JSON), `verdict`, `conclusion_note` (10–2000), `follow_up`, `completed_at`, `cancel_reason` (10–1000). CHECK `tna_plan_evaluation_lifecycle`: `evaluasi` wajib punya periode + waktu mulai; `selesai` wajib punya seluruh hasil; hasil hanya ada pada `selesai`. |
| `tna_plan_participants` | `baseline_sessions` (diisi saat aktivasi rencana baru), `eval_findings`, `eval_sessions`, `audited_in_eval`. CHECK: peserta tidak diaudit menyimpan `NULL`, bukan nol.                                                                                                                                                                                                     |
| `tna_needs`             | `previous_plan_id` (FK `tna_plans`, RESTRICT) untuk validasi ulang setelah rencana `selesai` dengan tindak lanjut `perlu_rencana_lanjutan`.                                                                                                                                                                                                                                |

Indeks baru: `idx_tna_plans_status_evaluation_due (status, evaluation_due_date)` untuk daftar jatuh tempo. `uq_tna_plans_open_need` dan CHECK status tidak berubah; satu kebutuhan tetap hanya punya satu rencana non-batal, sehingga rencana lanjutan selalu lewat kebutuhan baru.

### Transisi dan RPC

Transisi yang diizinkan trigger: draft → aktif/dibatalkan, aktif → evaluasi/dibatalkan, evaluasi → selesai/dibatalkan. `selesai` dan `dibatalkan` final. Semua entry point memakai pola Fase 1: `SECURITY DEFINER`, guard `assert_service_role()` lalu `require_actor()`, row lock, dan revision `expected_updated_at` (`TNA_PLAN_STALE`).

- `tna_start_plan_evaluation(uuid,uuid,timestamptz,uuid)` — hanya `aktif`; menolak sebelum `evaluation_due_date` menurut tanggal Asia/Jakarta (`TNA_EVALUATION_NOT_DUE`); periode harus sesudah bulan `end_date` (`TNA_EVALUATION_PERIOD_INVALID`).
- `tna_update_evaluation_period(uuid,uuid,timestamptz,uuid)` — ganti periode selama `evaluasi`, validasi periode sama.
- `tna_complete_plan(uuid,uuid,timestamptz,jsonb,jsonb,text,text,text)` — menerima snapshot dan nilai peserta yang dihitung backend, memvalidasi bentuk snapshot secara ketat, menolak `no_audit` (`TNA_EVALUATION_NO_AUDIT`), menghitung ulang verdict dari populasi vs target dan menolak bila berbeda, mencocokkan seluruh roster, lalu membekukan hasil dalam satu transaksi.
- `tna_cancel_plan(uuid,uuid,timestamptz,text)` (overload baru) — draft boleh tanpa alasan; `aktif`/`evaluasi` wajib alasan 10–1000 karakter. Body fungsi tiga argumen lama diganti: hanya draft, dan `aktif`/`evaluasi` ditolak `TNA_CANCEL_REASON_REQUIRED`.
- `tna_activate_plan` — signature lima argumen sama; menerima `baseline_sessions` opsional per peserta. Rencana aktif dari Fase 1 tanpa nilai ini tetap valid; evaluasi menandai sesi baseline sebagai hasil hitung ulang.
- `tna_create_need` — signature sama; `previous_plan_id` opsional divalidasi atomik: UUID valid, rencana `selesai` dengan `follow_up = perlu_rencana_lanjutan`, layanan dan indikator sama (`TNA_PREVIOUS_PLAN_INVALID`).

SQL tidak menghitung metrik evaluasi. Backend menghitung populasi, kohort, drift, dan peserta memakai mesin metrik Fase 1; database hanya memvalidasi bentuk dan konsistensi verdict.

### Guard dan helper

- `guard_plan` memperluas aturan Fase 1: periode evaluasi dan waktu mulai hanya berubah lewat marker transaction-local `tna.evaluation_period_plan`; hasil evaluasi dan nilai peserta hanya terisi lewat marker `tna.completing_plan`; seluruh field evaluasi immutable setelah `selesai`; pembatalan dari `aktif`/`evaluasi` wajib alasan. Cek jatuh tempo WIB diulang di trigger.
- `guard_participant` hanya mengizinkan pengisian nilai evaluasi NULL → final saat completion; peserta rencana `selesai` immutable.
- Helper baru `tna_internal.valid_eval_period` dan `tna_internal.validate_evaluation_snapshot` dipanggil RPC dan trigger. Fondasi Fase 2 memberi `service_role` USAGE pada `tna_internal` agar UPDATE privileged langsung melewati validasi trigger yang sama. Berbeda dari helper Fase 1, kedua helper baru ini memakai EXECUTE default; anon/authenticated tetap tidak bisa memanggilnya karena tidak punya USAGE schema dan `tna_internal` tidak diekspos PostgREST.
- Empat fungsi public baru/overload tetap EXECUTE untuk anon/authenticated/service_role dengan guard pertama, sesuai alasan crash di atas. Jangan mencabut EXECUTE.

### Rilis dan rollback

Prosedur produksi hanya dengan izin eksplisit Fajar, mengikuti pola Fase 1 karena riwayat migrasi remote tidak sinkron:

1. Cek read-only jumlah rencana `aktif` (kandidat evaluasi pertama).
2. Terapkan satu file per migrasi dengan urutan `20261011130000` lalu `20261012150000` (`supabase db query --linked -f <file>`), lalu `supabase migration repair --status applied <versi>` untuk masing-masing. **Bukan** `supabase db push`.
3. Deploy API + web segera sesudahnya. Schema baca Fase 1 menerima kolom tambahan, tetapi selama jeda ini pembatalan rencana `aktif` dari API lama gagal karena fungsi tiga argumen sekarang mewajibkan alasan.

Rollback: kembalikan deploy aplikasi terlebih dahulu, lalu jalankan `rollback_20261012150000_tna_need_previous_plan.sql` sebelum `rollback_20261011130000_tna_phase2_evaluation.sql`. Rollback fondasi **fail-closed** (`TNA_PHASE2_ROLLBACK_DATA_PRESENT`) bila sudah ada data Fase 2 apa pun: rencana `evaluasi`/`selesai`, field evaluasi, `cancel_reason`, `previous_plan_id`, atau `baseline_sessions` peserta. Karena setiap aktivasi sesudah deploy mengisi `baseline_sessions`, rollback database praktis hanya mungkin sebelum ada aktivasi atau pembatalan beralasan; sesudah itu pilih rollback aplikasi saja atau perbaikan maju.

#### Apply produksi 2026-10-14

- Preflight read-only: Fase 1 lengkap (`20261008120000` di riwayat), belum ada kolom/fungsi Fase 2, dan 0 kebutuhan, rencana, maupun peserta TNA.
- `supabase db query --linked -f supabase/migrations/20261011130000_tna_phase2_evaluation.sql` (00:48 UTC) lalu `supabase migration repair --linked --status applied 20261011130000`; keduanya exit 0.
- `supabase db query --linked -f supabase/migrations/20261012150000_tna_need_previous_plan.sql` (00:50 UTC) lalu `supabase migration repair --linked --status applied 20261012150000`; keduanya exit 0.
- Verifikasi read-only pasca-apply: 13 kolom baru, 3 constraint, indeks `idx_tna_plans_status_evaluation_due`, fungsi `tna_start_plan_evaluation/4`, `tna_update_evaluation_period/4`, `tna_complete_plan/8`, `tna_cancel_plan/4`, helper `valid_eval_period` dan `validate_evaluation_snapshot`; EXECUTE public tetap dengan guard; `tna_create_need` memuat validasi K15 dan tetap `SECURITY DEFINER`. Riwayat remote memuat `20261011130000` dan `20261012150000`. Data TNA tetap 0 baris.
- Tidak ada penulisan data selain DDL migrasi dan riwayat; RPC tidak dipanggil ke produksi. Karena belum ada rencana, jeda migrasi → deploy tidak berdampak pada pembatalan.

## TNA — Latihan simulasi (Fase 3)

Sumber schema: `supabase/migrations/20261104120000_tna_phase3_practice.sql`, rollback `supabase/rollbacks/rollback_20261104120000_tna_phase3_practice.sql`. Diuji di Supabase lokal (replay bersih, rollback, regresi API/browser). **Diterapkan ke produksi `ruosnjmtywcrghjgqugz` pada 2026-11-07** dengan izin Fajar, lewat prosedur satu file + `migration repair` seperti Fase 2 (bukan `db push`); lihat [catatan apply](#apply-produksi-2026-11-07). Kontrak: [rencana Fase 3](../plans/markdown/tna-phase-3.md).

| Objek                                     | Isi                                                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tna_plan_practice_targets`               | PK `(plan_id, module)`, FK plan CASCADE, `module` ∈ `ketik`/`pdkt`/`telefun`, `min_sessions` 1–20. RLS SELECT `is_admin_or_trainer()`; client role hanya SELECT, tanpa DML. |
| `tna_plan_participants.practice_snapshot` | `jsonb` per modul `{sessions, avg_score, status}`; NULL sampai rencana `selesai`, ditulis sekali saat completion, lalu immutable (`TNA_PRACTICE_SNAPSHOT_IMMUTABLE`).       |

- Trigger `tna_internal.guard_practice_target()` hanya mengizinkan perubahan target saat parent `draft`; cascade tanpa parent lolos. Selain itu `TNA_PRACTICE_TARGETS_IMMUTABLE`.
- `tna_internal.replace_practice_targets(uuid,jsonb)` memvalidasi array (kunci persis, integer 1–20, modul unik, maksimal 3) → `TNA_INVALID_PRACTICE_TARGETS`. Dipanggil `tna_create_plan` dan `tna_update_draft_plan` bila `p_plan` memuat `practice_targets`.
- `tna_complete_plan` menerima kunci opsional kelima `practice` per peserta. `tna_internal.valid_practice_snapshot(jsonb,jsonb)` memeriksa kunci = modul target, `sessions = 0` ⇔ rata-rata NULL dan `belum_mulai`, rata-rata dalam skala modul (Telefun ≤ 10, lainnya ≤ 100), dan status konsisten dengan `min_sessions` → `TNA_PRACTICE_SNAPSHOT_INVALID`.
- Signature semua RPC tidak berubah dan EXECUTE tidak dicabut (alasan crash di atas). Riwayat simulasi tidak disentuh SQL; hitungan dilakukan backend.
- Rollback **fail-closed** (`TNA_PHASE3_ROLLBACK_DATA_PRESENT`) bila sudah ada target atau snapshot latihan; bila bersih, mengembalikan body fungsi Fase 1/2 lalu membuang objek Fase 3.

#### Apply produksi 2026-11-07

- Preflight read-only: `20261008120000`, `20261011130000`, `20261012150000` tercatat; belum ada tabel, kolom, atau helper Fase 3; 0 rencana dan 0 peserta TNA.
- `supabase db query --linked -f supabase/migrations/20261104120000_tna_phase3_practice.sql` (02:12 UTC) lalu `supabase migration repair --linked --status applied 20261104120000` (exit 0).
- Verifikasi read-only pasca-apply: versi tercatat; tabel `tna_plan_practice_targets` dengan RLS, policy `tna_practice_targets_read`, trigger `tna_practice_targets_guard`, `authenticated` hanya SELECT, `anon` tanpa hak; kolom `practice_snapshot jsonb`; tiga helper `tna_internal`; `tna_create_plan`/`tna_update_draft_plan`/`tna_complete_plan` memuat logika latihan dan tetap diawali `assert_service_role`; semua entry point `tna_*` tetap `SECURITY DEFINER` dengan EXECUTE `authenticated`. Data TNA tetap 0 baris.
- RPC tidak dipanggil ke produksi. Kode Fase 3 sudah di `main` sejak 2026-11-04; karena belum ada rencana TNA, jeda kode → schema tidak berdampak.

## TNA — Katalog program (Fase 5)

Sumber schema: `supabase/migrations/20261107120000_tna_phase5_catalog.sql`, rollback `supabase/rollbacks/rollback_20261107120000_tna_phase5_catalog.sql`. Kontrak: [rencana Fase 5](../plans/markdown/tna-phase-5.md); detail objek: [laporan T1](../plans/markdown/tna-phase-5-t1-report.md). **Diterapkan ke produksi 2026-11-07** dengan izin Fajar (lihat [catatan apply](#apply-produksi-2026-11-07-fase-5)).

| Objek                                   | Isi                                                                                                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tna_programs.updated_at`               | Revisi optimistik, default `now()`. Trigger `tna_program_guard` (`tna_internal.guard_program()`) memajukannya monoton pada setiap UPDATE, seperti `tna_plans`.                           |
| `tna_programs.created_by`, `updated_by` | FK `auth.users`, NULL untuk tujuh program seed. Diisi writer dari actor terautentikasi.                                                                                                  |
| `tna_programs_suggested_modules_check`  | `suggested_modules <@ {ketik, pdkt, telefun}`.                                                                                                                                           |
| `tna_plans.program_snapshot`            | `jsonb {code, name, gap_type}`. NULL saat INSERT dan selama draft; trigger `tna_plan_program_snapshot` mengisinya dari baris program pada UPDATE `draft → aktif`; setelah itu immutable. |

- `code`, `id`, `created_at`, dan `created_by` program tidak bisa diubah (`TNA_PROGRAM_CODE_IMMUTABLE`, `TNA_PROGRAM_IDENTITY_IMMUTABLE`). Program tidak pernah dihapus; FK `tna_plans.program_id` tetap `RESTRICT`.
- Snapshot diisi trigger tersendiri, jadi body `tna_activate_plan` dan `guard_plan` Fase 1/2 tidak diganti. Perubahan snapshot di luar transisi itu → `TNA_PROGRAM_SNAPSHOT_IMMUTABLE`.
- Writer `public.tna_create_program(uuid,jsonb)`, `public.tna_update_program(uuid,uuid,timestamptz,jsonb)`, dan `public.tna_set_program_active(uuid,uuid,timestamptz,boolean)`: `SECURITY DEFINER`, statement pertama `assert_service_role()` lalu `require_actor()`, EXECUTE untuk anon/authenticated/service_role tidak dicabut (K6). Error: `TNA_INVALID_PROGRAM`, `TNA_PROGRAM_CODE_EXISTS`, `TNA_PROGRAM_NOT_FOUND`, `TNA_PROGRAM_STALE`.
- Helper `tna_internal.validate_program(jsonb,boolean)`, `valid_text_array(jsonb,int)`, dan `text_array(jsonb)` dicabut dari PUBLIC/anon/authenticated/service_role. Database memeriksa bentuk (kunci persis saat create, subset tidak kosong saat update, panjang teks, gap, array unik dan batasnya, modul); keanggotaan klaster dan layanan diperiksa API terhadap registry kode.
- Rollback **fail-closed** (`TNA_PHASE5_ROLLBACK_DATA_PRESENT`) bila ada program dengan `created_by`/`updated_by` atau rencana dengan snapshot; bila bersih, membuang writer, helper, trigger, CHECK, dan kolom Fase 5.

#### Apply produksi 2026-11-07 (Fase 5)

- Preflight read-only: `20261104120000` tercatat; belum ada kolom atau fungsi Fase 5; 7 program dengan modul hanya `ketik`/`pdkt`/`telefun` (aman untuk CHECK); 0 rencana TNA.
- `supabase db query --linked -f supabase/migrations/20261107120000_tna_phase5_catalog.sql` (04:21 UTC) lalu `supabase migration repair --linked --status applied 20261107120000`; keduanya exit 0.
- Verifikasi read-only pasca-apply: versi tercatat; empat kolom baru; CHECK modul; trigger `tna_program_guard` dan `tna_plan_program_snapshot`; ketiga writer `SECURITY DEFINER`, memuat `assert_service_role`, EXECUTE `authenticated` tetap ada; helper `tna_internal` tanpa EXECUTE untuk `authenticated`; tujuh seed tetap aktif tanpa `created_by`/`updated_by`; 0 rencana.
- RPC tidak dipanggil ke produksi. Kode T2 (yang membaca kolom baru) di-push sesudah apply ini.

## TNA — Indeks foreign key (2026-11-09)

Advisor produksi 2026-11-09 (lint `0001_unindexed_foreign_keys`) menandai sepuluh FK TNA tanpa indeks penutup. Migration `20261109090000_tna_fk_indexes.sql` menambah satu indeks kolom tunggal untuk masing-masing: `tna_programs(created_by)`, `tna_programs(updated_by)`, `tna_needs(created_by)`, `tna_needs(indicator_id)`, `tna_needs(period_id)`, `tna_needs(previous_plan_id)`, `tna_plans(created_by)`, `tna_plans(evaluation_period_id)`, `tna_plans(program_id)`, dan `tna_plan_participants(peserta_id)` (nama `idx_<tabel>_<kolom>`). `idx_tna_needs_service_period` tidak menutup `period_id` karena kolom depannya `service_type`.

- **Kontrak**: setiap FK di tabel `public.tna_*` punya indeks yang kolom depannya sama dengan kolom FK (aturan advisor; indeks parsial seperti `uq_tna_plans_open_need` ikut dihitung). E2E `apps/web/e2e/tna-fk-index-api.spec.ts` (project `tna-fk-index-real-backend`, hanya Supabase lokal) gagal bila ada FK TNA tanpa indeks, termasuk dari fase berikutnya.
- Tanpa perubahan data, grant, atau RLS. Rollback membuang kesepuluh indeks tanpa kehilangan data.
- Plan: `plans/markdown/tna-fk-indexes.md`.

#### Apply produksi 2026-11-09

- Disetujui Fajar. Preflight read-only: versi terakhir `20261108000000`, `20261109090000` belum tercatat, belum ada satu pun dari sepuluh indeks target; 7 program, 0 kebutuhan/rencana/peserta.
- `supabase db query --linked -f supabase/migrations/20261109090000_tna_fk_indexes.sql` (01:33 UTC) lalu `supabase migration repair --linked --status applied 20261109090000`.
- Verifikasi read-only pasca-apply: versi tercatat; sepuluh indeks `indisvalid` dan `indisready`; query aturan E2E di produksi mengembalikan `[]` (tidak ada FK TNA tanpa indeks); 7 program tetap.
- Advisor performance sesudahnya: `unindexed_foreign_keys` 45 → 35 (kesepuluh temuan TNA hilang). Sepuluh indeks baru muncul sebagai `unused_index` (INFO) karena tabelnya hampir kosong dan indeks belum pernah dibaca; ini diharapkan dan bukan alasan untuk menghapusnya.

## EFEK — tautan sesi ke rencana TNA

Migration `20261113100000_efek_tna_plan_link.sql` menambah relasi opsional dari sesi pelatihan EFEK ke rencana TNA (plan `plans/markdown/efek-tna-plan-link.md`).

- **Kolom:** `public.efek_sessions.tna_plan_id uuid NULL REFERENCES public.tna_plans(id) ON DELETE SET NULL`. Satu sesi menaut ke paling banyak satu rencana; satu rencana dapat memiliki banyak sesi. Indeks parsial `idx_efek_sessions_tna_plan` hanya mencakup baris bertaut dan menutup FK tersebut.
- **RLS dan grant tidak berubah.** `efek_sessions` tetap hanya-baca untuk admin/trainer; `tna_plans` sudah terbaca oleh peran yang sama. Semua tulis tetap lewat `public.efek_save_sessions` dengan signature, ACL, `search_path`, dan guard yang sama.
- **Validasi RPC:** `tna_plan_id` opsional. Bila diisi pada `create`, atau berubah pada `replace`, rencana harus ada, berstatus `aktif`/`evaluasi`/`selesai`, `tna_needs.service_type` sama dengan `service_type` sesi, dan `start_date` sesi berada di antara `start_date`/`end_date` rencana. Pelanggaran → `EFEK_PLAN_INVALID`. Pada `replace`, tautan yang tidak berubah tetap diterima meskipun rencana sudah `dibatalkan` (hanya nilai baru yang divalidasi). Pada `replace`, key `tna_plan_id` yang tidak dikirim mempertahankan tautan tersimpan; hanya `null` eksplisit yang melepasnya. Mode `merge` (impor) tidak pernah menyentuh `tna_plan_id`; sesi baru hasil impor tidak bertaut. Payload impor dengan `tna_plan_id` ditolak skema strict (400).
- **Baca:** detail rencana memakai JWT pengguna (RLS) untuk membaca sesi tertaut dan menghitung status/Δ lewat service laporan EFEK dalam satu build; kegagalan baca hanya membuat bagian `efek` menjadi `unavailable`.
- **Rollback:** `supabase/rollbacks/rollback_20261113100000_efek_tna_plan_link.sql` mengembalikan definisi `efek_save_sessions` dari `20261019160000_efek_training_sessions.sql`, lalu membuang indeks dan kolom. Replay lokal diuji dengan `supabase db reset`, rollback, dan migrasi ulang.
- **Verifikasi:** `apps/web/e2e/tna-efek-plan-link-api.spec.ts` mencakup create/update/lepas tautan, penolakan 422, impor `merge`, `plan-options`, izin `tna.read`, dan detail rencana `efek`.

#### Apply produksi 2026-11-13

Diterapkan ke produksi `ruosnjmtywcrghjgqugz` dengan izin Fajar, satu file + `migration repair` (bukan `db push`).

- Pra-cek hanya-baca: kolom `tna_plan_id` belum ada, `tna_plans` ada, dan `md5(prosrc)` `efek_save_sessions` produksi (`9f9604655f94bdbc363100edafb439ff`) identik dengan definisi asli `20261019160000` yang dipulihkan rollback.
- `supabase db query --linked -f supabase/migrations/20261113100000_efek_tna_plan_link.sql` (04:51:18 UTC), lalu `supabase migration repair --linked --status applied 20261113100000` (exit 0).
- Verifikasi katalog: kolom dan indeks `idx_efek_sessions_tna_plan` ada; `md5(prosrc)` = `6d666453c21052d15ec026d2bde76ea9` (sama dengan file teruji lokal); `SECURITY DEFINER`, `search_path=public, tna_internal`, EXECUTE `authenticated` tetap; 20 sesi lama utuh dengan 0 tautan; versi tercatat di history. RPC bisnis tidak dipanggil di produksi.

## Storage

Aplikasi menggunakan Supabase Storage bucket:

- `profiler-foto`: Menyimpan foto aset peserta (KTP/Profiler). Bucket public: foto disajikan lewat URL public (`/storage/v1/object/public/...`), yang tidak melewati RLS. Sejak `20261201090000` bucket ini tidak punya policy SELECT, jadi list lewat Storage API kosong untuk `anon` dan user login. Unggahan berjalan di backend dengan service role (`apps/api/src/services/profiler-photo-upload.ts`); aplikasi tidak menghapus foto. Policy INSERT/UPDATE trainer/admin dari `20260604100000` tetap ada. Migration itu menghapus policy SELECT public dari `20260604100000` serta policy prod-only "Public Read for Profiler" dan "Manage Profiler Foto" (tulis/hapus langsung oleh leader/trainer).
- `reports`: Menyimpan dokumen laporan AI SIDAK yang di-generate (`.docx` dan `.html`).
- `telefun-recordings`: Menyimpan rekaman Telefun jika fitur rekaman digunakan.

Backup database via `pg_dump` hanya mencakup schema/data PostgreSQL dan metadata storage. File fisik di bucket Storage harus dibackup terpisah; lihat `docs/SUPABASE_LOCAL_BACKUP.md`.

## Troubleshooting & Schema Cache

Jika Anda menambahkan kolom baru atau melakukan DDL di database namun aplikasi (atau PostgREST) merespons dengan pesan error terkait kolom hilang (misalnya `PGRST204` "Could not find the '...' column in the schema cache"), PostgREST cache mungkin menjadi usang (_stale_).

Untuk memuat ulang schema cache PostgREST:

1. Hubungkan ke database menggunakan `supabase db query --linked` (jika remote) atau tool SQL client apa pun.
2. Jalankan perintah `NOTIFY pgrst, 'reload schema';`

Ini sering terjadi pada environment _hosted_ setelah proses migrasi yang menambahkan fitur secara ad-hoc tanpa me-restart service PostgREST. Codebase aplikasi ini secara defensif menangani error `42703` dan `PGRST204` (seperti pada logging AI Usage), namun perbaikan ideal tetaplah memastikan schema dan cache remote tetap termutakhir.

## Atribusi Subjek Simulasi

- Kolom nullable (tanpa DEFAULT/backfill) pada `ketik_history`, `pdkt_history`, `telefun_history`, `pdkt_mailbox_items`: `simulation_subject_type` (`self`|`participant`), `simulation_subject_peserta_id` UUID FK `profiler_peserta.id ON DELETE SET NULL`, `simulation_subject_name/batch_name/team` TEXT.
- CHECK eksplisit NULL: unknown all-null; self ID null + batch/team null (mailbox self name null); participant nama nonblank (ID boleh null setelah delete).
- Index partial `(simulation_subject_peserta_id, date/timestamp/created_at DESC)` where ID not null.
- Trigger `enforce_simulation_subject_immutable()` menolak perubahan atribusi setelah insert; mengizinkan FK cleanup (ID→NULL saja) dan update non-atribusi (scoring/status).
- RPC: `submit_pdkt_mailbox_batch_with_subject` (unique name, hindari overload PostgREST PGRST203); legacy 8-param `submit_pdkt_mailbox_batch` kini explicit self. Migration `20261023090000_pdkt_reply_replier_attribution.sql` menambahkan `submit_pdkt_mailbox_reply_with_subject(uuid,jsonb,integer,text,uuid)`: subject history berasal dari pilihan pembalas, di-resolve dari profil/Profiler saat reply, bukan snapshot pembuat pada mailbox. Revoke PUBLIC/anon, grant authenticated pada RPC baru; hanya admin/trainer boleh memilih participant. Wrapper legacy reply UUID/outcome tanpa selection kini verified self (ACL legacy tetap). Retry mengembalikan history pertama tanpa mengubah subject, actor, atau memulai evaluasi ulang. Tidak ada backfill atau update snapshot mailbox.
- Snapshot participant yang sudah di-resolve API didaftarkan sebagai intent opaque di `pdkt_mailbox_subject_intents` melalui service role, lalu dikonsumsi RPC user-JWT. Direct caller hanya boleh menghilangkan metadata snapshot (RPC me-resolve baris peserta saat ini), sehingga tidak dapat memalsukan snapshot frozen.
- PDKT `/session/init` dan `/session/create` dapat mengembalikan draft mailbox retry bertanda tangan, actor-bound, dan kedaluwarsa. Draft dikirim kembali melalui RPC mailbox yang sama tanpa regenerasi AI; `client_request_id` dibuat bila caller lama tidak menyediakannya agar retry tetap idempotent.

## KETIK — antrean telaah durable E

Migration `20261016000935_ketik_durable_review_worker.sql` mempertahankan satu
`ketik_review_jobs` per sesi dan menambah `request_id`, `lease_token`, serta
`available_at`. Semua RPC baru SECURITY INVOKER dengan search_path kosong dan
EXECUTE hanya service_role: `can_access_ketik_review`, `enqueue_ketik_review`,
`claim_ketik_review`, `settle_ketik_review`, dan `read_ketik_review`.

- Enqueue mengunci history lalu job, memeriksa actor aktif/scope assignment,
  mengembalikan job aktif yang sudah ada dan tidak mengulang UUID permintaan
  saat ini. UUID baru dibutuhkan untuk rerun/retry manual baru. Ini bukan ledger
  idempotensi seluruh permintaan historis atau jaminan exactly-once billing.
- Claim memilih queued yang eligible atau processing expired dengan
  `FOR UPDATE OF history SKIP LOCKED`, kemudian mengunci job. Semua mutation RPC
  memakai urutan lock yang sama. Token baru dan increment attempt dipublikasikan
  atomik; maksimum tiga claim AI. Lease NULL/expired tidak berhak publish/settle.
- Settle success memeriksa token/lease di bawah lock dan mengganti review, typo,
  skor/history dan job completed dalam satu transaksi. Settle tidak menulis
  tabel legacy `results` (sejak `20261017150000`): tabel itu hanya menyimpan
  sesi Telefun lama dan tidak punya kolom `session_id`/`status`. Kegagalan persist rollback seluruh batch. Rerun mempertahankan
  history completed dan seluruh hasil lama selama antrean/pemrosesan; terminal
  job failed tetap eksplisit dengan `previousKept=true` pada API status.
- RPC baca memakai satu snapshot statement untuk history/review/typo/job dan
  scope actor. API memproyeksikan DTO saja. Polling tidak memutasi status akibat
  umur antrean/expiry. Detail history memakai scope telaah; list/summary/delete
  tetap self. Label legacy UI berasal dari `transcript_provenance` tersimpan.
- Grant SELECT tabel job lama dicabut dari anon/authenticated karena table-wide
  SELECT juga mengekspos kolom token baru. Authenticated hanya dapat membaca
  kolom lama yang aman melalui RLS owner; `lease_token`, `request_id`, dan
  `available_at` tidak diberi SELECT. Mutasi/RPC tetap backend-only.

Migration `20261116170000_ketik_review_job_transitions.sql` memusatkan status
job dan mirror `ketik_history.review_status` pada `transition_ketik_review_job`
(SECURITY INVOKER, search_path kosong, service-role-only). Event tertutup:
enqueue, claim, exhaust, release, fail_attempt, complete. UPDATE job memakai
expected status serta token/expiry bila diperlukan; mirror history memakai
expected status null-safe karena kolom legacy nullable. Claim memeriksa ulang
eligibility setelah job dikunci; kandidat stale mengembalikan NULL, bukan error.
Settle yang kehilangan fence mengembalikan false tanpa publikasi. Hasil lama
tetap authoritative selama rerun dan publication tetap satu transaksi.

Signature/JSON ketiga RPC lama tidak berubah, sehingga migrasi ini tidak
memerlukan deploy API bersama. Rollback pasangannya hanya mengembalikan tiga
definisi RPC terdahulu dan menghapus helper, tanpa mengubah data; hentikan
mutasi review selama rollback. Tidak ada trigger produk baru: guard call-stack
hanya fixture E2E pada database disposable.

Rollback E menolak job queued/processing, menghapus RPC/index/kolom tambahan,
dan mengembalikan SELECT tabel lama setelah kolom token dihapus. Review, typo,
dan skor published tetap ada. Terapkan rollback hanya setelah drain/stop dan
pergantian build yang dijelaskan di [deployment.md](deployment.md). Migration,
rollback, reapply, grants dan atomic failure diuji pada loopback disposable;
ledger migration CLI lokal/remote tidak otomatis berubah oleh apply SQL tes.

### KETIK post-expiry closing (2026-10-21)

Migration `20261021090000_ketik_post_expiry_closing.sql` mengganti tiga RPC
(dengan signature tetap): append agen diizinkan setelah expiry/consumer closed
selama sesi masih active; claim setelah expiry mengembalikan `closing` untuk
satu balasan penutup konsumen; settle setelah expiry menandai consumer closed.
Tidak ada backfill, perubahan tabel, atau perubahan hak akses. Kompatibel dengan
kode lama; migration harus mendahului deploy API/web baru agar append setelah
expiry tidak ditolak 410.

#### Diterapkan ke produksi 2026-10-21

- Target linked `ruosnjmtywcrghjgqugz`, dengan izin eksplisit Fajar. Percobaan preflight sebelumnya timeout di `Initialising login role...` setelah 60 detik (exit 124), tanpa mutasi; retry berikutnya berhasil.
- `supabase migration list --linked` (exit 0) memastikan `20261020170000` sudah applied dan `20261021090000` belum.
- `supabase db query --linked -f supabase/migrations/20261021090000_ketik_post_expiry_closing.sql` dijalankan tepat satu kali (exit 0); bukan `db push`.
- `supabase migration repair --linked --status applied 20261021090000` dijalankan sekali (exit 0): `Repaired migration history: [20261021090000] => applied`.
- Verifikasi hanya-baca `supabase db query --linked` (exit 0), melalui `pg_get_functiondef`: append tidak lagi memuat `Session expired`, claim memuat `'closing'`, settle memuat `consumer_closed = p_closed OR`. Ketiganya `prosecdef = false`; `has_function_privilege(..., 'EXECUTE')` masing-masing: `anon = false`, `authenticated = false`, `service_role = true`.
- `supabase migration list --linked` pasca-verifikasi (exit 0) menampilkan `20261021090000` pada kolom Local dan Remote. Tidak ada pemanggilan RPC, pembacaan row pengguna, rollback, migrasi lain, atau E2E ke production. Verifikasi database selesai sebelum push `main`; status deployment aplikasi adalah gate terpisah.

### KETIK consumer NIK/email (2026-10-20)

Migration `20261020170000_ketik_history_consumer_nik_email.sql` adds nullable
`ketik_history.consumer_nik` and `consumer_email` (`text`, no default or backfill).
`finish_ketik_session(uuid,uuid)` copies the exact snapshot identity values,
including deliberately malformed trainer inputs. Old rows remain NULL. History
pagination includes both columns; API reads expose `consumerNik`/`consumerEmail`
with NULL for old rows. Finish and pagination retain their signatures, SECURITY
INVOKER settings and service-role-only execution; row policies are unchanged.
Rollback restores both previous RPC definitions before dropping the columns and
loses any stored NIK/email values. Deployment/replay is a separate local gate.

#### Diterapkan ke produksi 2026-10-20

- **Diterapkan ke produksi `ruosnjmtywcrghjgqugz`** dengan izin eksplisit Fajar; hanya migrasi `20261020170000`, bukan `db push`.
- Preflight hanya-baca: `supabase migration list --linked` (exit 0) menunjukkan prasyarat `20261020160000` sudah applied dan `20261020170000` belum; query `information_schema.columns` (exit 0) mengembalikan 0 baris untuk `consumer_nik`/`consumer_email`.
- `supabase db query --linked -f supabase/migrations/20261020170000_ketik_history_consumer_nik_email.sql` (exit 0), dijalankan tepat satu kali.
- Sesi terputus setelah pemanggilan awal `supabase migration repair --linked --status applied 20261020170000`; hasil/exit code pemanggilan itu tidak terekam. Saat dilanjutkan, `supabase migration list --linked` (exit 0) masih menunjukkan versi belum applied, lalu perintah repair yang sama dijalankan sekali dan selesai exit 0 (`Repaired migration history: [20261020170000] => applied`). SQL migrasi tidak diulang.
- Verifikasi hanya-baca: dua `supabase db query --linked` (masing-masing exit 0) memastikan kedua kolom bertipe `text`, nullable (`YES`); `pg_get_functiondef` kedua RPC memuat `consumer_nik` dan `consumer_email`, keduanya SECURITY INVOKER (`prosecdef = false`); `has_function_privilege(..., 'EXECUTE')` untuk masing-masing RPC: `anon = false`, `authenticated = false`, `service_role = true`.
- `supabase migration list --linked` pasca-verifikasi (exit 0) menampilkan `20261020170000` pada kolom Local dan Remote. Tidak ada pemanggilan RPC, pembacaan row pengguna, rollback, migrasi lain, atau penulisan data pengguna.

### AI Model Policy per Task (2026-11-13)

Migration `20261113160000_ai_model_policy.sql` menambahkan tabel `ai_model_policy` dan `ai_model_policy_audit`, serta atomic RPC setter `public.ai_model_policy_set(p_task text, p_model_id text, p_actor uuid)`.

- RLS aktif tanpa policy, REVOKE ALL dari PUBLIC, anon, dan authenticated; GRANT ALL / EXECUTE hanya kepada `service_role`.
- Tabel kosong secara default: perilaku fallback otomatis kembali ke konstanta kode bawaan (`codeDefault`) sehingga aman diaplikasikan tanpa risiko downtime.
- Audit mencatat `task`, `old_model_id`, `new_model_id`, `changed_by`, dan `changed_at`.
- Rollback: `supabase/rollbacks/rollback_20261113160000_ai_model_policy.sql` menghapus RPC dan kedua tabel. Replay rollback telah diverifikasi pada Supabase lokal disposable.

### AI model policy atomic reset follow-up (2026-11-14)

`20261114121440_ai_model_policy_atomic_reset.sql` adds backend-only SECURITY INVOKER
`ai_model_policy_reset(p_task text, p_default_model_id text, p_actor uuid)`.
Reset and audit share one transaction; setter/reset serialize per task so old audit values remain accurate.
No anon/authenticated EXECUTE. Rollback removes reset and restores the original setter without deleting rows.
Both policy migrations were applied to production on 2026-11-14 after Fajar's explicit approval; verification is recorded below.

#### Diterapkan ke produksi 2026-11-14

- Target terverifikasi: `ruosnjmtywcrghjgqugz`, status `ACTIVE_HEALTHY` sebelum dan sesudah apply. Sebelum apply, kedua tabel/RPC belum ada dan kedua versi belum tercatat.
- `supabase db push --linked --dry-run` (exit 0) mencantumkan tepat `20261113160000_ai_model_policy.sql` dan `20261114121440_ai_model_policy_atomic_reset.sql`.
- `supabase db push --linked --yes` (exit 0) menerapkan keduanya berurutan dan mencatat versi repository yang sama. Tidak ada migration lain yang diterapkan atau history repair.
- Verifikasi katalog via Supabase MCP: kedua tabel memiliki kolom sesuai migration, RLS aktif tanpa policy; `anon`/`authenticated` tidak memiliki SELECT/INSERT/UPDATE/DELETE, `service_role` memiliki semuanya. Kedua RPC mengembalikan void, SECURITY INVOKER, `search_path` kosong, dan EXECUTE hanya untuk `service_role`.
- MD5 body RPC prod cocok dengan source migration: setter `2624433952a25c364d51fbe4c7a3ede7`, reset `2b599fabe3a4f14d34ee25ffb3bf6195`.
- Policy dan audit masing-masing 0 baris saat verifikasi: apply tidak mengganti pilihan model. Tidak ada pemanggilan AI, perubahan konfigurasi model, production E2E, atau deploy aplikasi manual.
- Dry-run sesudah apply (exit 0): `Remote database is up to date.` Verifikasi ini membuktikan schema/history/ACL; alur UI prod tidak dijalankan.

### Tarif Gemini 4 Neon

`20261204094008_add_gemini_4_neon_pricing.sql` menambahkan tarif [Standard Gemini API](https://aistudio.google.com/docs/pricing#gemini-4-neon) per satu juta token ke `ai_pricing_settings`. Input USD 3, output termasuk thinking USD 15, dan cached input implisit USD 0,15. `ON CONFLICT DO NOTHING` mempertahankan tarif Neon yang sudah tersimpan.

Monitoring memerlukan tarif untuk menyimpan Neon sebagai model kebijakan. Jika tarif belum tersedia, penggunaan Neon dari pilihan simulasi tetap mencatat token dengan estimasi biaya nol. Rollback menghapus baris tarif seed jika nilainya masih sesuai dan menolak penghapusan saat kebijakan aktif memakai Neon.

### Gemini 4 Hydrogen pricing (applied to production 2026-11-14)

`20261114130615_add_gemini_4_hydrogen_pricing.sql` inserts only `gemini-4-hydrogen` in `ai_pricing_settings`: USD 1.50 input / 7.50 output (including thinking) / 0.075 implicit cached input per million tokens (Standard paid tier, [official source](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen)). `ON CONFLICT DO NOTHING` preserves existing custom pricing. No Flash pricing/schedules, policy choices, or historical usage are changed.

Local apply, custom-price preservation, and rollback/forward replay were verified. Production application was explicitly authorized and completed on 2026-11-14; evidence is recorded below. Rollback removes only the unchanged default Hydrogen price row, preserves all Flash rows and usage logs, and rejects removal while a task policy references Hydrogen. Revert Hydrogen selections/API first; preserve pre-existing Hydrogen prices rather than running this rollback.

#### Hydrogen production verification — 2026-11-14

- Authorized migration only: `20261114130615_add_gemini_4_hydrogen_pricing.sql`; source SHA-256 `2908f9505a44fbc6ce46dc0cac2928e523832472cbfd3c7f6c6eab2fde908afb`.
- Intended project `ruosnjmtywcrghjgqugz` was `ACTIVE_HEALTHY` before and after apply. Hydrogen pricing and this migration version were absent before apply.
- `supabase db push --linked --dry-run` (exit 0) listed exactly the authorized file. `supabase db push --linked --yes` (exit 0) applied it and recorded version `20261114130615` / name `add_gemini_4_hydrogen_pricing`.
- Supabase MCP postflight read confirmed USD per 1M tokens: input **1.50**, output including thinking **7.50**, implicit cached input **0.075**.
- Before/after catalog-data fingerprints matched for the entire 3.8 Flash pricing row (`5a66108e2ab5c1f9047e3ad3102fbcbf`), all its scheduled prices (`c5683558c7c24f1e53f2854bae0b0fb1`), and task policies (`d751713988987e9331980363e24189ce`, 0 rows). No model choice/default was switched.
- Final linked dry-run (exit 0): `Remote database is up to date.` No production AI request, UI E2E, historical-usage backfill, or manual app deployment was run.

## Riwayat latihan Admin dan Trainer

View `practice_staff_history` memakai `security_invoker` dan SELECT khusus
`service_role`. View menyaring proyeksi Monitoring menggunakan profil pelaksana
dan status akhir panggilan Telefun. Akses melalui route Hono dilindungi
`practice.history.staff.read`. Rollback menghapus view.
