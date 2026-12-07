# Riwayat latihan lintas akun Admin dan Trainer

Status **Implementasi lokal, verifikasi berlangsung** · Lane D karena menyangkut izin baca lintas akun.

## Requirement

Admin dan Trainer bisa saling membuka riwayat latihan yang mereka jalankan dari halaman Riwayat KETIK, PDKT, dan Telefun. Tambahkan pilihan **Admin & Trainer** pada ketiga halaman. Akun Admin dan Trainer melihat cakupan yang sama, termasuk sesi sendiri, sesi rekan sesama role, dan sesi dari role lainnya. Daftar menampilkan skenario, tanggal, akun pelaksana, peserta simulasi bila ada, serta status dan skor telaah yang tersedia. Detailnya menampilkan percakapan dan hasil telaah yang tersimpan, beserta rekaman Telefun jika tersedia.

Yang menentukan cakupan adalah akun pelaksana yang tersimpan di `user_id`. Contohnya, sesi yang dijalankan Trainer untuk seorang Agent tetap tampil dengan Trainer sebagai pelaksana dan Agent sebagai peserta. Sesi yang dijalankan akun Agent atau Leader sendiri berada di luar pilihan ini. Izin pilihan baru hanya untuk Admin dan Trainer yang lolos pemeriksaan autentikasi biasa.

Pilihan **Admin & Trainer** hanya-baca, termasuk ketika sesi yang dipilih milik akun sendiri. Tindakan latihan, penghapusan, balas email, perubahan anotasi, dan pemicu telaah tetap mengikuti jalur dan izin yang sudah berlaku. CSV, PDF, unduh lampiran, dan putar ulang sebagai latihan baru berada di luar cakupan pilihan baru.

## Design

### Perilaku saat ini

| Modul      | Halaman dan perilaku saat ini                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KETIK      | `/ketik/history`. Daftar, ringkasan, dan detail dibatasi pemilik melalui `resolveAccountScope`. Daftar sudah berpaginasi dan detail dimuat terpisah. [Route KETIK](../../apps/api/src/routes/ketik-history.ts)                                                                                                      |
| PDKT       | `/pdkt/history`. Daftar dan detail memakai JWT pengguna serta filter pemilik. Evaluasi email dari mailbox mempunyai jalur otorisasi tersendiri. [Route PDKT](../../apps/api/src/routes/pdkt/history.ts) · [Layanan riwayat PDKT](../../apps/api/src/services/pdkt/history-service.ts)                               |
| Telefun    | `/telefun/history`. Daftar hingga 50 entri dan detail sudah lintas akun bagi Admin/Trainer melalui `telefun.manage`. Akses rekaman lintas akun memakai `telefun.recording.read`. [Sesi Telefun](../../apps/api/src/routes/telefun/sessions.ts) · [Rekaman Telefun](../../apps/api/src/routes/telefun/recordings.ts) |
| Monitoring | Admin dan Trainer sudah bisa membuka riwayat lintas akun ketiga modul, termasuk sesi dari role lain. Leader memakai konteks tim SIDAK yang disetujui. [Layanan Monitoring](../../apps/api/src/services/monitoring-sessions-service.ts)                                                                              |

### Halaman Riwayat

- Di KETIK dan PDKT, tampilan awal tetap menampilkan **Riwayat saya**. Di Telefun, gunakan label **Semua panggilan** untuk tampilan awal Admin/Trainer yang sekarang sudah lintas akun. Tambahkan pilihan **Admin & Trainer** pada tiap halaman. Leader dan Agent tetap menggunakan tampilan riwayat masing-masing tanpa pilihan baru.
- Pada pilihan baru, sediakan pencarian nama pelaksana atau skenario serta filter status. Daftar dipaginasi di server. Pisahkan label **Pelaksana** dan **Peserta** agar sesi atas nama orang lain mudah dikenali. Simpan pilihan dan filter di URL supaya tombol Kembali dapat mengembalikan posisi pengguna setelah membaca detail.
- Gunakan komponen `SessionReview` yang sudah dipakai Monitoring dan SIDAK untuk menampilkan detail dari endpoint khusus pilihan baru. Tampilkan label **Hanya baca**. Saat transkrip, skor, atau rekaman belum tersedia, jelaskan statusnya dan tampilkan bagian yang sudah tersimpan. [Komponen detail sesi](../../apps/web/src/routes/monitoring/components/SessionReview.tsx)

### Kontrak akses dan data

1. Tambahkan capability `practice.history.staff.read` di `packages/types/src/access.ts` untuk `admin` dan `trainer`. Gunakan typed Hono RPC untuk `GET /api/v1/practice/history/:module` dan `GET /api/v1/practice/history/:module/:id`. Akses route ditentukan dari profil yang diselesaikan middleware. Setiap permintaan detail mengulang pemeriksaan cakupan, termasuk ketika URL dibuka langsung.
2. Gunakan `monitoring_sessions` sebagai proyeksi daftar. Tambahkan view baca service-role-only yang membatasi role pelaksana di database sebelum filter, hitung, dan pagination. Ambil peran terkini dari `profiles` milik `history.user_id`. Profil hilang atau ditandai terhapus berada di luar cakupan. Perubahan role pelaksana berlaku pada permintaan berikutnya. Gunakan aturan cakupan yang sama pada pencarian detail, dengan pencocokan modul dan ID serta sumber legacy yang sama. Putuskan akses saat pembacaan data dengan predikat yang sama untuk detail, evaluasi, transkrip, dan sebelum menandatangani URL rekaman.
3. Masukkan KETIK yang telah masuk riwayat, PDKT yang telah dibalas dan tersimpan sebagai riwayat, serta panggilan Telefun `completed`/`failed`. Status telaah masih boleh menunggu/gagal setelah sesi selesai. Sertakan hasil Telefun lama dari `results` jika pelaksananya memenuhi cakupan dan sumber kanonis untuk ID tersebut tidak ada. Sumber kanonis selalu diutamakan bila ID bertabrakan. Sesi staf yang sedang aktif tetap dibuka melalui alur latihan.
4. Gunakan kembali pembaca detail Monitoring setelah menerapkan pembatasan sumber di query detail. PDKT mengirim proyeksi email/replay yang disanitasi melalui helper yang sudah ada, termasuk proteksi kunci jawaban, persona internal, dan routing penerima. Telefun hanya menandatangani rekaman dari referensi sesi yang telah diotorisasi, dengan TTL yang mengikuti jalur existing. Daftar tidak memuat isi percakapan, payload internal, atau URL bertanda tangan. Route membedakan `403` untuk role yang tidak berhak, `404` untuk sesi hilang atau di luar cakupan, dan kegagalan baca dari daftar kosong yang sah.
5. Migrasi bersifat aditif untuk view baca, dengan rollback pendamping. Pertahankan policy RLS dan grant tabel saat ini. Landing, progres pribadi, kuota, atribusi riwayat, biaya AI, sharing mailbox PDKT, serta izin Monitoring dan SIDAK tetap mengikuti kontrak masing-masing.

### Perbedaan dokumentasi dan kode yang relevan

- Matriks RBAC menyebut detail riwayat KETIK `self/admin/trainer assignment`. Handler detail hanya membaca riwayat akun sendiri. [RBAC KETIK](../../docs/auth-rbac.md#matriks-endpoint-backend) · [Handler KETIK](../../apps/api/src/routes/ketik-history.ts)
- Matriks RBAC mencatat cakupan Monitoring `all` pada baris yang juga mengizinkan Leader. Implementasi menyaring Leader ke peserta tim SIDAK yang disetujui. Komentar route detail juga menyebut `admin-only`, sementara handler memakai `monitoring.read` dan resolver scope. [RBAC Monitoring](../../docs/auth-rbac.md) · [Route Monitoring](../../apps/api/src/routes/ai.ts) · [Resolver scope Monitoring](../../apps/api/src/services/monitoring-sessions-service.ts)
- Matriks RBAC Telefun menandai Leader/Agent tidak memiliki akses ke daftar, detail, dan pemutaran rekaman. `telefun.use` mengizinkan semua role pada route tersebut, dengan akses milik sendiri untuk Leader/Agent. Matriks juga menulis akses rekaman selalu `self`, sementara Admin/Trainer bisa membaca lintas akun melalui `telefun.recording.read`. Diagram Telefun menyebut jalur baca berbasis pemilik/RLS tanpa mencantumkan pengecualian baca lintas akun lewat backend. [RBAC Telefun](../../docs/auth-rbac.md) · [Diagram Telefun](../../docs/telefun.md#active-runtime) · [Middleware Telefun](../../apps/api/src/routes/telefun.ts) · [Rekaman Telefun](../../apps/api/src/routes/telefun/recordings.ts)
- Tabel RLS menulis KETIK `Read/Write/Delete (Own)`, sementara penulisan langsung memakai JWT pengguna sudah dicabut dan finalisasi memakai backend. [Dokumentasi database](../../docs/database.md#ketik--penulisan-history-hanya-melalui-backend) · [Migrasi KETIK](../../supabase/migrations/20261015120000_ketik_history_backend_insert_only.sql)

## Tasklist

- [ ] Tambahkan Playwright API E2E dengan Supabase lokal dan fixture Admin, Trainer, Agent, dan Leader. Jalankan RED untuk kebutuhan akses dua arah. Uji sesi sendiri, lintas role, antar akun dengan role sama, sesi staff atas nama peserta Agent, serta sesi yang memang dijalankan Agent/Leader. Pastikan daftar, hitungan, filter, detail URL langsung, dan perubahan role mengikuti cakupan yang sama.
- [ ] Tambahkan capability, view baca dan rollback SQL, serta route daftar dan detail. Jalankan GREEN. Verifikasi route dengan JWT Leader/Agent serta tanpa login. Periksa akses Data API langsung dengan JWT pengguna agar riwayat lintas akun tetap terbatas ke backend. Uji data lama, ID yang ada pada dua sumber Telefun, sesi Telefun aktif, payload PDKT yang disanitasi, dan penandatanganan rekaman dari sesi yang lolos cakupan.
- [ ] Integrasikan pilihan dan detail hanya-baca di tiga halaman. Playwright browser harus membuktikan Admin membuka sesi Trainer dan Trainer membuka sesi Admin, dengan identitas pelaksana yang benar, detail tersedia, kontrol mutasi absen, dan filter pulih saat kembali. Uji regresi jalur personal, Monitoring/Leader, mailbox PDKT, dan pembersihan cache saat berganti akun.
- [ ] Jalankan regresi fokus serial (`ketik-history-api`, `ketik-history-browser`, `pdkt-flow-riwayat`, `telefun-history-list-api`, `telefun-history`, `monitoring-riwayat-api`), review Lane D, uji migrasi/rollback/reapply lokal, `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan `git diff --check`. Semua E2E memakai `retries: 0`, target loopback atau disposable yang terverifikasi, serta data fixture.
- [ ] Dokumentasikan kontrak baru dan koreksi perbedaan yang relevan di `docs/auth-rbac.md`, `docs/modules.md`, `docs/database.md`, dan `docs/telefun.md`. Catat perubahan di `CHANGELOG.md` pada commit implementasi. Sinkronkan urutan rilis migrasi dan API/web. Penerapan migrasi remote dan deploy produksi mengikuti otorisasi terpisah.

## Bukti lokal

- RED Playwright API mengembalikan 404 pada route daftar yang belum ada. Setelah implementasi, proyek `practice-staff-history-real-backend` lulus 1/1 dengan cakupan tiga modul, akses dua arah, penolakan Leader/Agent, riwayat Telefun legacy dan duplikat ID, serta perubahan role pelaksana.
- Regresi API KETIK, Telefun, dan Monitoring lulus 15/15. Pada run gabungan tersebut, test fitur baru sempat gagal di setup karena fixture Telefun aktif belum memiliki ID. Fixture diperbaiki dan test fitur diverifikasi pada run fokus terpisah.
- Migrasi lokal, rollback, dan reapply view berjalan. Pemeriksaan grant SELECT lokal menghasilkan `anon=false`, `authenticated=false`, dan `service_role=true`.
