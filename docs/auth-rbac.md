# Authentication & Role-Based Access Control (RBAC)

### 3. Profile Read Contract & Recovery

- **PROFILE_FIELDS**: Gunakan subset kolom yang memang diperlukan untuk kueri feature-specific, batasi hanya pada field yang benar-benar ada di skema database.
- **Terminal states tetap hard-fail**: Jika profil berhasil terbaca dan status menunjukkan `rejected` atau `is_deleted = true`, sesi harus dianggap tidak valid dan user di-redirect ke landing page.
- **Pending tetap diarahkan ke waiting approval**: Jika profil berhasil terbaca dan status `pending`, user diarahkan ke `/waiting-approval`. Guard route web (`requireAuth`, `requireCapability`, `guardStaffHome` di `apps/web/src/router/guards.ts`) menerapkan aturan yang sama pada tautan langsung dan refresh: hanya status `active` (termasuk `approved` lama) yang boleh membuka halaman aplikasi, dan status yang tidak dikenali ikut diarahkan ke `/waiting-approval`. `/account` dan `/reset-password` cukup membutuhkan sesi.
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

Pembacaan kebutuhan/rencana/roster/program, QA/periode/metadata parameter dan validasi peserta tetap memakai `createUserClient(token)` agar RLS berlaku. Peserta harus terlihat, unik, 1–200, dan bukan agent non-service. Snapshot baseline dan roster dikunci trigger sesudah aktivasi bahkan untuk service-role; revision/lock menjamin satu pemenang pada transisi bersamaan. Detail implementasi dan alasan guard (mitigasi crash saat EXECUTE revoked) ada di [laporan T6 TNA Fase 1](archive/plans/tna-phase-1-t6-report.md) dan bagian kontrak fungsi di [`architecture.md`](architecture.md#kontrak-fungsi-di-schema-yang-diekspos-public-graphql_public).

`DataScope` mesin metrik Fase 1 selalu `{ kind: "all" }`, sesuai admin/trainer. Sebelum leader dibuka harus diputuskan sumber scope, akses metrik populasi, RLS snapshot/kepemilikan kebutuhan/rencana, serta wewenang aktivasi/pembatalan. Menambah role ke `tna.*` saja dapat membocorkan data lintas tim dan tidak diizinkan.

Bukti lokal: [laporan T6](archive/plans/tna-phase-1-t6-report.md); tidak menyatakan schema/guard TNA sudah diterapkan hosted. Inventaris Fase 0 di awal dokumen tetap catatan historis; katalog capability dan kode live adalah acuan akses sekarang.

### Rencana lanjutan RLS peserta

Usulkan pekerjaan terpisah `can_access_peserta(auth.uid(), peserta_id, module)` sebagai policy SELECT bagi leader: memakai approval approved + access group peserta, fail closed pada scope kosong, indeks join terkait dan parity E2E untuk all/self/team/none. Audit dahulu policy service-role dan relasi `trainer_id`; migrasi bertahap per resource setelah parity terbukti. Rencana ini tidak menambahkan policy peserta baru atau mengubah shared mailbox.

## Ruang nonton

- `live.rooms.manage` (admin/trainer) membuat ruang, dan hanya pembuatnya atau admin yang mengendalikannya; `live.rooms.watch` untuk semua peran, dibatasi cara masuk ruang (terbuka, kode, proyektor). Menu Ruang nonton hanya tampil bagi pemegang `live.rooms.manage`; leader dan agen membuka tautan dari trainer. `GET /public/live-rooms/watch` tanpa login: kuncinya token tautan tamu di header, mati saat ruang ditutup atau tautan diganti, dan hanya memuat peserta yang dipasang trainer. Spec `live-rooms-api.spec.ts`.
- `klasik.landing` (admin) membuka laman `/klasik`. KLASIK masih uji coba, jadi trainer, leader, dan agen belum melihat menunya. `klasik.settings.manage` (admin) membuka Pengaturan KLASIK: satu daftar kasus dan paket yang dipakai bersama, termasuk mengunggah berkas. Kunci jawaban tidak ikut dikirim bersama antrean. Spec `klasik-landing.spec.ts`, `klasik-verifikasi.spec.ts`, `klasik-pengaturan.spec.ts`, `klasik-api.spec.ts`, dan `klasik-walkin-api.spec.ts`. Data Walk-in terlihat oleh pemiliknya dan pemegang `klasik.settings.manage`, yang juga satu-satunya yang boleh menghapusnya.
- Ruang PDKT: `POST /live-rooms/activity` memakai `pdkt.mailbox.reply`. Akun agen dan leader selalu melapor sebagai peserta tertautnya; hanya admin/trainer yang boleh menyebut peserta lain. Email hanya bisa tampil bila ditujukan ke peserta itu dan belum dibalas.

## Akses mailbox bersama PDKT

- Batas latihan PDKT `0` (role atau override per pengguna) berarti PDKT belum dibuka untuk akun itu. Akun tersebut tidak bisa membuka ruang simulasi, membaca daftar atau detail email bersama, maupun membalasnya. Tombol **Mulai simulasi** nonaktif dengan keterangan, dan tautan langsung ke ruang kembali ke landing.
- Batas positif yang sudah habis hari ini tetap boleh masuk, membaca, dan membalas email yang tertunda. Yang dibatasi hanya pembuatan email baru.
- Penegakan berlapis dengan aturan batas yang sama (`resolve_practice_limit`): guard API `requirePracticeOpen("pdkt")` pada `GET /pdkt/mailbox`, `GET /pdkt/mailbox/:id`, dan `POST /pdkt/mailbox/reply` (403 `PRACTICE_NOT_ALLOWED`); policy SELECT `pdkt_mailbox_select_assigned`; dan trigger `pdkt_mailbox_reply_requires_practice` yang menolak RPC balasan dari JWT pengguna dengan batas `0`. Migrasi `20261211120000_pdkt_mailbox_practice_access`; spec `pdkt-practice-access-api.spec.ts` dan `pdkt-flow-access.spec.ts`.
- Selain batas itu, email melekat ke pesertanya sejak migrasi `20261224160000_simulation_assignments`: admin/trainer membaca semua email; akun lain hanya email buatannya dan email untuk peserta yang tertaut (akun tanpa tautan juga email tanpa peserta). Policy yang sama dan trigger balasan menegakkannya; spec `simulation-assignments-api.spec.ts`.
- Pengecualian baca: akun di `pdkt_mailbox_monitors` (izin "Pantau email PDKT", diberikan admin/trainer di halaman Pengguna) membaca semua email, tetapi tidak bisa membalas email milik peserta lain. Migrasi `20261224170000_pdkt_mailbox_monitors`.
- Izin RBAC (`pdkt.use`, `pdkt.mailbox.read`) tetap syarat terpisah; batas latihan tidak memberi izin modul.

## Riwayat latihan Admin dan Trainer

`practice.history.staff.read` (Admin, Trainer) membuka jalur baca hanya-baca di `apps/api/src/routes/practice-history.ts`:

- `GET /v1/practice/history/:module` dan `GET /v1/practice/history/:module/:id`: daftar dan detail ringkas dari view service-role `practice_staff_history`.
- `GET /v1/practice/history/ketik/:id/sesi` dan `GET /v1/practice/history/ketik/:id/telaah`: detail sesi dan status/hasil telaah KETIK dalam bentuk yang sama dengan riwayat pemilik, dibaca atas nama pemilik setelah sesi terbukti ada di `practice_staff_history`.
- `GET /v1/practice/history/pdkt/:id/sesi`: sesi PDKT dalam proyeksi yang sama dengan `GET /v1/pdkt/history/:id` milik pemilik (config hanya id skenario dan identitas konsumen, email tanpa `recipientContext`/`attachmentDiagnostics`, `to` email konsumen dikosongkan), `user_email` selalu `null`, dibaca setelah sesi terbukti ada di `practice_staff_history`.

Cakupan mengikuti role terkini akun pelaksana: sesi milik akun yang bukan lagi Admin/Trainer, atau yang profilnya terhapus, menjadi 404. Sesi Telefun staf dibuka lewat `GET /v1/telefun/history/:id`, yang memang sudah lintas akun untuk Admin/Trainer. Spec: `practice-staff-history-api.spec.ts`.
