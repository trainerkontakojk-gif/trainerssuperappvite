# Database Schema & Security

Dokumen ini menjelaskan struktur tabel PostgreSQL di Supabase dan kebijakan Row Level Security (RLS) yang diterapkan, serta model hak akses eksplisit (Explicit Data API Grants) untuk keamanan maksimal.

### Foto peserta Profiler

Bucket `profiler-foto` bersifat private setelah migration `20261211003609`. Backend mengunggah foto dan menerbitkan URL signed lima menit setelah capability dan scope yang berlaku diperiksa. Pemasangan foto baru memerlukan bukti unggahan dari akun yang menyimpannya. `profiler_peserta.foto_url` tetap menyimpan referensi objek stabil, termasuk URL lama dan file di root bucket. Respons API yang menyajikan URL signed memakai `Cache-Control: private, no-store`. Membuka kembali folder atau memulai ekspor PDF/PPTX mengambil URL baru.

File foto dihapus dari bucket setelah pesertanya dihapus, atau setelah fotonya diganti atau dikosongkan. File yang masih dipakai peserta lain (hasil salin) dipertahankan. Bila penghapusan file gagal, perubahan data peserta tetap berlaku dan filenya mungkin tertinggal.

Untuk rollout, deploy API yang mendukung foto private sebelum menerapkan migration. Setelah bucket ditutup, periksa status cache URL publik lama di CDN. Cache yang sudah terisi bisa bertahan sesuai konfigurasi cache. Rollback migration membuka kembali URL foto publik dan memerlukan keputusan terpisah.

---

### `profiler_team_history` — tim lama peserta

`profiler_peserta.batch_name`/`tim` adalah tim terbaru. Satu baris di `profiler_team_history` berarti "sampai dan termasuk periode QA `last_year`-`last_month`, peserta ini ada di `folder_id`". Tim pada periode P adalah baris dengan periode terakhir terkecil yang >= P; bila tidak ada, tim terbaru. Tabel kosong berarti semua periode milik tim terbaru. Hanya backend (`service_role`, SELECT) yang punya akses. Folder yang masih dirujuk riwayat tidak bisa dihapus.

Baris riwayat hanya ditulis oleh fungsi `move_profiler_peserta` (`service_role`), yang dipakai "Pindah folder" di KTP: seluruh peserta pindah atau tidak sama sekali, periode mulai yang sama dianggap koreksi, dan perpindahan sebelum perpindahan yang sudah tercatat ditolak. Tanpa periode mulai, folder dibetulkan untuk semua periode sejak perpindahan terakhir, tanpa baris riwayat.

Tahun KTP juga dibaca dari tabel ini (`apps/api/src/services/profiler-year-view.ts`): satu orang tetap satu baris `profiler_peserta`, dan isi tahun Y adalah tim pada periode Desember Y. Orang yang hari kerja terakhirnya sebelum 1 Januari Y tidak ikut. Tahun sebelum tahun berjalan hanya bisa dibaca.

---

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

### Mengapa guard, bukan REVOKE EXECUTE?

Image Supabase Postgres lokal 17.6.1.x pernah crash (`signal 11`) ketika PostgREST memanggil fungsi public yang EXECUTE-nya dicabut. Lima entry point TNA sengaja tetap EXECUTE untuk anon/authenticated/service_role; **grant ini bukan izin bisnis**. Guard pertama menolak caller biasa secara normal, tanpa menyentuh data. Jangan mengganti guard dengan pencabutan EXECUTE pada entry point public tanpa investigasi dan persetujuan terpisah. Bukti/alasan: [investigasi crash](archive/plans/tna-postgres-crash-investigation.md), [rencana rev. 7 K6](archive/plans/tna-phase-1.md), upstream supabase/postgres #2377/#2495 dan supabase/supabase #50900. Jika guard test memicu signal 11/PGRST001, berhenti; jangan mengulang untuk memaksa hijau.

Bukti API lokal RLS/guard/atomisitas/baseline dan batas verifikasi UI: [laporan T6](archive/plans/tna-phase-1-t6-report.md). Akses leader membutuhkan rancangan scope dan RLS baru; tidak boleh hanya menambah role ke capability.

## TNA — Indeks foreign key (2026-11-09)

Advisor produksi 2026-11-09 (lint `0001_unindexed_foreign_keys`) menandai sepuluh FK TNA tanpa indeks penutup. Migration `20261109090000_tna_fk_indexes.sql` menambah satu indeks kolom tunggal untuk masing-masing: `tna_programs(created_by)`, `tna_programs(updated_by)`, `tna_needs(created_by)`, `tna_needs(indicator_id)`, `tna_needs(period_id)`, `tna_needs(previous_plan_id)`, `tna_plans(created_by)`, `tna_plans(evaluation_period_id)`, `tna_plans(program_id)`, dan `tna_plan_participants(peserta_id)` (nama `idx_<tabel>_<kolom>`). `idx_tna_needs_service_period` tidak menutup `period_id` karena kolom depannya `service_type`.

- **Kontrak**: setiap FK di tabel `public.tna_*` punya indeks yang kolom depannya sama dengan kolom FK (aturan advisor; indeks parsial seperti `uq_tna_plans_open_need` ikut dihitung). E2E `apps/web/e2e/tna-fk-index-api.spec.ts` (project `tna-fk-index-real-backend`, hanya Supabase lokal) gagal bila ada FK TNA tanpa indeks, termasuk dari fase berikutnya.
- Tanpa perubahan data, grant, atau RLS. Rollback membuang kesepuluh indeks tanpa kehilangan data.
- Plan: `docs/archive/plans/tna-fk-indexes.md`.

#### Apply produksi 2026-11-09

- Disetujui Fajar. Preflight read-only: versi terakhir `20261108000000`, `20261109090000` belum tercatat, belum ada satu pun dari sepuluh indeks target; 7 program, 0 kebutuhan/rencana/peserta.
- `supabase db query --linked -f supabase/migrations/20261109090000_tna_fk_indexes.sql` (01:33 UTC) lalu `supabase migration repair --linked --status applied 20261109090000`.
- Verifikasi read-only pasca-apply: versi tercatat; sepuluh indeks `indisvalid` dan `indisready`; query aturan E2E di produksi mengembalikan `[]` (tidak ada FK TNA tanpa indeks); 7 program tetap.
- Advisor performance sesudahnya: `unindexed_foreign_keys` 45 → 35 (kesepuluh temuan TNA hilang). Sepuluh indeks baru muncul sebagai `unused_index` (INFO) karena tabelnya hampir kosong dan indeks belum pernah dibaca; ini diharapkan dan bukan alasan untuk menghapusnya.

## Troubleshooting & Schema Cache

Jika Anda menambahkan kolom baru atau melakukan DDL di database namun aplikasi (atau PostgREST) merespons dengan pesan error terkait kolom hilang (misalnya `PGRST204` "Could not find the '...' column in the schema cache"), PostgREST cache mungkin menjadi usang (_stale_).

Untuk memuat ulang schema cache PostgREST:

1. Hubungkan ke database menggunakan `supabase db query --linked` (jika remote) atau tool SQL client apa pun.
2. Jalankan perintah `NOTIFY pgrst, 'reload schema';`

Ini sering terjadi pada environment _hosted_ setelah proses migrasi yang menambahkan fitur secara ad-hoc tanpa me-restart service PostgREST. Codebase aplikasi ini secara defensif menangani error `42703` dan `PGRST204` (seperti pada logging AI Usage), namun perbaikan ideal tetaplah memastikan schema dan cache remote tetap termutakhir.
