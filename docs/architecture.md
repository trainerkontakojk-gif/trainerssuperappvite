# System Architecture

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
- RPC `telefun_live_policy_set(boolean,boolean,uuid)` tercakup dalam D5.1 dan D5.9 sebagai fungsi khusus `service_role`. Matriks penolakan turut memeriksa jumlah baris di tabel kebijakan dan audit Telefun.
- Rollback `supabase/rollbacks/rollback_20261008150000_*.sql` dan `rollback_20261008150001_*.sql` mengembalikan eksposur crash; hanya dipakai dengan persetujuan Fajar.

## Atribusi Subjek Simulasi — Arsitektur

- Backend-first: validasi, auth, resolver snapshot, dan AI orchestration di `apps/api`; frontend (`apps/web`) hanya mengirim selection ID, tidak snapshot.
- Saat membuat email PDKT, snapshot participant yang sudah di-resolve didaftarkan sebagai intent opaque melalui service role, lalu dikonsumsi oleh RPC mailbox dengan user JWT. Caller authenticated langsung hanya dapat meminta resolusi live, bukan memasok metadata frozen.
- Saat membalas PDKT, `POST /pdkt/mailbox/reply` menerima selection `simulationSubject` (omission → self), memakai resolver user-JWT/RLS yang sama dengan create, lalu RPC `submit_pdkt_mailbox_reply_with_subject` memverifikasi actor dan me-resolve nama/batch/tim peserta. History/Riwayat/Monitoring/SIDAK mencatat pembalas; mailbox tetap menyimpan snapshot pembuat. Hanya admin/trainer boleh memilih peserta lain yang ada di Profiler. RPC baru sengaja authenticated-only (pengecualian signature persis `AUTHENTICATED_ONLY_BY_DESIGN` pada guard E2E); ACL wrapper lama tidak berubah. Deploy migration sebelum API/web, rollback API/web sebelum DB; tanpa backfill.
- Kontrak shared di `packages/types/src/simulation-subject.ts` (selection discriminated union strict, snapshot, normalizer undefined→self, mapper row→unknown tanpa lookup).
- Rolling: tambah kolom nullable → deploy backend kompatibel → refresh schema cache → deploy frontend setelah semua replica dukung kontrak. Rollback pertahankan kolom/snapshot/wrapper; tanpa drop/backfill ulang.
