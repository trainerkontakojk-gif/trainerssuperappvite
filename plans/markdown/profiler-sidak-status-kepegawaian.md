# Status kepegawaian di Profiler/KTP dan riwayat SIDAK

23 Desember 2026 · Rencana implementasi · Acuan kode `d7f117e0` · Lane D saat implementasi

## Requirement

Trainer dapat menjadwalkan resign dari profil peserta. Sesudah hari terakhir bekerja, peserta keluar dari daftar operasional. Saat trainer membuka kembali laporan SIDAK 2026 dengan data, aturan, filter dan hak akses yang sama, angka serta pengelompokan tim harus tetap sama.

Contoh penerimaan memakai asumsi hari terakhir bekerja Orysa dan Mas Bayu **31 Desember 2026**. Konfirmasi tanggal dan ID peserta masing-masing sebelum pencatatan nyata. Gunakan data sintetis untuk pengujian.

| Waktu atau periode yang dilihat                              | Hasil yang diharapkan                                                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profiler sampai 31 Desember 2026, termasuk hari terakhir     | Keduanya masih masuk jumlah aktif. Setelah dijadwalkan, tampilkan label Akan Resign dan tanggal.                                                               |
| Profiler mulai 1 Januari 2027 pukul 00.00 WIB                | Keduanya otomatis masuk filter Resign. Jumlah aktif turun dua jika peserta lain tetap. Folder asli dan ID tetap.                                               |
| SIDAK Januari–Desember 2026, dibuka kembali pada 2027        | Detail, temuan, skor, ranking, pembanding, rekap tim/leader, cakupan dan ekspor tetap sesuai data awal.                                                        |
| SIDAK Januari 2027, periode 16 Desember 2026–31 Januari 2027 | Pertahankan audit sah selama masih bekerja, termasuk layanan 16–31 Desember. Tampilkan keterangan tanggal resign.                                              |
| SIDAK Februari 2027 dan sesudahnya, selama belum kembali     | Tidak masuk daftar agen aktif, pilihan input baru, ranking periode, target audit atau hitungan belum diaudit. Riwayat tetap dapat dibuka melalui periode asal. |

Tidak memindahkan atau menghapus peserta, menyalin temuan, mengubah tim, mengubah rumus skor, menonaktifkan akun login, atau mengubah Google Sheet sampling. Pencatatan resign tidak mencabut akses login. Pengelolaan akses dilakukan terpisah.

## Design

### Perilaku yang perlu diubah

- [Pindah folder](../../apps/api/src/services/profiler-service.ts) mengubah `batch_name` yang dipakai untuk pengelompokan SIDAK. [Skema temuan](../../supabase/migrations/001_sidak_core.sql) mengaitkan `qa_temuan.peserta_id` dengan penghapusan berantai. Sediakan tampilan Resign di atas data yang sama.
- [Direktori agen](../../apps/api/src/services/sidak/agent-directory.ts), [dashboard](../../apps/api/src/services/sidak/dashboard-data.ts) dan [laporan](../../apps/api/src/services/sidak/report-data.ts) memiliki jalur baca berbeda. Sebagian menyaring akun nonaktif atau terhapus sebelum memilih periode. Penyaringan itu dapat menghilangkan hasil lama walau temuan masih ada.
- [Cakupan Audit](../../apps/api/src/services/sidak/management-report-coverage.ts) memakai satu daftar peserta untuk seluruh rentang. Untuk laporan lintas bulan, tentukan peserta yang wajib diaudit per bulan.
- [Dokumentasi laporan](../../docs/SIDAK_LOGIC_AND_SCORING.md) masih menyebut batas bulan kalender. [Kode laporan](../../apps/api/src/services/sidak/management-report.ts) dan [glosarium](../../docs/glossary-qa.md) memakai periode QA berjalan. Ikuti kode dan glosarium, perbaiki dokumentasi saat implementasi.

### Status dan riwayat kerja

Gunakan tanggal lokal Asia/Jakarta. API menghitung satu status `active | scheduled | resigned` dari riwayat dan tanggal acuan. Hari terakhir bekerja inklusif. Status berubah pada awal hari berikutnya tanpa tugas terjadwal. Web menampilkan hasil API dan memuat ulang saat hari berganti atau tab kembali aktif.

| Aksi                              | Syarat                                                                         | Hasil                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Tandai Resign                     | Aktif, hari terakhir valid                                                     | Akan Resign jika hari terakhir hari ini atau sesudahnya. Tanggal lampau perlu konfirmasi dampak sebelum langsung berlaku. |
| Ubah tanggal atau Batalkan Resign | Akan Resign                                                                    | Hitung ulang status atau kembali Aktif. Simpan jejak koreksi.                                                             |
| Lewat hari terakhir               | Akan Resign                                                                    | Resign secara otomatis.                                                                                                   |
| Aktifkan Kembali                  | Resign, tanggal masuk kembali setelah hari terakhir dan paling lambat hari ini | Aktif sejak tanggal masuk kembali. Bulan selama jeda tetap dikecualikan.                                                  |
| Koreksi salah catat               | Resign yang tercatat keliru                                                    | Minta alasan dan konfirmasi dampak, batalkan catatan yang salah, lalu hitung ulang. Bedakan dari kembali bekerja.         |

**Penyimpanan.** Simpan empat atribut yang disepakati dalam tabel riwayat `profiler_resignations` agar aktivasi kembali tidak menghapus jeda kerja. Satu baris per kejadian dengan ID, `peserta_id`, `last_working_date` bertipe DATE, `resignation_note` opsional, `resignation_recorded_at`, `resignation_recorded_by`, serta `resumed_on` dan status catatan `open | resumed | cancelled`. Status catatan menyatakan hasil tindakan admin. Status kepegawaian tetap diturunkan dari tanggal. Peserta tanpa riwayat mengikuti perilaku lama. Jangan menebak tanggal dari nama folder atau status akun.

- FK peserta dengan RESTRICT, maksimal satu catatan terbuka per peserta, larang jeda tumpang tindih. Validasi perubahan dalam satu transaksi dengan penguncian peserta, fungsi transisi tunggal serta syarat status dan versi yang diharapkan. Bila sudah berubah, balas konflik dan minta muat ulang. Catat aktor, waktu, aksi dan perubahan tanggal untuk audit.
- Migrasi aditif beserta rollback di [migrations](../../supabase/migrations) dan [rollbacks](../../supabase/rollbacks). Batasi tabel baru ke service role, aktifkan RLS, tanpa akses langsung web. Pisahkan catatan sensitif dari respons umum, log aktivitas, ekspor, KTP saya dan laporan SIDAK.
- ID peserta menjadi acuan. [Duplikasi folder lintas tahun](../../apps/api/src/services/profiler-folder-service.ts) membuat baris peserta baru. Tinjau duplikat yang sudah ada sebelum pencatatan. Jangan menggabungkan berdasarkan nama atau NIK saja. Pada duplikasi operasional, lewati peserta yang sudah keluar sebelum tahun tujuan dan cegah salinan yang kehilangan jadwal resign. Tampilkan jumlah serta alasan yang dilewati.

### API dan Profiler/KTP

1. Definisikan kontrak aksi, tanggal, status dan respons di [packages/types](../../packages/types/src). Tambahkan rute aksi di [profiler.ts](../../apps/api/src/routes/profiler.ts) melalui Hono RPC. Gunakan `profiler.write` dan verifikasi scope peserta sebelum membaca detail atau memutasi. Ambil aktor dan waktu dari server. Jalur edit umum, salin dan impor tidak boleh menulis status secara terselubung.
2. Terapkan filter sebelum paginasi pada daftar, pencarian, hitungan folder dan statistik. Filter **Aktif** mencakup **Akan Resign** sampai hari terakhir. **Akan Resign** adalah subset. **Resign** merangkum seluruh folder dalam tahun dan scope terpilih. **Semua** menampilkan tiap ID satu kali. Ulang tahun dan pemilih operasional memakai daftar aktif. Ekspor Profiler mengikuti filter yang terlihat.
3. Pada [halaman Profiler](../../apps/web/src/routes/profiler), tampilkan aksi sesuai status dan izin. Formulir memuat nama, folder asal, hari terakhir, catatan opsional, tanggal efektif otomatis dan ringkasan dampak. Sediakan konfirmasi, pesan gagal yang jelas, fokus keyboard dan tata letak ponsel. Kelola dialog dengan satu reducer. Setelah berhasil, segarkan daftar, hitungan, detail dan cache SIDAK.
4. Cegah penghapusan biasa terhadap peserta yang memiliki riwayat resign atau temuan QA, termasuk lewat operasi massal. Tawarkan Tandai Resign untuk peserta aktif. Pertahankan pengaman hapus folder/tahun dan periksa seluruh isi termasuk yang tersembunyi.

### Aturan SIDAK per periode

Sediakan satu layanan backend yang memuat riwayat secara berkelompok setelah pembatasan akses. Pisahkan tiga pertanyaan berikut.

1. **Siapa yang aktif hari ini?** Gunakan tanggal WIB untuk operasi saat ini. Pemilih input historis mencari peserta berdasarkan periode yang dipilih agar koreksi lama tetap bisa dilakukan.
2. **Audit mana yang masuk laporan?** Pertahankan periode asal dari `period_id` dan sheet QA. Tanggal layanan menentukan apakah pekerjaan dilakukan saat masih bekerja. Jangan memindahkan tiket antarbulan atau menyaring seluruh tahun berdasarkan status hari ini. Gunakan [fungsi kalender bersama](../../packages/types/src/sidak-calendar.ts) untuk awal periode dan awal periode berikutnya. Pertahankan [aturan penilaian](../../docs/SIDAK_SCORING_GUARDRAILS.md), termasuk sesi tanpa temuan dan pengecualian per jabatan yang sudah berlaku.
3. **Siapa yang wajib memenuhi target?** Aturan untuk periode sebagian aktif seperti Januari 2027 adalah tetap menghitung audit nyata pada skor dan ranking, tetapi membebaskan agen dari target lima sesi dan kategori belum diaudit untuk bulan tersebut. Hitung cakupan hanya dari agen wajib audit pada pembilang dan penyebut. Tampilkan audit parsial secara terpisah. Untuk Februari tanpa masa kerja, keluarkan sepenuhnya. Penyebut `x/N` hanya menghitung bulan wajib, gunakan tanda pisah bila N nol. Disetujui Fajar pada 23 Desember 2026.

Contoh uji dengan dua agen resign dan satu agen tetap yang semuanya aktif selama 2026. Penyebut Cakupan Audit Desember adalah 3. Dengan usulan di atas, Januari dan Februari masing-masing 1. Dua audit sah milik agen resign di Januari tetap terlihat di rekap kinerja. Jika hanya agen tetap diaudit pada Februari, cakupannya 100%.

- Untuk peserta dengan riwayat resign, pertahankan hasil periode kerja walaupun akun kemudian dinonaktifkan. Sesuaikan filter sebelum baris hilang dari kueri. Pertahankan aturan akun lain dan perlakuan khusus akun terhapus. Jangan mengaktifkan `showArchived` global. Batasi tetap sesuai izin pemanggil, tim, peserta dan layanan. Status kerja tidak memberikan hak login atau akses tambahan.
- Terapkan aturan yang sama pada direktori termasuk `month=latest`, detail, pembanding, dashboard, ranking, laporan data/manajemen, rekap leader dan ekspor Excel/PDF. Periksa juga jalur baca mandiri seperti heatmap, slide, quickview dan forecast. Pertahankan kontribusi historis, keluarkan agen dari daftar operasional setelah resign. Jangan menjanjikan rekonstruksi perubahan tim atau izin lain di masa lalu.
- Hitung per peserta dan periode sebelum agregasi rentang, termasuk periode pembanding. Samakan hasil jalur cache dan kueri langsung. Batalkan cache terkait setelah mutasi dan cegah status kemarin bertahan melewati tengah malam WIB.

### Input, impor dan koreksi

- Gunakan validasi backend yang sama pada [pratinjau dan penyimpanan batch, edit serta sesi tanpa temuan](../../apps/api/src/services/sidak/temuan-service.ts). Periksa ulang saat menyimpan karena status bisa berubah setelah pratinjau. [Panel impor](../../apps/web/src/routes/sidak/hooks/useTemuanImport.ts) menampilkan alasan dan baris yang perlu diperbaiki. Jangan menyimpan sebagian batch yang gagal validasi.
- Contoh Januari 2027 untuk peserta yang terakhir bekerja 31 Desember 2026. Terima layanan 31 Desember meskipun diinput belakangan. Tolak layanan 1 Januari selama jeda. Tanggal input dan tanggal sampling tidak menggantikan tanggal layanan. Impor ulang tetap mengikuti aturan duplikat. Peserta yang tidak ditemukan dilewati dan dilaporkan tanpa membuat profil baru.
- **Keputusan untuk tanggal kosong.** Pertahankan data lama termasuk sesi tanpa temuan. Untuk input baru di periode parsial, wajibkan tanggal layanan yang valid, termasuk pada jalur sesi tanpa temuan yang saat ini hanya menerima peserta, periode dan layanan. Untuk periode penuh tetap ikuti aturan lama. Jika ada data bertentangan dengan tanggal resign yang diajukan, tampilkan dampaknya dan minta penyelesaian sebelum menyimpan. Jangan menghapus atau menyembunyikan temuan lama secara otomatis.

## Tasklist

### 1. Kunci aturan dan buktikan kegagalan awal

- [x] Kedua aturan sudah disetujui Fajar. Periksa duplikasi lintas tahun serta jalur tulis lain yang dapat melewati validasi.
- [ ] Ikuti [workflow Lane D](../../docs/AGENT_WORKFLOW.md). Siapkan Supabase lokal atau disposable khusus tes, dua peserta sintetis yang resign, satu kontrol aktif, akun tertaut dan tanpa akun, serta pemanggil di luar scope.
- [ ] Buat Playwright E2E terfokus dan rekam RED karena perilaku belum tersedia sebelum kode runtime. Simpan pembanding 2026 per ID, bulan dan tim dari data yang sama, termasuk sesi bersih, temuan, skor, urutan ranking, cakupan dan isi ekspor. Abaikan waktu cetak dan label status terkini.

### 2. Implementasi bertahap

- [x] Buat migrasi dan rollback, kontrak bersama, layanan tanggal dan transisi, otorisasi, audit serta penanganan konflik. Uji replay dan rollback lokal.
- [x] Implementasikan API dan UI Profiler, filter, hitungan, pengaman hapus dan perilaku duplikasi. Pastikan tindakan tidak mengubah login atau folder.
- [x] Implementasikan validasi input SIDAK dan pemilih historis. Terapkan pembacaan per periode pada semua konsumen, hitungan cakupan, ekspor serta invalidasi cache sebelum membuka aksi resign kepada pengguna.
- [x] Catat keputusan bertanggal di [decisions.md](../../docs/decisions.md), perbarui glosarium, kontrak laporan, dokumentasi arsitektur dan changelog sesuai perubahan yang benar-benar dikirim.

### 3. Verifikasi dan kriteria selesai

Nama spesifikasi baru berikut adalah usulan. Daftarkan proyek API lokal di konfigurasi Playwright bila diperlukan. Jalankan satu per satu dengan satu worker.

- [ ] **profiler-sidak-employment-api.spec.ts** — jadwal, ubah, batal, koreksi, kembali bekerja, jeda dan resign kedua. Uji konflik dua penulis, penolakan di luar scope, privasi catatan, akun nonaktif, tanpa akun, hapus massal, duplikasi, cache serta impor setelah status berubah.
- [ ] **profiler-employment.spec.ts** dan **sidak-employment.spec.ts** — desktop dan hermetik `@hp` untuk setiap layar yang berubah. Periksa screenshot. Kunci waktu dengan `page.clock.setFixedTime` dan kendalikan waktu server fixture secara terpisah. Buktikan batas 15/16 Desember dan 31 Desember pukul 23.59/1 Januari pukul 00.00 WIB tanpa menunggu jam nyata.
- [ ] **Bukti utama** — lewat backend dan database lokal, bandingkan hasil 2026 sebelum penjadwalan, setelah efektif dan sesudah akun login dinonaktifkan. Cocokkan metrik serta isi file unduhan dengan pembanding, termasuk tim asal. Pastikan tahun 2027 tidak menampilkan kewajiban Februari. Uji laporan Januari–Februari, filter individu, pembanding, penyebut nol dan aktivasi kembali.
- [x] Jalankan regresi yang terdampak termasuk `sidak-temuan-import-dates.spec.ts`, `sidak-management-reports-api.spec.ts`, `sidak-management-reports.spec.ts`, `sidak-ranking.spec.ts` dan `profiler-workspace.spec.ts`. Bedakan bukti hermetik, backend lokal dan tes yang belum berjalan.
- [x] Selesaikan tinjauan kode, UI, skema, akses dan migrasi sesuai Lane D. Jalankan pemeriksaan workspace terdampak, lalu `pnpm typecheck`, `pnpm lint`, `pnpm build` dan `git diff --check`. Catat perintah, hasil dan batas verifikasi.

### 4. Rilis dan pemulihan

- [ ] Pisahkan persetujuan migrasi Supabase remote dari PR. Setelah persetujuan, terapkan skema aditif sebelum API dan UI. Fajar melakukan merge ke main. Jangan menjalankan E2E di produksi.
- [ ] Sebelum pencatatan nyata, cocokkan identitas, folder dan hari terakhir tiap agen. Simpan pembanding laporan 2026 di lokasi berizin. Setelah pencatatan, verifikasi ulang angka dan status melalui tampilan yang berwenang. Jangan memasukkan identitas atau penjadwalan dua agen ke migrasi.
- [ ] Jika angka berubah tanpa alasan, hentikan pencatatan baru dan pulihkan versi pembacaan yang terverifikasi. Pertahankan riwayat dan blokir input yang tidak dapat divalidasi. Gunakan pembatalan atau koreksi teraudit untuk salah input. Rollback skema hanya bila data aman dan dependensi sudah dilepas. Jangan menghapus riwayat produksi sebagai langkah pemulihan otomatis.

## Catatan implementasi lokal

- Setelah pemeriksaan capability dan scope, API menulis ke `profiler_employment_events`. Trigger internal memeriksa versi dan memperbarui riwayat dalam transaksi yang sama. Tidak ada RPC publik baru. Duplikasi melewati peserta dengan resign terjadwal atau sudah efektif agar salinan baru tidak menghilangkan status mereka.
- RED browser terjadi karena tombol Tandai Resign belum ada. RED database terjadi karena tabel riwayat belum ada. Rollback mengembalikan kegagalan itu, lalu migrasi diterapkan kembali pada Supabase disposable.
- Dua E2E API dengan basis data lokal lulus. Satu peserta sintetis dengan akun tertaut dipakai untuk membandingkan dashboard dan laporan 2026, termasuk setelah akun nonaktif dan resign efektif. Pengujian juga mencakup pembatalan, aktivasi kembali, konflik versi, penolakan hak akses, periode parsial, sesi tanpa temuan, penolakan seluruh batch campuran dan penolakan hapus peserta yang punya temuan.
- Kolom tanggal pada sesi tanpa temuan hanya tampil dan wajib saat agen bekerja sebagian periode (`partialPeriods` dari direktori agen). Tombol status kepegawaian punya baris sendiri di profil agar nama tidak terpotong.
- Trigger `protect_profiler_history` menolak hapus peserta yang punya temuan. Tujuh spec yang membersihkan data lewat hapus berantai kini menghapus temuannya dulu. Asersinya tidak berubah.
- Dua tes lama gagal karena kalender dan bukan karena fitur ini. `sidak-management-reports-api.spec.ts` mengharapkan Desember berlabel berjalan padahal Januari 2027 sudah berjalan. `sidak-agent-directory-cache-api.spec.ts` memakai tahun 2094, sedangkan bulan pada tahun mendatang tidak bisa dipilih. Keduanya tetap utuh.
- Verifikasi lokal tidak mencakup data riil, migrasi remote, penjadwalan resign riil, isi berkas Excel/PDF untuk agen parsial, atau perbandingan berkas unduhan produksi.
- Dua tes browser lama juga gagal tanpa kaitan dengan fitur ini. `sidak-ranking-matrix.spec.ts` mengharapkan nama berkas 2026 padahal periode bawaan sudah 2027. `profiler-phase4-overview-stats-slides.spec.ts` membatasi tinggi baris 90 px dan mendapat 91 px, sama dengan hasil pada kode sebelum fitur ini.
- Pencarian peserta tanpa parameter `employment` hanya mengembalikan yang masih bekerja.
- Verifikasi lokal di atas tidak mencakup migrasi remote; migrasi kemudian diterapkan ke produksi 2026-12-24 atas permintaan Fajar, sebelum PR 231 di-merge. Riwayat versi lima migration lama disamakan lebih dulu lewat `supabase migration repair` (hanya tabel riwayat, isi SQL tidak berubah). Setelah diterapkan: 143 peserta dan 20.358 temuan tetap sama, dua tabel baru masih 0 baris, dan `get_profiler_folder_counts` mengembalikan 14 folder berjumlah 143.
- Sisa yang belum dibuktikan di produksi: penjadwalan resign riil untuk Orysa dan Mas Bayu, isi berkas Excel/PDF untuk agen parsial, dan perbandingan berkas unduhan sebelum dan sesudah resign.
