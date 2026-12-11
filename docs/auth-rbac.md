# Authentication & Role-Based Access Control (RBAC)

### 3. Profile Read Contract & Recovery

- **PROFILE_FIELDS**: Gunakan subset kolom yang memang diperlukan untuk kueri feature-specific, batasi hanya pada field yang benar-benar ada di skema database.
- **Terminal states tetap hard-fail**: Jika profil berhasil terbaca dan status menunjukkan `rejected` atau `is_deleted = true`, sesi harus dianggap tidak valid dan user di-redirect ke landing page.
- **Pending tetap diarahkan ke waiting approval**: Jika profil berhasil terbaca dan status `pending`, user diarahkan ke `/waiting-approval`.
- **Transient profile read failure tidak lagi menghancurkan sesi**: Jika pembacaan `profiles` gagal sementara, sistem mempertahankan sesi aktif dan membiarkan recovery lanjut di route normal.
- **Default post-login path**: Setelah sesi login aktif, mapping: `pending -> /waiting-approval`, `rejected -> signOut() + error`, lainnya -> `/dashboard`.
- **Proteksi Ghost Profile (_Default-Deny_)**: Jika pengguna memiliki sesi aktif namun baris profilnya tidak ditemukan, sistem menerapkan prinsip _default-deny_ dan mengalihkan ke `/waiting-approval`.
- **RLS Hardening**: Trigger signup membuat profil `pending` dengan peran yang diminta dari allowlist `agent`, `leader`, dan `trainer`. Client dapat membaca profilnya sendiri untuk melihat status persetujuan dan memperbarui `full_name`.
- **Akun aktif di database**: Helper role untuk Profiles, TNA, EFEK, dan Kegiatan serta policy restriktif pada SIDAK, Profiler, dan grup akses memeriksa status, soft delete, dan hari terakhir masa aktif WIB. Status lama `approved` mengikuti semantik `active` di API. Policy role dan scope peserta tetap menentukan baris yang dapat diakses.
- **Mutasi Manajerial via Backend**: Perubahan status, role, dan soft-delete pengguna harus memvalidasi caller terlebih dahulu, lalu melakukan mutasi sensitif menggunakan admin client di backend (Hono API).

### 8. Smoke Test Wajib Setelah Auth/Profile Refactor

- Login akun `approved` role `agent` harus berhasil dan mendarat di `/dashboard`.
- Login akun `pending` harus selalu berakhir di `/waiting-approval`.
- Login akun `rejected` harus memutus sesi dan menampilkan pesan penolakan.
- Setelah login `agent`, akses route terbatas seperti `/profiler` atau route SIDAK manajerial harus tetap ditolak sesuai matrix akses.

## Atribusi Simulasi — Auth & Permission

- Hanya admin/trainer boleh memilih/membuat atribusi `participant`; role lain memakai `self` dan tidak melihat picker.
- Izin modul tidak memberi izin atribusi. Participant reply PDKT hanya admin/trainer; visibilitas snapshot nama/batch/tim di shared mailbox hanya untuk pembaca berizin (tanpa akses picker/Profiler penuh).
- Resolver memakai actor middleware + lookup minimal; user-JWT untuk lookup/RPC sesuai RLS; tidak menambah admin client untuk bypass lookup gagal. Existing admin writes tetap butuh validasi actor + snapshot eksplisit.

### Batas service-role yang disetujui

Jalur tunggal: route berizin → `services/tna/write-service.ts` → `supabaseAdmin.rpc()` untuk `tna_create_need`, `tna_create_plan`, `tna_update_draft_plan`, `tna_activate_plan`, atau `tna_cancel_plan`. Guard SQL memeriksa claims role service-role dan profil actor admin/trainer aktif, tidak deleted. Backend menghitung snapshot/baseline; payload klien tidak boleh memalsukan angka. Izin ini disetujui Fajar untuk K6; **bukan** izin bypass pembacaan, memperluas tabel mutasi, atau mempercayai actor klien. Activity log memakai service audit yang sudah ada setelah mutasi.

Pembacaan kebutuhan/rencana/roster/program, QA/periode/metadata parameter dan validasi peserta tetap memakai `createUserClient(token)` agar RLS berlaku. Peserta harus terlihat, unik, 1–200, dan bukan agent non-service. Snapshot baseline dan roster dikunci trigger sesudah aktivasi bahkan untuk service-role; revision/lock menjamin satu pemenang pada transisi bersamaan. Detail implementasi dan alasan guard (mitigasi crash saat EXECUTE revoked) ada di [database TNA](database.md#tna--training-needs-analysis-fase-1).

`DataScope` mesin metrik Fase 1 selalu `{ kind: "all" }`, sesuai admin/trainer. Sebelum leader dibuka harus diputuskan sumber scope, akses metrik populasi, RLS snapshot/kepemilikan kebutuhan/rencana, serta wewenang aktivasi/pembatalan. Menambah role ke `tna.*` saja dapat membocorkan data lintas tim dan tidak diizinkan.

Bukti lokal: [laporan T6](../plans/markdown/tna-phase-1-t6-report.md); tidak menyatakan schema/guard TNA sudah diterapkan hosted. Inventaris Fase 0 di awal dokumen tetap catatan historis; katalog capability dan kode live adalah acuan akses sekarang.

### Rencana lanjutan RLS peserta

Usulkan pekerjaan terpisah `can_access_peserta(auth.uid(), peserta_id, module)` sebagai policy SELECT bagi leader: memakai approval approved + access group peserta, fail closed pada scope kosong, indeks join terkait dan parity E2E untuk all/self/team/none. Audit dahulu policy service-role dan relasi `trainer_id`; migrasi bertahap per resource setelah parity terbukti. Rencana ini tidak menambahkan policy peserta baru atau mengubah shared mailbox.
