# Changelog

Every commit that changes the repository adds one entry here, in the same commit. Enforced by `.githooks/pre-commit` locally and `scripts/check-changelog.mjs` in CI.

Format: newest date first, one `## YYYY-MM-DD` heading per day, one `- type(scope): summary` bullet per commit. Entries before 2026-10-17 were backfilled from `git log` and carry the short commit hash.

## 2027-01-02

- docs(agents): `REVIEW.md` ikut diperbarui di PR yang memperbaiki bug yang seharusnya tertangkap review (aturan baru di `AGENTS.md`). Tiap bagiannya punya tanggal tinjau, dan `check-review-dates.mjs` memberi peringatan bila lewat atau gagal bila tanggalnya tidak ada. Tanpa perubahan aplikasi.
- fix(telefun): Hapus ekspor ulang `buildTelefunSettingsUpsertPayload` di `routes/telefun.ts` yang tertinggal, supaya API bisa dimuat. Tanpa perubahan perilaku.
- fix(telefun): Bila pengaturan Telefun gagal dimuat, layar menampilkan pesan dan tombol "Coba muat pengaturan", dan Pengaturan serta Penugasan belum bisa dibuka. Sebelumnya layar diam-diam memakai bawaan, sehingga menyimpannya menimpa skenario buatan sendiri. `telefun-pengaturan-gagal-dimuat.spec.ts`, `@hp`
- fix(telefun): Simpan pengaturan Telefun tidak lagi menghapus pengaturan KETIK dan PDKT saat data lama gagal dibaca atau saat keduanya disimpan bersamaan. Simpan ditolak dengan pesan, dan data lama tetap utuh. `telefun-default-model-api.spec.ts`
- fix(profiler): Kontak darurat yang diisi saat Tambah peserta di KTP kini ikut tersimpan. Sebelumnya server membuangnya tanpa pesan. `profiler-import-api.spec.ts`
- test: Tambah tes untuk tiga kehilangan data: kontak darurat saat tambah peserta KTP, pengaturan KETIK dan PDKT saat simpan Telefun, dan skenario Telefun saat pengaturannya gagal dimuat. Tes impor dan tambah peserta KTP kini jalan di CI. `profiler-import-api.spec.ts`, `telefun-default-model-api.spec.ts`, `telefun-pengaturan-gagal-dimuat.spec.ts`, `@hp`
- docs: Tambah `REVIEW.md`, daftar periksa untuk `/code-review`: akses dan data pribadi, angka dan periode QA, kegagalan yang tampak berhasil, kecepatan, biaya AI, migrasi, dan deploy. Tanpa perubahan aplikasi.

## 2027-01-01

- feat(profiler): Hapus "Duplikat ke tahun lain" dan "Pilih dari folder lain" di KTP beserta API-nya, karena keduanya membuat data kedua untuk orang yang sama. Orang yang sudah ada dipindahkan lewat Pindah folder. Data yang sudah ada tidak berubah. `profiler-add-page.spec.ts`, `@hp`
- feat(profiler): Pindah folder di KTP menanyakan "Berlaku mulai", sehingga temuan periode sebelumnya tetap milik tim lama. Tahun KTP kini melanjutkan tahun sebelumnya tanpa menyalin orang, kecuali yang sudah berhenti; tahun lama menjadi arsip yang hanya bisa dilihat. Pilihan tim di SIDAK mengikuti rentang bulan, daftar agen di Input mengikuti periode, dan folder yang masih dipakai riwayat tidak bisa dihapus. Migrasi `20270102090000` (fungsi `move_profiler_peserta`) harus diterapkan ke prod sebelum deploy. `profiler-team-move-api.spec.ts`, `profiler-tahun-dan-pindah.spec.ts`, `@hp`
- test(sidak): Database tiruan di tes matriks akses mengenal tabel `profiler_team_history` (kosong), karena laporan slide kini membacanya. `access-matrix-api.spec.ts`
- feat(sidak): Temuan dihitung untuk tim agen pada periode QA temuan itu, sehingga rotasi leader tidak mengubah angka periode sebelumnya. Berlaku di Dashboard, ranking, Heatmap, Forecast, Laporan data, Laporan Manajemen, slide, dan quickview agen. Tanpa data riwayat, semua angka sama seperti sebelumnya. Migrasi `20270101090000` (tabel `profiler_team_history`) harus diterapkan ke prod sebelum deploy. `sidak-team-history-api.spec.ts`
- test(pdkt): Sesuaikan tes Telaah dengan susunan skor di atas, tambah tes HP dan laptop, dan betulkan tiga tes Riwayat dan navigasi yang masih mengikuti susunan lama
- feat(pdkt): Telaah PDKT menaruh skor total dan skor per aspek di atas; catatan dan pertanyaan konsumen menjadi satu baris yang dibuka saat ditekan.
- test(ketik): Perbaiki empat tes Telaah KETIK yang masih memakai tampilan lama, dan jalankan tiga berkas tes KETIK itu di CI supaya tidak basi diam-diam
- test(ketik): Sesuaikan tes Telaah dengan susunan skor di atas, tambah tes HP dan laptop, dan simpan skor aspek yang hanya ada di penjelasan AI
- feat(ketik): Telaah menampilkan skor akhir dan skor per aspek di paling atas; alasan dan temuan lain terbuka saat barisnya ditekan
- test(telefun): Sesuaikan tes Telaah dengan susunan skor di atas, dan tambah tes HP serta laptop bahwa kalimat penilaian AI yang panjang tidak menimpa nama aspek
- feat(telefun): Telaah menampilkan skor suara dan skor per aspek di paling atas; alasan dan temuan lain terbuka saat barisnya ditekan
- docs: Cocokkan README dan docs dengan aplikasi sekarang: KLASIK, alur deploy, panel Pemakaian AI, daftar aspek Telaah Telefun, TinyASR, pembanding Dashboard SIDAK, penghapusan foto Profiler, dan cakupan CI. Tanpa perubahan kode.
- test(web): Kunci tanggal di tes Heatmap, Forecast SIDAK, dan Kegiatan ke 31 Desember 2026, sama dengan tahun data contohnya, supaya 21 tes di CI tidak gagal sejak tahun berganti dan menahan deploy. Tanpa perubahan aplikasi.

## 2026-12-31

- test(telaah): Perbaiki enam tes desktop Telaah KETIK dan Telefun yang tertinggal sejak tata letak baru, dan jalankan tes desktop Telaah KETIK, PDKT, dan Telefun di CI (`hermetic-specs.txt`).
- fix(telaah): Hapus baris "Lompat ke bagian" di Telaah KETIK dan Telefun, sesuai mockup. Baris itu terpotong di HP dan mendorong "Perbaiki ini dulu" ke bawah. `@hp`
- test(web): Pergantian tema di tes browser menunggu sampai tidak ada transisi yang berjalan, bukan janji `finished` dari transisi yang sudah dibatalkan browser, sehingga tes bukti Telaah KETIK di HP tidak macet.
- fix(telefun): Panggilan yang koneksinya putus sebelum rekaman berisi suara tetap menampilkan "Panggilan terputus" dan penyebabnya, tidak lagi tertimpa "Panggilan belum dapat dimulai". `telefun-call.spec.ts`, `@hp`
- fix(ketik): Label tautan pesan di Telaah tetap terbaca pada tema gelap.
- test(pdkt): Buka rincian skor yang terlipat sebelum memeriksa penjelasan lima aspek dan saran telaah ulang.
- fix(pdkt): Urutan fokus keyboard Telaah di desktop mengikuti posisi panel bukti di kiri lalu hasil di kanan.
- fix(telaah): Pembaca layar dapat membaca nama dan nilai aspek pada kontrol rincian skor. Verifikasi browser mengikuti tab bukti dan menunggu data telaah sebelum memeriksa hasil.
- feat(telaah): Dahulukan perbaikan dan pertanyaan konsumen di Telaah KETIK, PDKT, dan Telefun. Buka bukti di panel bawah pada HP atau panel berdampingan pada desktop, dan lihat rincian suara Telefun per aspek.
- test(web): pemeriksaan tab "Contoh telaah" menunggu daftar beralih dari tampilan HP ke laptop sebelum membaca garis penanda, supaya tidak gagal acak di CI (`klasik-landing.spec.ts`, 31 Des) dan menahan deploy.
- fix(telefun): Koneksi yang putus saat Telaah atau Telaah ulang berjalan tidak lagi langsung ditulis gagal. Halaman menanyakan status ke server: hasil baru ditampilkan, telaah yang masih berjalan ditunggu, dan yang gagal ditulis gagal. Bila server juga tidak bisa ditanya, muncul "Status telaah belum bisa diperiksa" dengan tombol Periksa status. Hasil lama tetap tampil dan tidak pernah disebut hasil baru; penilaian tidak dikirim ulang otomatis. `telefun-telaah-koneksi-putus.spec.ts`, termasuk `@hp`
- fix(telaah): Di Telaah KETIK dan Telefun, poin "Terjawab" atau "Sebagian" yang kutipan jawabannya tidak ditemukan tidak lagi ditulis "Belum ada balasan/jawaban agen", tetapi "Kutipan jawaban agen tidak ditemukan di percakapan ini." Berlaku juga untuk hasil lama, Riwayat Admin & Trainer, dan PDF. Status dari AI tidak berubah.
- fix(pdkt): Saran "Telaah ulang" di layar Telaah hanya muncul bila tombolnya ada. Telaah lengkap tanpa alasan per aspek dan tampilan hanya-baca kini hanya menyebut apa yang belum tersedia. `pdkt-resilience.spec.ts` termasuk `@hp`, `practice-staff-history-pdkt-review.spec.ts`
- fix(pdkt): Telaah ulang yang gagal tidak lagi menghilangkan skor lama. Hasil sebelumnya tetap tampil di Telaah, Riwayat, dan Monitoring dengan keterangan "Telaah ulang belum berhasil", dan tombol telaah ulang tetap ada. Telaah ulang yang terhenti juga tetap menampilkan hasil lama di layar Telaah. Tanpa migrasi. `pdkt-resilience-api.spec.ts`, `pdkt-resilience.spec.ts` dan `monitoring-sesi.spec.ts`, termasuk `@hp`
- fix(ketik): Jawaban AI dengan skor yang hilang atau bukan angka tidak lagi disimpan sebagai telaah selesai bernilai 0; telaah itu gagal lewat jalur yang sudah ada dan bisa dicoba lagi. Nol yang sah tetap nol. `openai-ketik-pdkt-api.spec.ts`
- perf(web): Muat awal lebih ringan sekitar 101 KB (JavaScript awal 984,5 menjadi 883,8 KB; 297,0 menjadi 268,3 KB gzip). Daftar layanan, daftar program kegiatan, hitungan masa aktif akun, dan pilihan aturan skor SIDAK dipisah dari file yang memuat pustaka validasi zod, jadi zod baru diunduh saat halaman yang memvalidasi isian dibuka. Beranda staf juga tidak lagi mengunduhnya. Isi daftar, aturan, dan tampilan tidak berubah.
- feat(telefun): Monitoring → Model punya baris "Panggilan Telefun". Model yang dipilih admin atau trainer menjadi bawaan semua user mulai panggilan berikutnya; user masih bisa mengganti untuk akunnya sendiri sampai bawaan diubah lagi. Model bertarif per menit (GPT-Live, Eleven Realtime) bisa dipilih tanpa mengisi tab Harga. Sakelar "Pangkas konteks panggilan panjang" diberi tanda "Khusus Gemini Live". Tanpa migrasi. `telefun-default-model-api.spec.ts`, `telefun-model-bawaan.spec.ts`, `telefun-flow-landing.spec.ts`, dan `monitoring-models.spec.ts`, termasuk `@hp`
- ci(telefun): verifikasi image Linux AMD64 dan pembanding TinyASR dengan suara sintetis di PR tanpa publikasi image.
- feat(telefun): pengelola model dapat mengaktifkan perbandingan transkrip agen dengan TinyASR untuk sesi baru tanpa mengubah nilai.

## 2026-12-30

- test(web): lima tes tampilan menunggu animasi atau panel tab lama selesai sebelum mengukur, supaya tidak gagal acak di CI yang kini paralel; tes database di `migrations` dibagi tiga (empat bagian dengan tes browser).
- test(web): tes ukuran kontrol Pengaturan KETIK dan Telefun menunggu animasi menu dan dialog selesai sebelum mengukur, dan lint, typecheck, build di CI kembali berurutan karena lebih cepat begitu.
- ci: percepat CI tanpa mengurangi tes. Tes tampilan memakai hasil build dan jalan empat sekaligus, dibagi otomatis ke tujuh job (daftarnya di `apps/web/e2e/hermetic-specs.txt`); tes API jalan empat sekaligus; `migrations` dibagi empat bagian dengan database masing-masing; Chrome bawaan runner dipakai, tidak dipasang ulang. Pemeriksaan target E2E kini juga mengenali build khusus E2E dan menolak build lain. Nama check tetap sama. Kode aplikasi dan langkah deploy tidak berubah. Penjelasan: `docs/catatan-teknis/ci-cepat.md`.
- feat(klasik): Petugas Verifikasi dan Tanggal Verifikasi terisi sejak simulasi dimulai: nama peserta yang berlatih (atau pemilik akun) dan waktu mulainya, bukan kosong sampai keputusan dikirim. Untuk Walk-in, tanggalnya waktu permohonan didaftarkan. Nama dan waktu mulai bertahan saat halaman dimuat ulang.
- feat(klasik): Menu Penugasan. Trainer memilih peserta resmi dan satu paket kasus; paket itu terpakai otomatis saat peserta memilih Verifikasi saja atau membuka Layanan Online. Tanpa penugasan, hanya Verifikasi saja yang menunggu. Terapkan migrasi `20261230150000_klasik_assignments.sql` sebelum rilis.
- fix(profiler): File foto ikut terhapus dari penyimpanan saat peserta dihapus, fotonya diganti atau dikosongkan, atau penyimpanan datanya gagal setelah foto diunggah. Foto yang masih dipakai peserta salinan dipertahankan, juga bila alamatnya masih memakai proyek Supabase lama. Bila file gagal dihapus saat peserta dihapus, log aktivitas mencatatnya. `profiler-photo-cleanup-api.spec.ts` RED lalu GREEN; ekspektasi unit test `deletePeserta` disesuaikan karena fungsi itu kini mengembalikan status foto.
- feat(klasik): Walk-in bisa langsung berlanjut ke verifikasi. Dialog mulai punya tiga jenis latihan (Walk-in lalu verifikasi, Verifikasi saja, Walk-in saja), dan permohonan yang baru didaftarkan muncul di antrean Layanan Walk In dengan nomor yang sama. Isian, tiga foto, dan keputusannya tersimpan di server, bisa dibuka lagi di Riwayat latihan, dan bisa dihapus pengelola KLASIK beserta fotonya. Terapkan migrasi `20261230130000_klasik_walkins.sql` sebelum rilis.
- test(klasik): Tes kasus contoh mengabaikan `createdAt`, metadata server yang kini ikut dikirim untuk nomor pendaftaran.
- fix(klasik): Mulai simulasi tidak lagi menampilkan pilihan paket; Verifikasi data memakai paket pertama yang punya kasus aktif. Dialog peserta kini bisa digulir di layar pendek, jadi Walk-in dan tombol Mulai tidak terpotong (juga di KETIK, PDKT, dan Telefun). Nomor pendaftaran di verifikasi memakai format iDebKu yang sama dengan Walk-in (`OL/PS/DPLK/ddmmyy/14 angka`).
- feat(kegiatan): Ringkas bagian atas halaman Kegiatan supaya poster lebih cepat terlihat: filter Tahun disembunyikan selama hanya ada satu tahun, dan catatan akses Google Drive pindah ke bawah daftar. Urutan kartu tidak berubah. Tahun hak cipta di halaman Kegiatan dan beranda mengikuti tanggal hari ini. `kegiatan.spec.ts` RED lalu GREEN, termasuk `@hp`
- fix(deps): Naikkan `semver` 6 ke 6.3.2 (GHSA-rfgr-cjwv-66j6). Hanya dipakai plugin ESLint React, tidak ikut ke aplikasi produksi.
- fix(deps): Naikkan `parse5` ke 8.1.1 (GHSA-wp8c-jm64-5g84). Hanya dipakai `jsdom` di unit test, tidak ikut ke aplikasi produksi.
- fix(deps): Naikkan `minimatch` ke 11.0.25 (GHSA-p9q2-3w37-w9wr) untuk server statis web dan ESLint, supaya audit dependensi prod di CI lulus lagi.
- feat(klasik): Aktifkan latihan Walk-in dari cek identitas hingga penyalinan kode pendaftaran simulasi. Panduan swafoto memakai peraga fiktif buatan AI.
- feat(klasik): Foto dan dokumen permohonan terbuka di jendela melayang seperti iDebKu, bukan dialog yang mengaburkan halaman. Jendelanya bisa digeser, ditarik dari semua sisi, dibuka beberapa sekaligus, dan punya tujuh tombol iDebKu (perbesar, perkecil, sebelumnya, layar penuh, berikutnya, kembalikan, putar). Zoom juga lewat roda mouse, trackpad, dan cubitan di HP; ukuran foto tidak ikut berubah saat jendela ditarik. PDF tetap di tab baru. `klasik-verifikasi.spec.ts` RED lalu GREEN, termasuk `@hp`; helper `discuss` di spec itu kini menunggu antrean selesai dimuat
- ci: tes tampilan (`web-e2e-hermetic`) dibagi menjadi tujuh job yang jalan bersamaan, dari tiga, karena bagian ketiga sendirian menentukan lama CI (median 11,9 menit dari 37 run sukses pertama kali jalan, 29-30 Des 2026; job lain paling lama sekitar 5 menit). Semua langkah dan daftar spec tetap sama, hanya pindah job. Check `web-e2e-hermetic` tetap ada dan sekarang membaca hasil semua bagian langsung dari `needs`. Kode aplikasi dan langkah deploy tidak berubah
- feat(klasik): Tambah Latihan bersama khusus Admin. Pemandu membagikan kode, memantau progres tiap lima detik, dan mengakhiri sesi. Terapkan migrasi `20261230080000_klasik_rooms.sql` sebelum rilis.
- feat(klasik): Admin dapat membandingkan dua latihan selesai dengan paket dan versi kasus yang sama melalui Riwayat latihan.

## 2026-12-29

- feat(klasik): Simpan keputusan latihan per akun Admin dan buka kembali 30 latihan terakhir lewat Riwayat latihan. Rekap dan unduhan Excel tersedia ketika Admin membuka pembahasan dari riwayat. Terapkan migrasi `20261229220000_klasik_sessions.sql` sebelum rilis.
- feat(web): Beranda dan Dashboard SIDAK memakai satu gaya. Tren temuan dan Temuan per layanan di Beranda membandingkan dua periode terakhir yang sudah selesai, sama dengan SIDAK, dan tidak lagi mengulang angka yang sama. Dashboard SIDAK mengikuti warna kartu, judul, tautan, dan grafik Beranda; grafik Forecast ikut berubah karena komponennya sama. Judul kartu SIDAK sebelumnya jatuh ke font Inter karena kelas `font-outfit` tidak ada. Rumus skor, hak akses, dan database tidak berubah. `home-staff.spec.ts` dan `sidak-dashboard-brief.spec.ts` RED lalu GREEN, termasuk `@hp`
- feat(klasik): Tambah Pengaturan KLASIK, khusus admin selama uji coba: satu daftar kasus dan paket yang dipakai bersama. Kasus berisi data pemohon, ahli waris, atau badan usaha dengan kabupaten/kota yang mengikuti provinsi, foto dan dokumen yang bisa diunggah, serta kejanggalan yang menentukan kunci jawaban. "Isi data fiktif" dan "Pratinjau di iDebKu" tersedia di editor. Mulai simulasi kini memilih paket. Nilai alamat di Dukcapil 60-80 bila alamat ditulis selengkapnya di formulir. Kasus, kunci jawaban, dan penilaian pindah dari web ke API; berkas disimpan privat dan lokasi foto dibuang. Butuh migrasi `20261229200000_klasik_cases.sql` sebelum API dan web. `klasik-api.spec.ts` dan `klasik-pengaturan.spec.ts` RED lalu GREEN, termasuk `@hp`; `klasik-documents-api.spec.ts` ditulis setelah kodenya dan lulus
- fix(klasik): KLASIK hanya muncul dan bisa dibuka di akun admin selama uji coba; trainer, leader, dan agen belum melihatnya. `klasik-landing.spec.ts` RED lalu GREEN
- fix(klasik): Alasan penolakan di latihan verifikasi memakai lima pilihan resmi iDebKu. Kasus dengan nama berbeda menerima "Data Tidak Tervalidasi Dukcapil" sebagai alasan tambahan. Kunci jawaban tidak lagi tampil setelah keputusan dikirim; dibuka lewat "Bahas jawaban" dari permohonan yang sudah selesai. `klasik-verifikasi.spec.ts` diperbarui, termasuk `@hp`
- feat(klasik): Tambah laman depan KLASIK (Kelas Layanan & Simulasi SLIK) di `/klasik` khusus admin selama uji coba: dua jenis latihan (Walk-in dan Verifikasi data) dan contoh telaah yang bisa dipilih. "Mulai simulasi" membuka pilihan peserta dan jenis latihan. Verifikasi data bisa dijalankan pada enam permohonan fiktif di layar penuh yang meniru iDebKu: antrean yang dibuka lewat Proses, data diri, hasil Dukcapil, dokumen, Setuju atau Tolak beserta alasannya dengan konfirmasi, lalu telaah. Menu dan filter iDebKu lain nonaktif. Walk-in belum tersedia dan hasil belum disimpan. `klasik-landing.spec.ts` dan `klasik-verifikasi.spec.ts` RED lalu GREEN, termasuk `@hp`
- feat(sidak): Rapikan Detail agen: bulan temuan terbaru langsung terbuka, riwayat Simulasi berupa daftar di HP, batang durasi kosong disembunyikan (juga di Heatmap utama), kalimat pengulang angka di Tren hanya untuk pembaca layar, dan garis tiket di Ringkasan lurus.
- fix(sidak): Perbaiki lima bug di Detail agen: hapus temuan meminta konfirmasi dan kegagalannya terlihat, bulan berjalan tidak lagi dinilai seperti bulan final, tiket Akar masalah mengikuti rentang bulan, filter Simulasi tidak terpotong, dan rincian tanggal Heatmap langsung terlihat di HP.
- feat(sidak): Dashboard diringkas dan Kesimpulan hanya menilai periode yang sudah selesai. Server memisahkan periode berjalan (`insights.runningPeriod`) dari perbandingan, jadi bulan yang baru setengah jalan tidak lagi disebut "membaik"; kartu indikator, Parameter teratas, dan parameter fokus memakai pasangan periode yang sama. Tiap fakta tampil sekali: "vs" menjadi satu keterangan per bagian, nama kuadran di Peringkat agen cukup titik warnanya, catatan Kapan temuan terjadi di balik ⓘ, dan persentase serta tiga statistik di bagian itu dihapus. Pilihan Tampilkan pindah ke samping judul Tren temuan, angka grafik tidak keluar layar di HP, dan kerangka saat memuat mengikuti susunan halaman. Rumus skor, filter, dan hak akses tidak berubah, tanpa perubahan database. `running-period-api.spec.ts` dan `sidak-dashboard-brief.spec.ts` RED lalu GREEN, termasuk `@hp`
- fix(sidak): Lihat ranking di Dashboard tanpa panah. Daftar Tampilkan di Tren temuan (Dashboard dan Forecast) terbuka di bawah kolomnya dan nama parameter panjang terbaca utuh; teks pilihan pada semua dropdown kini turun baris, tidak terpotong. `sidak-dashboard-brief.spec.ts` RED lalu GREEN, termasuk `@hp`
- fix(web): Tampilkan logo sebagai dekorasi agar halaman Kegiatan kosong tetap tanpa foto.
- fix(web): Gunakan logo Ruang Dialog monokrom di header publik dan ikon tab.
- ci: `Coolify images` tidak lagi ditandai gagal saat pemeriksaan satu versi dibatalkan karena ada versi lebih baru di `main`. Versi lama dilewati tanpa deploy, dan versi terbaru yang membawa isinya tetap menunggu pemeriksaannya sendiri lulus. Pemeriksaan yang benar-benar gagal tetap merah dan tetap menahan deploy
- fix(sidak): Hilangkan panah pada Buka TNA dan samakan label Atur ulang filter di Dashboard.
- fix(landing): Ringkas beranda dan tautkan setiap baris ke detail modul tanpa ikon panah.
- fix(home): Sederhanakan grafik tren QA, ringkasan filter ponsel dan teks tindakan Beranda staf.
- ci: job `migrations` memesan port 54320-54329 untuk Supabase lokal sebelum langkah lain berjalan. Sebelumnya Linux kadang memberikan port 54322 ke unduhan, sehingga database uji gagal menyala ("address already in use") dan pemeriksaan merah tanpa ada kode yang rusak. Kode aplikasi dan isi pemeriksaan tidak berubah
- fix(web): Ganti favicon Vercel dengan Ruang Dialog dan perbarui URL ikon.

## 2026-12-28

- fix(home): sederhanakan tindakan dan pintasan Beranda staff
- test(efek): check touch targets after the mobile sort control renders
- fix(tna): keep module navigation and participant sorting usable on small screens
- feat(efek): Nama sesi menawarkan nama yang pernah disimpan lintas program dan tetap menerima nama baru.
- perf(tna): Kebutuhan pelatihan tidak lagi membaca daftar periode dua kali dan membaca nama parameter dari dua tabel bersamaan. Server produksi memuat temuan sekali saat menyala, jadi orang pertama yang membuka Prioritas agen setelah deploy tidak menunggunya. Angka yang tampil dan hak akses tidak berubah, tanpa perubahan database. `tna-load-parallel-api.spec.ts` dan `api-warm-start-api.spec.ts` RED lalu GREEN
- test(tna): `tna-efek-summary.spec.ts` membulatkan tinggi tautan kembali sebelum membandingkannya dengan 44 px, karena CI kadang mengukur 43,99999 px. Batas 44 px tetap sama dan kode aplikasi tidak berubah
- perf(sidak): daftar tahun di dashboard dan Ranking SIDAK dibaca satu baris per tahun, bukan dengan mengunduh semua temuan. Di produksi satu kali muat mengirim 21 permintaan berurutan (sekitar 1 sampai 2 detik) dan jumlahnya bertambah seiring temuan. Tahun yang tampil dan batas akses leader atau agen tidak berubah, tanpa perubahan database. `sidak-available-years-api.spec.ts` RED lalu GREEN
- feat(web): Monitoring tab Model, EFEK, rincian program, detail agen TNA, dan Ranking diringkas. Di HP tombol Ubah pada tab Model terlihat tanpa menggeser tabel, dan riwayat menulis nama tugas, bukan kode; penjelasan EFEK pindah ke ⓘ; halaman detail TNA memakai satu tautan kembali yang membawa filter; rata-rata agen ditulis sekali; Ranking tanpa baris cakupan dan kalimat urutan. Data, rumus, isi file unduhan, dan hak akses tidak berubah. Tes terkait RED lalu GREEN, termasuk `@hp`
- test(sidak): `sidak-analytics-polish.spec.ts` mengikuti Laporan data yang kini punya enam pilihan filter karena periode menjadi satu pilihan
- feat(web): Input temuan, Laporan data, Detail agen, dan Kalender Jadwal shifting diringkas supaya tiap informasi tampil sekali. Input temuan menulis tanggal, waktu, dan "Belum diisi" sekali per tiket bila isinya sama; Laporan data memakai satu pilihan "Periode" sebagai ganti enam tombol dan "Unduh Excel" pindah ke samping jumlah temuan; Detail agen tidak mengulang skor di sidebar; Kalender Jadwal shifting menaruh keterangan di balik ⓘ sehingga pilihan bagian layanan terlihat di HP. Data, rumus, dan hak akses tidak berubah. Tes baru di empat spec SIDAK RED lalu GREEN, termasuk `@hp`
- perf(tna): Prioritas agen, detail agen, EFEK, dan Kebutuhan pelatihan membaca aturan skor dan temuan bersamaan, bukan satu per satu. Di produksi Prioritas agen menunggu sekitar 1,2 sampai 1,5 detik hanya untuk 22 bacaan aturan yang berurutan. Angka yang tampil tidak berubah, tanpa perubahan database. `tna-load-parallel-api.spec.ts` RED lalu GREEN
- feat(web): Dashboard, Forecast, dan Agen SIDAK serta folder KTP diringkas supaya tiap informasi tampil sekali. Dashboard tanpa "Ringkasan temuan" (perkiraan pindah ke kepala Tren temuan, temuan kritikal ke Parameter teratas, arti indikator ke ⓘ); Forecast menaruh metode di balik ⓘ dan tidak lagi menampilkan catatan AI per parameter; daftar agen menjadi satu baris per agen; kartu peserta KTP tanpa nomor urut dan nama tim. Penanda modul di atas judul semua halaman dihapus. Data, rumus, dan hak akses tidak berubah. Tes SIDAK dan KTP terkait RED lalu GREEN, termasuk `@hp`
- fix(tna): TNA, EFEK, dan Perlu perhatian di Beranda memakai periode QA berjalan yang sama dengan SIDAK, bukan bulan kalender. Sejak 16 Desember, Desember dihitung selesai dan Januari berjalan; periode sesudahnya ditulis "(belum mulai)" di TNA. Pelatihan 16 sampai 31 Desember masuk periode Januari. Periode QA langsung menampilkan tahun periode berjalan, dan tahun bawaan API SIDAK mengikutinya. `running-period-api.spec.ts` RED lalu GREEN
- fix(tna): foto agen di daftar dan detail Prioritas agen (TNA) memakai link sementara dari penyimpanan privat, sama seperti SIDAK dan Profiler. Sebelumnya alamat publik dikirim apa adanya, sehingga foto yang tersimpan di proyek Supabase sekarang selalu ditolak dan foto lain masih diambil dari proyek lama. `agent-priority-api.spec.ts` RED lalu GREEN

## 2026-12-26

- fix(sidak): teks penjelasan di sembilan tempat SIDAK diringkas (form input temuan, perbandingan temuan agen, posisi di matriks, heatmap dashboard dan detail agen, profil waktu, Laporan data, riwayat simulasi, Jadwal Shifting). Peringatan "bukan tingkat kesalahan" tetap ada sekali per bagian. Tes SIDAK terkait RED lalu GREEN
- fix(web): sisa temuan audit teks. Istilah diseragamkan di seluruh aplikasi dan file unduhan (Masuk/Keluar, Kata sandi, Peran, Tautan, Unduh, Terbitkan, Kritikal, Proyeksi, Ditelaah; daftarnya di `docs/glossary-qa.md`). Telefun membedakan sesi masuk yang habis dan koneksi yang putus dari panggilan yang gagal dimulai. Log aktivitas menampilkan tulisan biasa, bukan kode. Pesan teknis (alamat API, respons mentah, galat server berbahasa Inggris) diganti pesan yang bisa dipahami. Tes baru di `activities.spec.ts` dan `telefun-call.spec.ts` RED lalu GREEN
- fix(web): enam perbaikan teks prioritas. Periode QA menandai periode berjalan dengan "Berjalan", bukan "Bulan ini"; nilai temuan 0 sampai 3 memakai label yang sama di form tambah, form edit, dan laporan agen (0 = "Sangat Tidak Sesuai"); halaman galat dan pesan masuk, daftar, serta ganti password berbahasa Indonesia tanpa teks mentah; password baru minimal 8 karakter dengan 1 huruf besar dan 1 angka di semua halaman, sedangkan masuk tetap menerima password lama; petunjuk impor temuan menulis "Hanya file .xlsx"; kolom "Rekomendasi" di SIDAK menjadi "Sebaiknya". `pesan-akun.spec.ts` dan tes SIDAK terkait RED lalu GREEN
- feat(telefun): server membatasi panggilan. Panggilan yang melewati 16 menit (`TELEFUN_MAX_CALL_SECONDS`) diakhiri dan tetap tersimpan; panggilan ke-9 yang bersamaan (`TELEFUN_MAX_CONCURRENT_CALLS`, bawaan 8) ditolak dengan pesan jelas dan jatah latihannya dikembalikan; satu sesi tidak bisa dipakai dua sambungan; sambungan mati dilepas setelah tidak menjawab ping. Durasi kustom Telefun kini paling lama 15 menit. Waktu tunggu deploy di `docs/deployment.md` naik ke 16 menit supaya sama dengan panggilan terlama. `telefun-call-limits-api.spec.ts` RED lalu GREEN
- ci: unit test api, telefun, dan web jalan di setiap PR dan setiap push ke `main` (job `unit-tests`), supaya tes yang rusak langsung ketahuan. Aturan di `AGENTS.md` dan `README.md` disesuaikan
- test(telefun): `telefun-live-prompt-parity.test.ts` mengikuti prompt ringkas yang kini menjadi bawaan (PR #263); sebelumnya dua tesnya gagal karena masih mencari pemanggilan prompt lama. Kode aplikasi tidak berubah
- fix(pdkt): akun yang belum disetujui, sudah dihapus, atau habis masa aktifnya tidak bisa lagi menghapus email PDKT dengan memanggil fungsi database `soft_delete_pdkt_mailbox_item` langsung. Sebelumnya fungsi itu hanya melihat role. Akun aktif tidak terpengaruh. Migrasi `20261226030000_pdkt_soft_delete_active_account` boleh dipasang sebelum atau sesudah deploy. `pdkt-mailbox-delete-active-account-api.spec.ts` RED lalu GREEN
- feat(ketik): prompt konsumen ringkas menjadi bawaan KETIK. Prompt lama tersimpan dan dipakai lagi dengan `KETIK_PROMPT=lama` di service API, tanpa ubah kode. PDKT tidak berubah. Tes prompt ringkas di `openai-ketik-pdkt-api.spec.ts` RED lalu GREEN; tes prompt lama memakai `KETIK_PROMPT=lama`
- feat(telefun): prompt konsumen ringkas menjadi bawaan semua panggilan. Prompt lama tersimpan dan bisa dipakai admin dan trainer lewat `/telefun?prompt=lama`; tiap sesi baru mencatat versinya di `persona_config.promptVariant`. `telefun-prompt-ringkas.spec.ts` RED lalu GREEN

## 2026-12-25

- feat(web): halaman depan KETIK, Telefun, dan PDKT di HP disusun ulang seperti aplikasi: progres di atas, alat berlabel, daftar yang bisa diketuk, tombol "Mulai simulasi" menempel di bawah, dan contoh telaah di lembar bawah. Laptop tidak berubah. Tes landing lama yang memeriksa tata letak HP lama disesuaikan
- feat(telefun): prompt konsumen versi ringkas untuk dibandingkan, hanya lewat tautan `/telefun?prompt=ringkas` untuk admin dan trainer. Prompt lengkap tetap dipakai di semua panggilan lain; panggilan uji ditandai `promptVariant` di `persona_config`. `telefun-prompt-ringkas.spec.ts` RED lalu GREEN
- fix(web): Log Aktivitas yang gagal dimuat menampilkan pesan gagal dan tombol Coba lagi, bukan "Belum ada aktivitas"; muat ulang yang gagal mempertahankan log lama
- test(sidak): tes yang mengukur kotak di Heatmap, Periode QA, Daftar agen, dan Profiler menunggu animasi masuk selesai
- ci: sembilan spec browser yang belum dijalankan CI kini jalan di setiap PR, supaya tidak usang tanpa ketahuan
- fix(web): tombol Muat ulang di Log Aktivitas terkunci dan berputar sampai log terbaru tampil
- fix(web): biaya AI dalam juta di KETIK, PDKT, dan Telefun memakai koma desimal (`+Rp1,5jt`)
- fix(sidak): tombol Perbarui data di Dashboard kembali menampilkan "Memperbarui data…" selama data dimuat; tujuh tes browser yang usang dan satu yang tidak stabil dirapikan
- chore(lint): kelas `h-11`, `min-h-11`, `min-w-11`, dan `size-11` ditolak karena hanya 38,5px, bukan 44px
- test(kegiatan): ukur formulir setelah animasi masuk dialog selesai, supaya tinggi isian tidak terbaca lebih kecil di CI
- fix(web): sisa audit tampilan. Tombol, isian, dan pilihan setinggi 38,5px atau kurang di Profiler, Manajemen, Monitoring, Akun, dan SIDAK menjadi 44px; persen di Dashboard SIDAK memakai koma desimal; tabel TNA dan peserta EFEK bertumpuk di bawah 1024px, sama seperti halaman lain
- fix(web): sepuluh temuan audit tampilan PR #236 sampai #253. Unggah gambar skenario KETIK bisa lewat keyboard; dialog resign bertombol 44px, galatnya berwarna, dan menyimpan tidak lagi memuat ulang seluruh halaman; Ruang nonton PDKT dengan dua peserta bisa digulir di HP dan tidak lagi berhimpitan; isian teks 16px di layar sentuh; Lepas penugasan dikonfirmasi dulu; seluruh baris Prioritas agen bisa diketuk di HP; skor Ranking memakai koma desimal dan jam chat berformat Indonesia
- docs: 47 penjelasan panjang di komentar 36 file kode dipindah ke `docs/catatan-teknis/` (platform, Telefun, KETIK, SIDAK, jadwal shifting, laporan agen). Di kode tersisa ringkasan atau peringatan singkat dengan tautan ke dokumennya. Perilaku aplikasi tidak berubah
- chore: buang 325 komentar yang hanya mengulang isi kodenya (judul bagian, langkah bernomor, keterangan yang sama dengan nama fungsi) di 86 file `apps`, `packages`, dan `scripts`. Komentar yang menjelaskan alasan, peringatan, satuan, atau arahan alat tetap ada. File TNA, dashboard, dan tes tidak disentuh. Hasil kompilasi tiap file tanpa komentar dibandingkan dengan versi sebelumnya dan sama persis. Perilaku aplikasi tidak berubah
- fix(tna): agen yang auditnya belum masuk setelah periode ditutup tidak lagi disebut tidak diaudit; nama di notifikasi coaching boleh dua baris di HP
- feat(tna): TNA kini terbuka di tab Prioritas agen: siapa yang perlu coaching, dipantau, diperbaiki satu hal, atau dipertahankan, dari skor QA tiga periode SIDAK terakhir yang sudah ditutup. Detail agen memuat fokus selain Proper Input, skor 24 periode, tanda perubahan, parameter, pola kesalahan, tiket dan catatan QA, serta riwayat pelatihan; daftarnya bisa diunduh ke Excel dan bahan coaching ke HTML. Dashboard utama memberi tahu lewat Perlu perhatian saat ada agen masuk atau keluar dari daftar coaching. Kebutuhan dan rencana pindah ke `/tna/kelas` tanpa ada fitur yang dihapus. Kuadran "Prioritas coaching" di matriks SIDAK menjadi "Skor rendah, banyak temuan" supaya tidak tertukar. API baru `GET /tna/agents`, `/tna/agents/coaching-changes`, dan `/tna/agents/:id`, khusus admin dan trainer; tanpa perubahan database. `agent-priority-api.spec.ts` dan `tna-agent-priority.spec.ts` RED lalu GREEN; tes lama mengikuti rute dan nama baru
- test: 296 unit test lama yang gagal dirapikan (API 242, web 52, Telefun 2) sehingga `pnpm test` kembali hijau. Semuanya usang karena menguji struktur lama, bukan bug aplikasi. Tujuh tes KETIK untuk rute tulis-dari-browser dan telaah sinkron yang sudah dihapus digabung; perilaku penggantinya diuji `ketik-session-api-*.spec.ts` dan `ketik-review-worker-api-*.spec.ts`. `apps/api/vitest.config.ts` memberi nilai env palsu supaya tes tidak bisa menyentuh database atau penyedia AI sungguhan. Kode aplikasi tidak berubah
- test(pdkt): tes HP `pdkt-pengaturan-tiga-tab.spec.ts` mengukur dialog setelah animasi bukanya selesai. Sebelumnya bisa gagal karena selisih 0,04 piksel saat dialog masih membesar
- chore(deps-dev): vitest dan `@vitest/coverage-v8` naik bersama dari 4.1.12 ke 5.1.2, menggantikan PR Dependabot #230 yang hanya menaikkan vitest. Semua unit test dibandingkan di kedua versi: jumlah lulus dan gagal sama, tidak ada kegagalan baru. `ketik-client-lifecycle.spec.ts` kini menunggu dialog Akhiri chat benar-benar tertutup, karena tombol di dialog yang sedang menutup ikut terhitung. Perilaku aplikasi tidak berubah
- fix(telefun): naikkan `ws` dari 8.23.1 ke 8.23.4 untuk menutup celah yang bisa membuat server WebSocket macet dari luar (GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525, GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr). Versinya dikunci di `overrides` `pnpm-workspace.yaml`, jadi PR Dependabot tidak ikut menaikkannya. Perilaku aplikasi tidak berubah
- feat(web): menu Ruang nonton disembunyikan dari leader dan agen di sidebar dan Menu HP; mereka tetap bisa menonton lewat tautan dari trainer. Hak akses rute dan API tidak berubah. `authenticated-shell.spec.ts` RED lalu GREEN, dan `agent-self-browser.spec.ts` (daftar menu agen) kembali lulus
- test(latihan): Tipe mock form ruang nonton di `ruang-nonton.spec.ts` diperbaiki supaya typecheck E2E lulus
- feat(latihan): Di ruang nonton KETIK, skenario kini dipilih per peserta, bukan satu untuk seluruh ruang. Peserta yang punya Penugasan otomatis memakai Penugasannya; pilihan lain hanya berlaku di ruang itu dan tidak mengubah Penugasan. Isinya disalin saat ruang dibuat. Di form PDKT terlihat jumlah email yang belum dibalas tiap peserta (`GET /v1/live-rooms/waiting-emails`)
- feat(latihan): Ruang nonton kini juga untuk PDKT. Trainer memilih modul PDKT saat membuat ruang; email yang dibuka peserta langsung tampil bersama tanda aktivitasnya (membaca bagian ke berapa, berpikir, menulis, memeriksa) dan balasan yang sedang ditulis. Saat peserta membaca atau berpikir, penonton melihat pertanyaan yang sudah disiapkan. Draf hanya dikirim selama ada ruang yang menonton email itu dan tidak disimpan ke database; skenario dan kunci jawaban tidak pernah dikirim ke penonton. Migrasi `20261225140000_live_rooms_pdkt_and_scenarios` harus terpasang sebelum API. Tanda tangan baru `create_live_room` ikut diubah di `exposed-function-guard-api.spec.ts`. Tes PDKT di `live-rooms-api.spec.ts` dan `ruang-nonton.spec.ts` (satu `@hp`) baru
- docs: perawatan mingguan 25 Des, dokumentasi dicocokkan dengan kode. README memuat modul TNA, Ruang nonton, dan Kegiatan, menunjuk templat env Coolify, dan menjelaskan bahwa E2E (bukan `pnpm test`) adalah pemeriksaan utama; `docs/deployment.md` tidak lagi menyebut penilaian Telefun lewat OpenAI dilarang (Astra kini bawaan) dan langkah troubleshooting memakai Coolify, bukan Railway; `docs/telefun.md` menyebut Telefun terbuka untuk semua akun yang login dan di mana rekaman dinilai; `docs/e2e-testing.md` menjelaskan tiga job hermetic CI; tautan mati di `docs/README.md`, `architecture.md`, `auth-rbac.md`, dan `MONITORING_TOKEN_USAGE_BILLING.md` diperbaiki; `docs/decisions.md` diurutkan terbaru di atas. Tanpa perubahan kode
- feat(web): sidebar diringkas supaya menu utama trainer muat di laptop 1366x768 tanpa menggulir. Administrasi dilipat menjadi satu baris seperti SIDAK (leader tetap melihat Monitoring langsung), hanya satu grup yang terbuka, kelompok Kualitas dan Data digabung, dan sub-halaman lebih rapat di perangkat mouse (tetap 44px di layar sentuh). Keterangan Ruang nonton menjadi "Tonton latihan", juga di Menu HP. `sidebar-nav-state.spec.ts` RED lalu GREEN dan kini jalan di CI
- feat(pdkt): tombol Penugasan di halaman PDKT untuk admin dan trainer: pilih peserta resmi dan satu skenario, lalu buat emailnya tanpa memulai simulasi. Daftar peserta menampilkan jumlah email yang belum dibalas; email yang gagal tersimpan bisa disimpan lagi tanpa dibuat ulang. Kerangka dialog dipakai bersama KETIK dan Telefun (`AssignmentDialogFrame.tsx`), dan pembuatan email dipakai bersama ruang latihan (`createPdktEmail.ts`). Tidak ada perubahan API atau database. Tes "trainer membuat email PDKT dari menu Penugasan tanpa memulai simulasi" RED lalu GREEN
- feat(latihan): Ruang nonton, tempat audiens menonton simulasi KETIK secara langsung. Trainer dan admin membuat ruang (1 sampai 4 peserta, satu skenario), memilih siapa yang tampil di layar, memulai dan menutup siaran; simulasi pertama peserta itu otomatis masuk ke ruang tanpa notifikasi. Penonton masuk dengan akun (tanpa kode, pakai kode, atau layar proyektor saja) atau lewat tautan tamu tanpa login yang mati saat ruang ditutup, dengan nama peserta disamarkan. Hanya melihat, tidak direkam, paling banyak 50 penonton, tertutup sendiri setelah 3 jam. Migrasi `20261225100000_live_rooms` harus terpasang sebelum API, karena API membaca tabelnya setiap KETIK dimulai. `create_live_room` didaftarkan di `exposed-function-guard-api.spec.ts` sebagai fungsi khusus service_role, dan matriks navigasi `authenticated-shell.spec.ts` mendapat menu baru. Plan `plans/markdown/ruang-nonton-live.md`. `live-rooms-api.spec.ts` RED lalu GREEN; `ruang-nonton.spec.ts` (tiga tes `@hp`) baru
- feat(sidak): Ranking bisa diurutkan di HP lewat tombol Urutkan (prioritas coaching, temuan paling sedikit, skor QA tertinggi, skor QA terendah, nama); laptop tetap lewat judul kolom. Nomor dan tanda naik/turun mengikuti urutan yang dipilih, foto agen dari Profiler tampil, dan temuan kritikal tidak lagi tampil di tabel maupun menentukan peringkat (juga di Dashboard dan detail agen). `GET /sidak/ranking` mengirim `positions`, `foto_url`, dan `photo_frame`. Judul kolom di HP tidak lagi menimpa baris pertama dan nama tim tidak terpotong. Jam di `sidak-ranking-matrix.spec.ts` dipatok karena gagal sejak 16 Desember. `sidak-ranking.spec.ts` dan `sidak-ranking-matrix-api.spec.ts` RED lalu GREEN

## 2026-12-24

- feat(pdkt): admin dan trainer bisa memberi izin "Pantau email PDKT" per akun di halaman Pengguna, supaya Tim QA tetap bisa membaca semua email, balasan, dan telaah setelah email melekat ke peserta. Akun pemantau tidak bisa membalas email milik peserta lain; tombol balasnya diganti keterangan. Migrasi `20261224170000_pdkt_mailbox_monitors` harus terpasang sebelum API. Tes "izin pantau PDKT" RED lalu GREEN
- test(rls): data uji RLS dan `docs/auth-rbac.md` mengikuti policy baru `pdkt_mailbox_select_assigned` dari migrasi `20261224160000`, dan `simulation-assignments-real-backend` ikut jalan di job `migrations` CI
- feat(latihan): penugasan skenario kini melekat ke peserta resmi, bukan ke akun atau perangkat. Admin dan trainer memilih peserta dan skenario lewat tombol Penugasan di KETIK dan Telefun; siapa pun yang memilih nama itu saat memulai langsung memakai skenarionya di perangkat mana pun, dan pemilih peserta hanya memberi tahu "sudah disiapkan" tanpa judul. Di PDKT email melekat ke pesertanya: email orang lain terkunci di server (RLS dan pemeriksaan balasan), kotak masuk hanya menampilkan "Email untuk <nama>", dan trainer bisa menyalin satu email AI ke beberapa peserta. Migrasi `20261224160000` harus terpasang sebelum API dan web. `pdkt-replier-attribution*.spec.ts` ikut diubah karena aturan lama (peserta A membalas email peserta B) kini ditolak. Diuji `simulation-assignments-api.spec.ts` dan `penugasan-peserta.spec.ts`
- fix(web): Perbesar target sentuh dan teks isian Pengaturan latihan di HP, lalu tampilkan konfirmasi simpan item di dalam dialog.
- fix(telefun): Kembalikan hasil AI yang tidak valid ke antrean penilaian dengan batas tiga percobaan.
- test(api): Tetapkan Gemini 3.8 Flash pada fixture proxy Gemini agar ketiga mode koneksi tetap menguji Gemini saat bawaan penilaian Telefun memakai OpenAI.
- fix(telefun): Astra dan Terra menjadi bawaan penilaian dan coaching. Periksa harga dan transkrip, batasi output serta percobaan, gabungkan coaching yang cocok, pakai ulang anotasi tervalidasi dan catat token OpenAI meski hasil gagal. Perbarui kontrak E2E untuk bawaan baru dan pilihan Gemini eksplisit.
- fix(web): Tab Pengaturan tiga modul mengikuti arah keyboard, KETIK muat di 320 px, aksi pulihkan masuk menu HP dan penyimpanan mengikuti reducer bersama.
- feat(ai): penilaian lewat Gemini dan SumoPod dibuat lebih hemat, atas permintaan Fajar, karena Gemini tetap jadi cadangan. Telefun: Gemini memakai alur yang sama dengan Astra, yaitu rekaman didengar satu kali tanpa jeda sunyi lalu satu panggilan teks menulis penjelasannya; sebelumnya rekaman utuh dikirim dua kali. Transkrip agen diambil dari panggilan, jadi salah dengar saat panggilan tidak dikoreksi lagi; transkrip terkoreksi pada hasil lama tetap tampil. Tingkat berpikir penilaian Telefun yang tidak diatur kini `LOW`. Review KETIK dan penilaian PDKT dibatasi panjangnya untuk semua model, contoh balasan PDKT tetap utuh. `telefun-scoring-openai.ts` menjadi `telefun-scoring.ts` untuk kedua provider, `telefun-transcription.ts` menjadi `telefun-speech-metrics.ts`; `telefun-scoring-gemini.ts`, `telefun-scoring-provider.ts`, `telefun-review-transcript.ts`, skema penilaian lama beserta unit test-nya, dan pengaturan berpikir "Transkripsi Telefun" dihapus. Spec disesuaikan dengan kontrak baru; spec backend sungguhan (`telefun-scoring-api`, `telefun-scoring-queue-api-*`, `monitoring-thinking-levels`, `telefun-hydrogen-audio`) belum dijalankan karena butuh Supabase lokal. Tanpa migrasi
- feat(web): Pengaturan KETIK dan Telefun kini sama susunannya dengan PDKT, atas permintaan Fajar, tanpa pengaturan baru. KETIK empat tab (Skenario, Konsumen, Template, Sesi & AI), Telefun tiga tab (Skenario, Konsumen, Sesi & AI), dengan nilai yang dipakai di bawah nama tab. Skenario, karakter, dan template disimpan atau dihapus langsung dari editornya tanpa membawa atau menghilangkan perubahan lain; tombol "Terapkan" tidak ada lagi. "Pulihkan bawaan" di Telefun kini langsung menyimpan seperti KETIK dan PDKT, dan skenario KETIK wajib punya kategori. Ketiga modul memakai komponen bersama di `components/settings/` dan `hooks/useSettingsDraft.ts`. API dan isi yang disimpan tidak berubah. Plan `plans/markdown/pengaturan-latihan-seragam.md`. `pengaturan-latihan-seragam.spec.ts` (masuk CI, dengan dua tes `@hp`) RED lalu GREEN; spec KETIK dan Telefun lama disesuaikan. Lima unit test lama yang menguji komponen yang dihapus ikut dihapus dan `settings-draft-helpers.test.ts` dikurangi; tidak ada unit test yang dijalankan
- feat(telefun): rekaman Telefun bisa dinilai GPT 6.3 Astra (OpenAI) lewat Monitoring > Model > Penilaian Telefun, dan Coaching Telefun bisa memakai model OpenAI langsung; Gemini tetap bawaan. Agar hemat, rekaman didengar satu kali tanpa jeda sunyi (FFmpeg, `telefun-ffmpeg.ts`), transkrip diambil dari panggilan, dan penjelasannya ditulis GPT 6.1 Terra (`telefun-scoring-openai.ts`). Alur Gemini dipindah ke `telefun-scoring-gemini.ts` tanpa perubahan isi. Harga Astra ada di migration `20261224120000_add_gpt63_astra_pricing.sql`; sebelum diterapkan ke prod, Astra belum bisa dipilih. CI `api-e2e` kini memasang FFmpeg untuk spec barunya.
- feat(pdkt): Pengaturan PDKT disusun ulang menjadi tiga tab tanpa pengaturan baru: Skenario, Konsumen (karakter, gaya tulisan, nama dan identitas), dan AI & gambar, masing-masing menampilkan nilai yang sedang dipakai. Menyimpan atau menghapus skenario dan karakter dari editornya langsung tersimpan; perubahan lain yang belum disimpan tidak ikut terkirim dan tidak hilang. Kategori, model AI, tingkat kesulitan, dan identitas memakai dropdown design system (`SettingsDropdown`), isian nama dan email hanya tampil bila "Tentukan sendiri" dipilih, dan tinggi dialog tetap saat pindah tab. API dan isi yang disimpan tidak berubah. Plan `plans/markdown/pdkt-pengaturan-tiga-tab.md`. `pdkt-pengaturan-tiga-tab.spec.ts` (masuk CI, dengan tes `@hp`) dan `pdkt-flow-landing.spec.ts` RED lalu GREEN. Unit test lama `pdkt-settings-modal.test.tsx` dan `pdkt-settings-history-regression.test.tsx` masih menguji susunan lama dan belum disesuaikan
- fix(pdkt): kunci jawaban skenario yang dikosongkan kini benar-benar terhapus. Sebelumnya isian lama diam-diam tetap tersimpan dan tetap dipakai AI saat menelaah. Tes "kunci jawaban yang dikosongkan ikut terhapus" RED lalu GREEN
- feat(ai): KETIK dan PDKT bisa memakai GPT 6 Luna (OpenAI) dan GPT 6.1 Terra untuk simulasi, review KETIK, dan penilaian PDKT; Gemini tetap bawaan. Monitoring > Model punya tugas baru "Penilaian PDKT", yang mengikuti model simulasi selama belum diatur. Panggilan OpenAI kini mengirim thinking level, memakai cache untuk instruksi chat KETIK yang berulang, tidak membayar tulis cache untuk permintaan sekali pakai, dan mencatat token cache di biaya. Hasil penilaian dari OpenAI dibatasi panjangnya dan review KETIK memakai skema JSON ketat. Instruksi untuk Gemini dan SumoPod tidak berubah. Tanpa migrasi
- chore: hapus 42 fungsi dan konstanta yang diekspor tetapi tidak dipanggil di mana pun, hasil rutinitas mingguan "hapus kode mati" 24 Des, beserta import dan tipe lokal yang jadi tidak terpakai karenanya. Web: `telefunSettings.ts` (`pickRandomVoiceForGender`, `resolveVoiceForGender`, `VOICE_OPTIONS`, `CONSUMER_GENDERS`), `excel-utils.ts` (`generateTemplate`), `monitoring/utils/formatting.tsx` (`getModuleIcon`, `getModuleBadgeClasses`, `getScoreColor`, `getScoreGrade`, `getScenarioDescription`), `forecast-status.ts`, `aiModels.ts` (`fetchAiModels`), `photo-frame.ts`, `PdktEducationSections.tsx` (`PdktDimensionTip`), `agentReportPdfLayout.ts` (`statRow`), `forecastFormat.ts` (`formatSigned`), `detectMimeType.ts`, serta beberapa helper Telefun (`liveProtocol/common.ts`, `openaiWebRtc/contracts.ts`, `recovery-policy.ts`, `telefun-recording-reconciliation.ts`, `sessionReconciler.ts`). API: `ai-models.ts`, `telefun-ffmpeg.ts` (`downloadAndRemux`), `telefun-scoring-errors.ts`, `ketik/global-templates.ts`, `leader-access-service.ts`, `pdkt/session-service.ts` (`getSystemInstruction`), `sidak/dashboard-types.ts`. Telefun: `db.ts` (`updateWebRtcSession`, `queryClaimedProcessingSession`), `usage-live.ts` (`mergeSnapshot`), `RealtimeToolDispatcher.ts`, `openai-realtime-event-observer.ts`. Setiap nama dicek dengan `git grep` di `apps`, `packages`, dan `scripts`; hanya definisinya yang ditemukan. Ekspor yang masih dipakai di file yang sama atau diekspor ulang dibiarkan. Perilaku aplikasi tidak berubah
- chore(web): hapus 13 file yang tidak di-import dari mana pun, hasil rutinitas mingguan "hapus kode mati" 24 Des: `components/KetikEducationSections.tsx`, `components/motion/` (`FadeIn`, `StaggerList`, `PageTransition`, `index.ts`; `CountUp` dan `rowMotion` tetap), `components/sidak/AiInsightCard.tsx`, `components/sidak/TabSkeleton.tsx`, `components/simulation/activeSubject.ts`, `components/ui/progress.tsx`, `components/ui/scroll-area.tsx`, `lib/duration-utils.ts`, `routes/monitoring/components/constants.ts`, dan `packages/types/src/ai.ts` (tidak diekspor `index.ts`). Dicari dengan knip lalu dicek dengan `git grep` di seluruh repo, termasuk spec E2E, unit test, dan `import()` dinamis; `edukatif-visual.spec.ts` hanya memakai nama `KetikEducationSections` sebagai judul tes dan merender HTML sendiri. Dua baris pengecualian lint untuk file yang dihapus ikut dibuang dari `eslint.config.mjs`. Perilaku aplikasi tidak berubah
- test(e2e): `dev-database-guard-api.spec.ts` tidak lagi menghentikan API dan Telefun setelah jendela tetap 4 detik, tetapi menunggu baris "Server running on" lalu menghentikannya, dengan batas pengaman 30 detik. Di main 54967bf2 (12 Des 2026) tsx butuh lebih dari 4 detik untuk memuat API, log masih kosong saat dibaca, dan tes "ALLOW_PROD_DB_IN_DEV=1 menyala dengan peringatan" gagal tanpa perubahan kode terkait; dengan jendela tetap yang sama, tes "tanpa peringatan" bisa lulus walau layanan belum sempat menyala. Tes yang menunggu layanan menyala kini mewajibkan baris siap itu muncul, dan log dibaca setelah kedua pipe habis (`close`, bukan `exit`). Hanya spec ini yang berubah; kode API dan Telefun tidak. Hasil rutinitas mingguan "tes yang kadang gagal" 24 Des
- ci: job `web-e2e-hermetic` dibagi menjadi tiga job yang jalan bersamaan (`web-e2e-hermetic-1`, `-2`, `-3`), karena job itu sendirian menentukan lama CI (median 12,3 menit dari 68 run sukses 10-24 Des 2026, job lain paling lama 3,5 menit). Setiap langkah dan daftar spec tetap sama, hanya pindah job, dan tiap bagian berisi sekitar 4 menit tes. Job `web-e2e-hermetic` tetap ada dan lulus hanya bila ketiga bagian lulus, jadi nama check lama tidak hilang. Workflow deploy Coolify menunggu seluruh workflow CI, jadi deploy ikut lebih cepat. Hasil rutinitas mingguan "percepat CI" 24 Des
- perf(web): `packages/types` ditandai `"sideEffects": false`, jadi Vite hanya memasukkan bagian kode bersama yang dipakai halaman yang sedang dibuka. JavaScript yang dimuat saat aplikasi pertama dibuka turun dari 1.017 KB menjadi 958 KB (gzip 308 KB menjadi 287 KB, sekitar 7 persen); total semua file JS hampir sama karena bagian itu pindah ke file halaman yang memakainya. Tidak ada modul di `packages/types` yang menjalankan sesuatu saat di-import (hanya deklarasi), dan API serta Telefun tidak di-bundle, jadi perilaku tidak berubah. Hasil rutinitas mingguan "kecilkan bundle" 24 Des
- docs(db): migration `20261223110000_profiler_employment.sql` diterapkan ke prod 2026-12-24 atas permintaan Fajar ("Terapkan migrasi"), sebelum PR 231 di-merge. Lima migration lama punya nomor versi berbeda di prod dari nama filenya (`20261213093207`, `20261213093215`, `20261215142844`, `20261219121733`, `20261220032306` untuk `20261213160000`, `20261213161500`, `20261215100000`, `20261219120000`, `20261220090000`), jadi riwayat versinya disamakan dulu dengan `supabase migration repair` — hanya tabel riwayat migrasi yang berubah, isi SQL tidak. Sesudahnya `db push --remote --dry-run` hanya menyisakan migration ini. Hasil di prod: `profiler_resignations` dan `profiler_employment_events` 0 baris, `profiler_peserta` 143 baris dan `qa_temuan` 20.358 baris seperti sebelum migrasi, `get_profiler_folder_counts` mengembalikan 14 folder berjumlah 143 (tidak ada peserta tanpa folder). Belum ada resignasi yang dijadwalkan, jadi tiga trigger baru belum mengubah perilaku apa pun selain hapus peserta bertemuan QA yang kini ditolak

## 2026-12-23

- feat(profiler): jadwalkan resign dan aktivasi kembali dari profil peserta, dengan filter Aktif, Akan Resign, Resign, dan Semua. Riwayat SIDAK tetap dihitung di tim asal, target audit mengikuti masa kerja, dan input pada periode parsial wajib bertanggal layanan. Peserta yang punya temuan QA tidak bisa dihapus lagi. Plan `plans/markdown/profiler-sidak-status-kepegawaian.md`. Perlu migrasi `20261223110000_profiler_employment.sql` sebelum API dirilis
- chore(deps): perbarui pnpm ke 12.10.1, es-toolkit ke minimal 1.53.1 dan Hono ke minimal 4.13.26 untuk menutup tiga temuan audit produksi.
- feat(web): filter kartu "Tren temuan QA" di Beranda kini sama gayanya dengan Forecast, atas permintaan Fajar: Layanan, Tahun, dan satu pemilih rentang Bulan, masing-masing berlabel; di HP jadi satu tombol yang membuka lembar filter. Pilihan Tahun baru di Beranda, karena sejak 16 Desember kartu itu terkunci di Januari 2027 dan data 2026 tidak bisa dibuka. Bawaannya tetap periode berjalan; ganti tahun membuka seluruh bulan yang sudah berjalan di tahun itu, bulan yang belum berjalan nonaktif (`maxMonth` baru di `MonthRangePicker`), dan "Temuan per layanan" serta tautan ke SIDAK ikut tahun yang dipilih. `GET /sidak/dashboard/trend` dengan `year` kini juga mengembalikan `availableYears` dari periode QA, tanpa query tambahan. Plan `plans/markdown/beranda-filter-gaya-forecast.md`. `home-staff.spec.ts`, `dashboard-trend-forecast.spec.ts`, dan `motion-beranda-ranking.spec.ts` RED lalu GREEN; `sidak-period-rollover-api.spec.ts` ditambah pemeriksaan daftar tahun tren. Jam di `dashboard-trend-forecast.spec.ts` dipatok, karena satu tesnya memakai tahun kalender dan gagal sejak 16 Desember. Subjudul kartu Tren dan Temuan per layanan di HP kini rata kiri

## 2026-12-22

- fix(api): panggilan Gemini lewat `@google/genai` dikunci ke API `v1beta`, atas permintaan Fajar, bersama kenaikan SDK dari 2.30.0 ke 3.9.0 (PR 212). SDK 3.x memakai `v1` sebagai default, dan sebagian model serta fitur hanya ada di `v1beta`; tanpa kunci ini semua panggilan teks Gemini dari API (KETIK, PDKT, dan lainnya) pindah versi. Diubah: `apps/api/src/lib/gemini.ts`, `scripts/ai/smoke-gemini-model.mjs`. `gemini-cache-writes-api.spec.ts` kini memeriksa alamat permintaan, RED lalu GREEN
- docs(agents): skill `ui-ux-pro-max` kini menjelaskan kapan agen harus bertanya ke Fajar sebelum menambah pola visual baru, atas permintaan Fajar. Kalimat lama ("a new design indicator needs approval") tidak menyebut siapa yang menyetujui dan apa yang dimaksud
- feat(security): API dan Telefun kini menolak permintaan yang diteruskan Cloudflare Worker, atas permintaan Fajar (20 Des): setiap permintaan ber-header `CF-Worker` (dipasang Cloudflare pada setiap permintaan dari Worker, tidak bisa dihapus Worker) dijawab 403 `WORKER_PROXY_BLOCKED` dengan pesan "Akses lewat perantara Cloudflare Worker tidak diizinkan..." dan tanpa header CORS, sebelum robots.txt, CORS, dan semua route. Telefun juga menolak upgrade WebSocket lewat `verifyClient`. Health check Coolify/Caddy, robots.txt, panggilan internal, dan pengguna biasa tidak terpengaruh karena tidak mengirim header itu. Baru: `packages/types/src/cloudflare-worker-guard.ts`, `apps/api/src/middleware/cloudflareWorkerGuard.ts`; diubah: `apps/api/src/app.ts`, `apps/telefun/src/server.ts`, `packages/types/src/index.ts`, `docs/architecture.md`, `docs/decisions.md`. `cloudflare-worker-guard-api.spec.ts` RED lalu GREEN
- test(e2e): spec baru `cloudflare-worker-guard-api.spec.ts` (project `cloudflare-worker-guard`, masuk langkah CI API tanpa backend) untuk permintaan Fajar (20 Des) menangkal situs tiruan yang memakai Cloudflare Worker sebagai perantara: API dan Telefun harus menjawab 403 `WORKER_PROXY_BLOCKED` tanpa header CORS untuk setiap permintaan ber-header `CF-Worker` (health, robots.txt, route `/api/v1`, POST, preflight, dan upgrade WebSocket Telefun), sementara health, robots.txt, 401 tanpa login, dan WebSocket biasa tetap jalan. Plan `plans/markdown/tolak-cloudflare-worker.md`. Commit ini sengaja RED: kedua layanan masih melayani permintaan lewat Worker

## 2026-12-20

- perf(api): lama permintaan API kini dicatat per hari, akun, dan modul, langkah 1 rencana percepatan yang dipilih Fajar (20 Des), supaya kecepatan SIDAK, Beranda, dan modul lain bisa dibandingkan dengan angka prod sebelum dan sesudah tiap perbaikan. `meterRequest` (`apps/api/src/lib/usage-meter.ts`) menambah `duration_ms` dan `slow_requests` (1 detik atau lebih) ke ringkasan yang sudah dikirim tiap 5 menit, jadi tidak ada permintaan database tambahan. Migration `20261220090000_api_usage_duration.sql` (dengan rollback) menambah dua kolom itu ke `api_usage_daily` dan menjumlahkannya di `record_api_usage`; baris dari API lama dihitung 0, jadi urutan deploy dan migration tidak penting. Belum ditampilkan di Monitoring. Docs `docs/MONITORING_TOKEN_USAGE_BILLING.md`, plan `plans/markdown/ukur-kecepatan-api.md`. `monitoring-account-usage-api.spec.ts` RED lalu GREEN
- test(e2e): `monitoring-account-usage-api.spec.ts` kini memeriksa lama permintaan untuk langkah 1 rencana percepatan yang dipilih Fajar (20 Des): setiap permintaan menambah `duration_ms` di ringkasan pemakaian, permintaan yang butuh 1 detik atau lebih dihitung `slow_requests`, dan keduanya ikut dikirim ke `record_api_usage` dan tetap tersimpan saat pengiriman gagal. Plan `plans/markdown/ukur-kecepatan-api.md`. Commit ini sengaja RED: meter belum mencatat lama permintaan
- test(e2e): `pindah-halaman-cepat.spec.ts` kini meniru pemakaian untuk periode yang baru tiba (tombol hapus bulan hanya tampil bila pemakaiannya diketahui) dan `GET /sidak/scoring-policy` di halaman Parameter QA. Di CI PR 221 kedua hal itu membuat tes gagal walau data tersimpan sudah tampil dan permintaan barunya sudah berjalan
- test(e2e): `pindah-halaman-cepat.spec.ts` menunggu judul halaman Parameter QA tampil sebelum kembali ke Periode QA. Di CI PR 221 tes "langsung tampil" kembali terlalu cepat: halaman Periode QA belum dilepas (modul Parameter QA masih dimuat), jadi tidak ada permintaan periode baru dan tes gagal pada hitungan permintaan. Bila gagal lagi, pesan tes kini menyebut jalur `/api` yang terlihat
- perf(web): pindah halaman lebih cepat, langkah 3 dan 4 rencana percepatan yang dipilih Fajar (20 Des). (1) `useApi` punya opsi `reuseRecent`: halaman yang datanya sudah dimuat langsung menampilkan data terakhir saat dibuka lagi lalu memperbaruinya di belakang, bukan kerangka loading. Data hanya di memori tab (`apps/web/src/lib/api/recent-data.ts`), per id akun, paling lama 10 menit, maksimal 60 entri, dan dibuang di `clearAuthLocalState` (logout, sesi habis). Dipasang di halaman tampilan SIDAK, TNA, dan admin; tidak di form yang menyalin data ke isian. (2) Kode halaman diunduh saat tautan internal di-hover, disentuh, atau difokus (`apps/web/src/lib/preloadOnIntent.ts`, `lazyPage.ts`; file `apps/web/src/router/*` cukup mengganti impor `lazy`), tanpa menjalankan penjaga route atau mengambil data; kegagalan unduhan dari hover tidak memicu muat ulang halaman (`stale-chunk-reload.ts`). (3) Penjaga route (`router/guards.ts`, `router/sidak.ts`, `router/monitoring.tsx`) memakai profil yang dibaca kurang dari 60 detik lalu untuk akun yang sama (`fetchRecentAuthProfile`), sama dengan aturan 60 detik di API; halaman Menunggu persetujuan tetap membaca profil baru. Catatan di `docs/decisions.md`, plan `plans/markdown/pindah-halaman-cepat.md`. `pindah-halaman-cepat.spec.ts` RED lalu GREEN
- test(e2e): spec hermetik baru `pindah-halaman-cepat.spec.ts` (langkah CI baru "pindah halaman lebih cepat") untuk rencana percepatan yang dipilih Fajar (20 Des, langkah 3 dan 4): halaman Periode QA yang sudah dimuat harus langsung tampil saat dibuka lagi walau permintaan barunya ditahan (juga di ukuran HP, `@hp`), hover tautan menu Heatmap harus mengunduh kode halamannya tanpa pindah halaman dan tanpa membaca profil atau API, dan pindah halaman dua kali tidak boleh membaca `profiles` dari Supabase lagi. Plan `plans/markdown/pindah-halaman-cepat.md`. Commit ini sengaja RED: data belum disimpan, kode halaman baru diunduh setelah klik, dan penjaga route membaca profil di setiap perpindahan

## 2026-12-19

- docs(security): dua peringatan Supabase Security Advisor dicatat sebagai sudah diterima, atas permintaan Fajar, supaya tidak muncul lagi sebagai temuan di setiap cek keamanan: fungsi `SECURITY DEFINER` yang bisa dijalankan `anon`/`authenticated` (61 dan 65 di prod per 19 Des; 57 memeriksa pemanggil, 2 trigger, 2 wrapper PDKT yang meneruskan ke fungsi dengan cek `auth.uid()`), dan leaked password protection nonaktif (fitur paket berbayar). Tetap dilaporkan bila jumlahnya berubah, ada fungsi tanpa cek pemanggil, atau paket Supabase berubah. Ditambah: aturan di `AGENTS.md`, bagian baru di `docs/architecture.md`, dua baris `docs/decisions.md`, catatan di `docs/handoff.md`, dan cek read-only `scripts/sql/check-exposed-security-definer.sql` (dijalankan di prod 19 Des: 0 fungsi `LAPORKAN`). Tidak ada perubahan database
- fix(profiler): foto peserta yang alamatnya masih memakai proyek Supabase lama (`kkeiiwyyefaofljippnj`, 129 dari 142 baris `profiler_peserta.foto_url` di prod per 19 Des) kini ikut diberi signed URL dari bucket privat `profiler-foto` proyek sekarang, tempat file yang sama berada di path yang sama. Sebelumnya `parsePhotoReference` di `apps/api/src/services/profiler-photo-storage.ts` menganggap origin lama sebagai URL luar dan meneruskannya apa adanya, sehingga foto itu gagal dibuka di semua halaman yang memakai helper ini (Profiler, SIDAK, TNA, unduhan slide), sementara 13 foto beralamat proyek sekarang tetap tampil. Data prod tidak diubah. Laporan Fajar. `profiler-photo-api.spec.ts` RED lalu GREEN
- test(e2e): `profiler-photo-api.spec.ts` kini memeriksa foto peserta yang alamatnya masih memakai proyek Supabase lama (`kkeiiwyyefaofljippnj`): API harus mengembalikan signed URL dari bucket privat `profiler-foto` proyek sekarang yang bisa dibuka. Laporan Fajar (19 Des): sebagian foto agen tidak bisa dibuka. Commit ini sengaja RED: alamat proyek lama masih diteruskan apa adanya
- feat(telefun): **OpenAI GPT-Live 1.2** (`openai-gpt-live-1.2`, nama di OpenAI `gpt-live-1.2`, rilis 18 Des 2026) ditambahkan ke pilihan model Telefun di samping GPT-Live 1.1, atas permintaan Fajar. Protokol `/v1/live/sessions` dan tarif suara sama dengan 1.1 ($0,05 per menit aktif; tarif video $0,07 tidak berlaku karena Telefun hanya mengirim audio), jadi cukup satu entri baru di `TELEFUN_RELAY_LIVE_MODELS` (`packages/types/src/ai-models.ts`). Docs `docs/telefun.md`, `docs/MONITORING_TOKEN_USAGE_BILLING.md`, `docs/decisions.md`, `deploy/coolify/telefun.env.example`, plan `plans/markdown/gemini-helium-gpt6-luna-terra.md`, dan urutan pilihan di `telefun-flow-landing.spec.ts` diperbarui. `telefun-relay-providers-api.spec.ts` RED lalu GREEN
- test(e2e): `telefun-relay-providers-api.spec.ts` (CI `telefun-relay-providers-stub`) kini menjalankan tes GPT-Live untuk 1.1 dan 1.2, atas permintaan Fajar: panggilan Telefun lewat server harus mengirim `gpt-live-1.2` di `session.start` dan mencatat $0,05 per menit suara. Commit ini sengaja RED: GPT-Live 1.2 belum ada di daftar model Telefun
- feat(ai): model AI diganti atas permintaan Fajar. **Gemini Helium** (`gemini-helium`) menggantikan Gemini 4 Hydrogen di pilihan model KETIK, PDKT, dan tugas teks Monitoring → Model; pilihan Hydrogen yang tersimpan pindah ke Helium, dan Hydrogen tetap ada sebagai metadata riwayat. Helium belum ditawarkan untuk Penilaian Telefun karena input audionya belum dicek dengan panggilan nyata; spec Telefun yang memakai Hydrogen sebagai model penilai pindah ke Neon. Model OpenAI langsung (hanya Prediksi SIDAK) kini **GPT 6 Luna** dan **GPT 6.1 Terra** (terbaru di dokumen OpenAI) menggantikan GPT 5.6 Luna; GPT 5.4 Mini tetap. Karena id `gpt-6-luna` sudah dipakai SumoPod, entri OpenAI memakai id registry `openai-gpt-6-luna` dengan `providerModelId` baru di `AiModelInfo`, dan `getProviderModelId` di `apps/api/src/lib/ai-models.ts` dipakai `openai.ts` untuk nama yang dikirim. Migration `20261219120000_add_helium_gpt6_luna_terra_pricing.sql` (dengan rollback) menambah harga resmi per 1 jt token: Helium 1,50/7,50/cache 0,075 (sama dengan Hydrogen), GPT 6 Luna 0,10/0,50/cache 0,01, GPT 6.1 Terra 1,00/5,00/cache 0,05. Diubah: `packages/types/src/ai-models.ts`, `apps/api/src/lib/ai-models.ts`, `apps/api/src/lib/openai.ts`, `apps/api/src/lib/ai-usage.ts`, spec E2E terkait, `docs/MONITORING_TOKEN_USAGE_BILLING.md`, `docs/TELEFUN_ASSESSMENT_CONTRACT.md`, `docs/decisions.md`, plan `plans/markdown/gemini-helium-gpt6-luna-terra.md`. `sidak-forecast-refresh-all-api.spec.ts` RED lalu GREEN
- test(e2e): `sidak-forecast-refresh-all-api.spec.ts` (CI `sidak-forecast-refresh-all-stub`) kini memeriksa Prediksi SIDAK dengan GPT 6 Luna langsung dari OpenAI (id registry `openai-gpt-6-luna`, nama yang dikirim ke OpenAI `gpt-6-luna`) dan GPT 6.1 Terra, menggantikan kasus GPT 5.6 Luna, atas permintaan Fajar. Commit ini sengaja RED: kedua model belum ada di registry
- test(e2e): `mobile-shell.spec.ts` ("target 44px") kini menunggu animasi drawer Menu selesai sebelum mengukur tinggi chip. Di CI PR 217 tes ini sekali gagal dengan tinggi 43.99993px: drawer masih bergeser masuk (transform 0.32 detik), sehingga tinggi terukur meleset karena pembulatan, bukan karena chip kurang tinggi. Dua run sebelumnya lulus
- fix(ci): langkah CI "ukuran HP" menulis `--project=hp` setelah daftar spec. Dengan `--project hp <spec>`, Playwright membaca nama file spec sebagai nama project kedua dan berhenti sebelum menjalankan tes. Petunjuk di `docs/AGENT_WORKFLOW.md` dan skill `verify` disamakan
- fix(ci): langkah CI "ukuran HP" kini hanya memberi Playwright spec yang memuat `@hp`. Sebelumnya `--project hp` memuat semua spec browser, dan beberapa spec real-backend gagal dimuat karena `apps/api/.env.integration` tidak ada di CI, walau tes `@hp` sendiri lulus di ukuran HP. Kamus QA kini mencatat konfirmasi Fajar (19 Des) bahwa hanya Januari yang mulai tanggal 16 bulan sebelumnya
- test(e2e): project Playwright baru `hp` (ukuran Pixel 7, Chrome) di `apps/web/playwright.config.ts` yang menjalankan setiap tes bertanda `@hp`, atas permintaan Fajar, supaya perubahan tampilan dicek di ukuran HP. Langkah CI baru "Hermetic browser E2E (ukuran HP, semua tes @hp)" menjalankan semua tes `@hp` tanpa perlu menambah daftar spec. Tes pertama yang ditandai: "bulan yang masih ada di tahun baru tetap dipakai" di `sidak-agents-year-picker.spec.ts` (pemilih Tahun halaman Agen SIDAK, belum pernah dicek di HP)
- chore(agents): aturan kerja agen diperbarui atas permintaan Fajar. (1) Agen bekerja lewat branch dan PR, tidak pernah push langsung ke `main`, karena push atau merge ke `main` langsung men-deploy prod lewat Coolify; `AGENTS.md` (Authority), `docs/AGENT_WORKFLOW.md`, dan skill `push-ready` sebelumnya mengizinkan push ke `main` tanpa bertanya. Hook `guard-remote.sh` kini meminta konfirmasi untuk push yang menargetkan `main` (cek yang menilai perubahan, diubah dengan sengaja karena ini tugasnya). (2) Bagian baru di `AGENTS.md` untuk sesi cloud (Claude Duet, Codex cloud) yang tidak memuat aturan repo dan hook secara otomatis. (3) Kamus istilah QA dan SIDAK `docs/glossary-qa.md` dan catatan keputusan `docs/decisions.md`. (4) Setiap aturan di `AGENTS.md` punya penanda tersembunyi berisi tanggal dibuat, alasan, dan tanggal tinjau sekitar enam bulan kemudian; `scripts/check-review-dates.mjs` (workflow baru `review-dates.yml`, juga jalan tiap Senin) memberi peringatan bila tanggal tinjau lewat, dan menggagalkan CI bila skip atau fixme tanpa syarat tidak punya penanda `skip-until` atau tanggalnya lewat. `check-agent-rules.mjs` kini menerima skip atau fixme bertanggal. Tiga skip lama (`auth-magic-link.spec.ts`, `rls-verification.test.ts`) diberi tanggal `skip-until` 2027-03-19. (5) Template PR `.github/pull_request_template.md`. (6) `docs/deployment.md`, `docs/CODEX_CLOUD.md`, dan `docs/README.md` kini menyebut Coolify sebagai hosting prod; Railway ditandai catatan lama

## 2026-12-18

- feat(sidak): halaman **Agen** SIDAK kini punya pemilih **Tahun** sendiri (sebaris dengan Batch, Periode acuan, Status), atas permintaan Fajar. Sebelumnya tahun Agen hanya ikut cakupan bersama SIDAK di sesi, jadi setelah 2026 dipilih di Dashboard, Ranking, atau Forecast, Agen terkunci di 2026 tanpa cara mengganti walau Januari 2027 sudah berjalan. Pilihan Tahun di Agen ditulis ke cakupan bersama (`tahun` di URL dan sesi), sehingga halaman SIDAK lain ikut; `bulan` (Periode acuan) dibuang bila belum bisa dipilih di tahun baru (kembali ke "Audit terbaru") dan tetap dipakai bila masih ada. `GET /sidak/agents` dengan `month` kini mengirim `availableYears` (`availableYearsFromPeriods`, aturan tahun periode QA bersama; tipe `AgentDirectoryPeriodResponse`), dan web menggabungkannya lewat `getSidakSelectableYears` supaya tahun terpilih selalu ada. Diubah: `apps/web/src/routes/sidak/agents.tsx`, `apps/api/src/services/sidak/agent-directory.ts`, `packages/types/src/sidak.ts`. `sidak-agents-year-picker.spec.ts` dan kasus daftar agen di `sidak-period-rollover-api.spec.ts` RED lalu GREEN
- test(e2e): spec hermetik baru `sidak-agents-year-picker.spec.ts` (masuk langkah CI pergantian tahun periode SIDAK) memeriksa pemilih **Tahun** di halaman Agen SIDAK, atas permintaan Fajar: dengan jam 16 Desember 2026 dan cakupan sesi tahun 2026 (seperti setelah 2026 dipilih di Dashboard), tahun bisa diganti ke 2027, pilihan itu ikut cakupan bersama SIDAK, bulan Desember yang tidak ada di 2027 kembali ke "Audit terbaru", bulan Januari tetap dipakai saat kembali ke 2026, dan Tahun sebaris dengan filter lain di desktop tanpa overflow di 390. `sidak-period-rollover-api.spec.ts` kini juga memeriksa `availableYears` di `GET /sidak/agents` (16 Desember memuat tahun depan, 15 Desember belum). Commit ini sengaja RED: halaman Agen belum punya pemilih tahun dan API belum mengirim daftar tahun

## 2026-12-17

- feat(telefun): konsumen **Marah** dan **Kritis** kini bereaksi wajar saat agen memotong kalimatnya, atas permintaan Fajar. Di `getReactionInstruction` (`apps/web/src/routes/telefun/services/promptBuilder.ts`), Marah menunjukkan kesal dalam satu kalimat pendek di awal balasan berikutnya ("Saya belum selesai ngomong, dengerin dulu dong.") dan keberatannya naik sedikit; Kritis menegur dengan tenang tapi tegas ("Maaf, saya belum selesai menjelaskan.") lalu menuntut kepastian lebih tegas. Keduanya tetap memberi giliran saat disela (aturan full duplex tidak berubah), gumaman agen seperti "iya" tidak dihitung memotong, dan teguran cukup sekali per kejadian tanpa memaki. Tipe lain tidak berubah. Prompt sama untuk semua model live, termasuk GPT-Live 1.1. `telefun-interruption-reaction.spec.ts` RED lalu GREEN
- test(e2e): spec hermetik baru `telefun-interruption-reaction.spec.ts` (langkah CI baru "reaksi Telefun saat dipotong") memeriksa instruksi konsumen yang dikirim aplikasi dengan model OpenAI GPT-Live 1.1: konsumen Marah dan Kritis harus menegur wajar saat agen memotong kalimatnya, satu kalimat per kejadian, tanpa memaki, dan tetap memberi giliran; tipe Ramah, Bingung, Terburu-buru, dan Pasrah tidak menegur. Commit ini sengaja RED: prompt belum punya aturan itu
- feat(web): Input temuan SIDAK: opsi **Periode** kini dikelompokkan per tahun (tahun terbaru di atas), dengan label tahun dan pemisah antartahun, sehingga periode lintas tahun (mis. Januari 2027 dan Desember 2026) tidak lagi bercampur dalam satu daftar datar. `SidakInputContextBar` memakai `SelectGroup` + `SelectLabel` + `SelectSeparator` yang sudah ada. Test baru "opsi periode dikelompokkan per tahun saat lintas tahun" di `sidak-input-layout.spec.ts` (RED lalu GREEN)

## 2026-12-16

- test(e2e): jam browser dipatok ke 12.00 WIB, 15 Desember 2026 di `sidak-ranking.spec.ts` dan di `openAgentDetail` kedua harness detail agen (`helpers/sidakAgentDetailDatesHarness.ts`, dengan opsi `clockTime`, dan `helpers/sidakAgentReportFixture.ts`). Fixture-nya berisi data 2026 tetapi tes memakai jam nyata, jadi sejak tahun bawaan SIDAK mengikuti tahun periode QA, 16 tes (Ranking, matriks detail agen, unduhan slide) gagal di CI pada 16 Desember 2026 karena halaman membuka 2027. Pengecekannya sendiri tidak diubah; tes ini juga akan gagal di Januari tanpa jam yang dipatok
- fix(web): sejak 16 Desember halaman SIDAK yang dibuka tanpa pilihan tahun, dan grafik tren di Beranda, memakai tahun periode QA berjalan (Januari tahun depan), dengan aturan bersama `getSidakOpenPeriod`. Diubah: `defaultSidakScope` di `useSidakScope.ts` (Dashboard SIDAK dan halaman lain yang memakai cakupan bawaan), tahun bawaan daftar agen (`agents.tsx`), Data & laporan (`reports-data.tsx`, termasuk bulan preset), detail agen (`useAgentDetail.ts`, tahun dan bulan akhir tren), serta tahun dan bulan tren Beranda (`useDashboardTrend.ts`) dan tahun filter prediksinya (`TrendCard.tsx`). Heatmap sengaja tetap tahun kalender bila tahun tidak dipilih, karena ia menghitung dari tanggal layanan dan temuan 16-31 Desember masih tercatat di tahun kalender. `sidak-period-rollover-defaults.spec.ts` RED di CI (tahun 2026 dan 2035 tetap terpilih, Dashboard dan Beranda meminta tahun kalender), lalu GREEN
- test(e2e): spec hermetik baru `sidak-period-rollover-defaults.spec.ts` (masuk langkah CI pergantian tahun) memeriksa tahun bawaan saat halaman dibuka. Pada 16 Desember, Data & laporan (2026 dan 2035) dan Dashboard SIDAK harus membuka tahun depan dengan Januari, dan tren Beranda meminta Januari tahun depan; pada 15 Desember keduanya masih tahun berjalan, dan Heatmap tetap tahun kalender. Commit ini sengaja RED: tahun bawaan masih tahun kalender
- fix(sidak): satu aturan tahun periode QA untuk semua pilihan tahun dan bulan SIDAK, supaya tahun depan bisa dipilih sejak 16 Desember setiap tahun. Helper baru di `packages/types/src/sidak-calendar.ts`: `getSidakOpenPeriod` (nama baru `getSidakOpenForecastPeriod`, yang tetap ada), `getSidakLatestSelectableMonth`, dan `getSidakSelectableYears`. Dipakai di `availableYearsFromPeriods` (detail agen, dashboard, forecast), skema Laporan Manajemen (dulu menolak Januari 2027 dengan "Bulan yang akan datang belum bisa dipilih") dan label "berjalan"-nya, slide agen (dulu menolak tahun di atas tahun kalender), batas bulan daftar agen (API dan web), halaman Data & laporan (dulu daftar tahun berhenti di tahun kalender), tanda bulan berjalan di Periode QA, dan bulan akhir tren detail agen. Tahun lebih jauh dari tahun periode berjalan kini tidak ditawarkan walau periodenya sudah dibuat lebih awal. Heatmap (berdasar tanggal layanan), Ranking, dan tahun bawaan cakupan SIDAK tidak diubah. `sidak-period-rollover-api.spec.ts` RED di CI (tahun berjalan hilang saat tahun depan dibuka) dan `sidak-period-rollover-web.spec.ts` RED (opsi 2027 tidak ada), lalu GREEN. Tiga test tahun depan di `sidak-year-picker-api.spec.ts` sengaja dihapus karena memakai jam nyata dan akan gagal mulai Januari; kasusnya kini di spec rollover dengan jam yang digeser
- test(e2e): tes pergantian tahun periode QA SIDAK untuk tahun berapa pun. Spec API baru `sidak-period-rollover-api.spec.ts` (real backend, masuk job migrations CI) memajukan jam proses ke 16 Desember 2035 dan 2040 lewat helper baru `helpers/shiftedClock.ts`, lalu memeriksa detail agen dan dashboard menawarkan tahun depan, Januari tahun depan bisa dipilih di daftar agen, Laporan Manajemen dan slide agen, dan pada 15 Desember pukul 23.59 WIB belum. Spec browser baru `sidak-period-rollover-web.spec.ts` (hermetik, langkah CI baru) memeriksa hal yang sama di Data & laporan dengan jam 16 Desember 2026 dan 2035. Commit ini sengaja RED: batas bulan dan tahun masih memakai bulan kalender
- test(e2e): kasus tahun depan di `sidak-year-picker-api.spec.ts` tidak lagi mengharapkan tahun berjalan saat tahun depan dibuka, karena database CI tidak punya periode tahun berjalan (tahun tanpa periode memang hanya muncul bila sedang dibuka). Kini diperiksa tahun depan paling atas dan tahun lama tetap ada
- fix(api): pilihan tahun SIDAK (detail agen, dashboard, forecast) kini memuat tahun depan bila periodenya sudah ada. `availableYearsFromPeriods` di `shared-constants.ts` dulu berhenti di tahun berjalan, sehingga 26 temuan periode Januari 2027 yang masuk 16 Desember 2026 tidak bisa dibuka di detail agen. Batasnya kini tahun berjalan + 1, karena periode Januari mulai 16 Desember; tahun yang lebih jauh tetap tidak ditawarkan kecuali sedang dibuka. `sidak-year-picker-api.spec.ts` RED di CI ([2026, 2022, 2021] tanpa 2027), lalu GREEN. Heatmap dan Data & laporan punya batas tahun sendiri di web dan belum diubah
- test(e2e): `sidak-year-picker-api.spec.ts` kini memeriksa tahun depan: periode QA Januari mulai 16 Desember, jadi tahun depan yang sudah punya periode harus bisa dipilih di detail agen dan dashboard SIDAK, sedangkan tahun yang lebih jauh tidak. Spec ini kini ikut langkah real-backend di job migrations CI (sebelumnya tidak dijalankan CI). Commit ini sengaja RED: API masih membatasi pilihan tahun sampai tahun berjalan
- feat(api,types): **Prediksi Dashboard SIDAK** kini juga bisa memakai model OpenAI langsung, **GPT 5.6 Luna** dan **GPT 5.4 Mini**, atas permintaan Fajar. Keduanya masuk lagi ke `SELECTABLE_MODEL_IDS` lewat `OPENAI_TEXT_MODEL_IDS`, jadi harganya di Monitoring → Harga kembali aktif dan bisa diedit (di prod harganya sudah ada). Hanya `sidak_forecast` yang menerimanya: `ketik_review`, `ketik_review_fallback`, `telefun_coaching`, dan `default_text` kini punya `providers: ["gemini", "sumopod"]` sehingga pilihannya tidak berubah, dan daftar simulasi KETIK/PDKT tetap `KETIK_PDKT_MODEL_IDS`. Katalog `/models` bawaan dan `qa-analyzer` (hanya dipakai API) ikut bertambah dua model. `sidak-forecast-refresh-all-api.spec.ts` menambah kasus `gpt-5.6-luna` lewat `api.openai.com` (RED: "not eligible" lalu jatuh ke Gemini, lalu GREEN). Di `monitoring-models-api-policy.spec.ts` ada tiga perubahan yang disengaja karena aturannya berubah: test tugas kini memeriksa hanya SIDAK yang menerima OpenAI, daftar `qa-analyzer` bertambah dua, dan kasus "retired pricing" memakai `gemini-3.1-flash-lite` karena model OpenAI itu tidak pensiun lagi. `docs/MONITORING_TOKEN_USAGE_BILLING.md` diperbarui (daftar KETIK/PDKT di sana juga sudah basi sebelumnya)
- feat(api,types): narasi **Prediksi Dashboard SIDAK** kini bisa memakai model SumoPod (GPT 6 Luna, DeepSeek V4.1 Flash, Claude Sonnet 5.5, Claude Opus 5.5) selain Gemini, lewat Monitoring → Model. `sidak_forecast` tidak lagi dibatasi `providers: ["gemini"]`, dan `generateBatchInsight` memilih `generateGeminiContent` (dengan thinking level) atau `generateCompatibleContent` sesuai provider model kebijakan, sama seperti PDKT `callAI`. Kegagalan provider tetap membuat narasi "unavailable", tanpa jatuh diam-diam ke Gemini. `telefun_assessment` tetap Gemini-only. Model OpenAI langsung belum bisa dipilih untuk tugas apa pun (`SELECTABLE_MODEL_IDS`), jadi tidak ikut terbuka. Test baru di `sidak-forecast-refresh-all-api.spec.ts` (RED: narasi masih dari Gemini, lalu GREEN); test "Gemini-only tasks…" di `monitoring-models-api-policy.spec.ts` sengaja diubah karena aturannya dibalik: kini hanya Telefun yang Gemini-only, dan SIDAK menerima `gpt-6-luna` setelah ada harga. Rencana: `plans/markdown/sidak-forecast-any-text-provider.md`
- chore(repo): `.claude/skills/verify-trainers-superapp/` (skill verifikasi browser lokal) masuk `.gitignore` atas pilihan Fajar, karena hanya dipakai di mesin ini
- feat(web): Dashboard SIDAK: **Tren temuan** kini satu baris penuh dengan tinggi grafik tetap 320px, dan **Parameter teratas** pindah ke bawah Posisi agen, sebaris dengan **Kapan temuan terjadi** (apa dan kapan). Sebelumnya grafik sebaris dengan Parameter teratas dan ikut setinggi daftarnya (8 parameter di prod membuat grafik ±900px, naik-turun terlihat berlebihan). Garis di `ParamTrendChart` kini lurus antarbulan (`CURVE = "linear"`, juga di Forecast dan tren agen), bukan kurva `monotone` yang seolah punya nilai di antara bulan. Test baru "Tata letak" di `sidak-dashboard-redesign.spec.ts` (RED lalu GREEN); test "grafik tren mengisi tinggi panel…" di `sidak-dashboard-insights-charts.spec.ts` sengaja diubah karena aturan lamanya dibalik, kini memeriksa grafik tetap di kotak 320px dengan 8 parameter. `docs/design.md` diperbarui. Rencana: `plans/markdown/sidak-dashboard-trend-layout.md`
- feat(web): warna kuadran **Kurangi Temuan** dan **Tingkatkan Skor** ditukar di semua tempat (Posisi agen di Dashboard, tab Matriks Ranking, unduhan PPTX/PDF Ranking dan laporan agen), sesuai pilihan Fajar: Kurangi Temuan (skor sudah memenuhi target, temuan di atas rata-rata) kini biru `--info`, Tingkatkan Skor (temuan tidak di atas rata-rata, skor di bawah target) kini amber `--warning`. Dua sumber warna diubah bersama: `QUADRANT_COLORS` (layar) dan `QUADRANT_SLIDE_COLOR` (unduhan); `docs/design.md` ikut. Test baru di `sidak-dashboard-redesign.spec.ts` memeriksa warna penanda kuadran, dan `sidak-ranking-matrix.spec.ts` memeriksa warna judul kuadran di slide (keduanya RED dengan warna lama, lalu GREEN)
- fix(web): di unduhan PPTX/PDF matriks kuadran SIDAK (slide Ranking dan slide kuadran laporan agen), label sumbu Y kini tegak di kiri plot dan dibaca dari bawah ke atas: "Jumlah temuan -> lebih banyak" (atau "Temuan per sesi audit -> lebih banyak"), menggantikan teks mendatar "…, makin ke atas makin banyak". Label sumbu X tetap "Skor QA, makin ke kanan makin tinggi"; di slide Ranking, baris di atas plot kini hanya berisi garis sumbu Y ("Garis jumlah temuan: rata-rata 9,2"). Kanvas slide mendapat `verticalLabel`. PPTX memutar kotak teks 270°; PDF menghitung titik tengah teks yang diputar sendiri, karena `align`/`baseline` jsPDF menggeser posisi di sumbu yang tidak ikut diputar sehingga label jatuh di luar halaman (x = −33 pt). `sidak-ranking-matrix.spec.ts` dan `sidak-agent-slide-quadrant.spec.ts` memeriksa teks baru, dan helper `expectVerticalAxisLabelOnPage` di `pdfReadback.ts` memeriksa label tercetak diputar di dalam halaman (RED dengan x −33, lalu GREEN). Rencana: `plans/markdown/sidak-quadrant-axis-parity.md`

## 2026-12-15

- fix(web): skor sementara di Input Temuan kini dihitung dengan cara yang sama seperti nilai agen di dashboard (`calculateQAScoreFromTemuan` API): skor tiap tiket dari temuan tiket itu sendiri, skor akhir rata-rata 5 tiket terendah, skor kategori dari nilai terendah tiap parameter, dan kunci tiket tanpa nomor sama dengan API. Sebelumnya di mode berbobot (mis. Call) skor tiap tiket memakai temuan pertama tiap parameter dari tiket mana pun, sehingga angkanya bisa beda dari dashboard (contoh uji: 70 vs 73). Tes baru di `sidak-session-selection-api.spec.ts` membandingkan skor web dengan skor API untuk data yang sama (RED dengan cara lama: 70 vs 73, lalu GREEN) dan dengan nilai agen dari `GET /sidak/agents/:id` untuk kedua pilihan
- feat(web,api): skor sementara di Input Temuan dan daftar 5 tiket terburuk di detail agen kini ikut pilihan **Pemilihan 5 tiket terburuk**. Dengan **Ikuti aturan QA**, tiket bertanggal layanan sebelum awal periode (tanggal 1, atau 16 Desember untuk Januari) tidak ikut dipilih di keduanya, sama dengan nilai dari API; ringkasan Input Temuan menyebut jumlah tiket yang dilewati. `GET /sidak/resolved-input-config` dan `GET /sidak/agents/:id` kini mengirim `sessionSelection` (opsional di tipe, jadi mock lama tetap jalan dengan bawaan). Batas dan aturan tanggal paling akhir dipindah ke `getSidakSessionCutoff` dan `isSidakSessionBeforeCutoff` di `packages/types`, dipakai API dan web; `calculateQAScoreFromTemuan` web mendapat opsi `excludeServiceBefore` dan field `excludedSessionCount`. `sidak-session-selection-api.spec.ts` menambah tiga kasus (dua endpoint membawa pilihan, skor web melewati tiket Desember dan Januari yang benar); fixture `qa_periods` kini menyaring `id=eq.`. Daftar tiket terburuk di detail agen tidak punya tes sendiri (hook React, spec browser tidak bisa jalan di sini)
- fix(web,e2e): teks pilihan **Ikuti aturan QA** di halaman Parameter QA kini menyebut awal periode (tanggal 1, atau 16 Desember untuk periode Januari), bukan selalu tanggal 1; komentar tipe ikut disesuaikan (komentar di migrasi `20261215100000` tidak diubah karena migrasi tidak boleh diedit). Harness `sidakSettingsHarness.ts` kini melayani `GET/PUT /sidak/scoring-policy`, karena tanpa itu `expectIsolation` di `sidak-settings.spec.ts` (tidak dijalankan CI) mencatat request tak dimock dan tes 1l bisa menemukan dua pesan "Gagal memuat". Spec browser tidak bisa dijalankan di lingkungan ini (Chrome tidak tersedia)
- fix(sidak): pilihan **Ikuti aturan QA** kini memakai awal periode SIDAK, bukan selalu tanggal 1 bulan periode. Periode Januari mulai 16 Desember tahun sebelumnya karena Desember ditutup tanggal 15, jadi tiket 16–31 Desember di sheet Januari tetap dipilih (sebelumnya ikut dilewati; di data produksi 149 sesi Januari 2026 dan 102 sesi Januari 2025), sedangkan tiket sebelum 16 Desember tetap dilewati. Helper baru `getSidakPeriodStartDate` di `packages/types/src/sidak-calendar.ts` dipakai `sessionCutoffForPeriod`. Belum ada batas akhir 15 Desember untuk periode Desember. `sidak-session-selection-api.spec.ts` menambah kasus Januari (RED dengan batas lama: 90 vs 80, lalu GREEN)
- fix(e2e): komentar di antara label `case` fixture stub SIDAK (dari commit pengaturan pemilihan tiket terburuk) dihapus karena melanggar `no-fallthrough` dan menggagalkan lint web di CI
- feat(sidak): pengaturan baru "Pemilihan 5 tiket terburuk" di halaman Parameter QA dengan dua pilihan: **Nilai terburuk riil** (bawaan, angka tidak berubah) dan **Ikuti aturan QA**, yang tidak memilih sesi bertanggal layanan sebelum tanggal 1 bulan periode (mis. tiket 30 November di periode Desember) walaupun sesinya tetap tersimpan dan tampil. Berlaku global untuk semua tempat API yang menghitung skor agen (ranking, tren, daftar dan detail agen, forecast, ringkasan dashboard, EFEK). Tabel singleton `sidak_scoring_policy` + audit + RPC `sidak_scoring_policy_set` khusus service_role (migrasi `20261215100000`, rollback dengan catatan data hilang), rute `GET/PUT /sidak/scoring-policy` (baca `sidak.config.read`, ubah `sidak.config.manage`); API membaca tabel yang belum ada sebagai bawaan, jadi kode bisa ter-deploy sebelum migrasi. Spec stub baru `sidak-session-selection-api.spec.ts` (RED dengan scoring lama: 80 vs 80, lalu GREEN) masuk CI; fixture stub SIDAK lain kini melayani tabel pengaturan. Daftar tiket terburuk di detail agen (web) belum ikut. Rencana: `plans/markdown/sidak-pemilihan-sesi-aturan-qa.md`
- fix(web,api): di Riwayat tab **Admin & Trainer**, sesi PDKT kini dibuka di layar Telaah yang sama dengan Riwayat saya (email konsumen, balasan, skor dan rinciannya, contoh balasan, Unduh PDF), hanya-baca: label "Hanya baca", tanpa Mulai telaah, Telaah ulang, Coba lagi, Hapus email, atau Latihan lagi. Rute baru `GET /practice/history/pdkt/:id/sesi` (di bawah `practice.history.staff.read`) memeriksa view `practice_staff_history`, lalu mengembalikan proyeksi yang sama dengan riwayat pemilik (`readPdktHistoryItem`, tanpa kunci jawaban dan routing penerima, `user_email` null). `PdktReviewStage` mendapat `onRetry`, `practiceLabel`, `isStartingPractice` opsional dan `inboxLabel`; `PdktWorkspaceHeader` mendapat `readOnly`. Penanda "Hanya baca" ketiga modul kini satu komponen `ReadOnlyBadge`, dan cabang panel Monitoring di `StaffHistory` dihapus. `practice-staff-history-api.spec.ts` menambah kasus PDKT (RED 404 lalu GREEN), spec browser baru `practice-staff-history-pdkt-review.spec.ts` (RED lalu GREEN); `practice-staff-history.spec.ts` sengaja dihapus karena kasus terakhirnya dipindah ke spec baru. Langkah CI hermetik "Monitoring, Kegiatan dan Riwayat latihan" kini menjalankan ketiga spec Telaah staf (sebelumnya hanya file lama, jadi spec Telefun/KETIK belum ikut CI)
- fix(web,api): di Riwayat tab **Admin & Trainer**, sesi KETIK kini dibuka di layar Telaah yang sama dengan riwayat sendiri (transkrip dengan data konsumen, Putar ulang chat, Unduh transkrip, Unduh PDF, hasil telaah), hanya-baca: label "Hanya baca", tanpa Latihan lagi, Mulai telaah, atau Telaah ulang. Endpoint detail dan telaah KETIK hanya melayani pemilik, jadi `practice-history.ts` menambah `GET /practice/history/ketik/:id/sesi` dan `GET /practice/history/ketik/:id/telaah` di bawah `practice.history.staff.read`. Keduanya memeriksa view `practice_staff_history` lalu membaca atas nama pemilik, seperti detail staf yang sudah ada (404 untuk sesi non-staf atau setelah pemilik turun role). `practice-staff-history-api.spec.ts` menambah kasus itu (RED 404 lalu GREEN), spec browser baru `practice-staff-history-ketik-review.spec.ts` (RED lalu GREEN); kasus KETIK di `practice-staff-history.spec.ts` sengaja dipindah karena perilakunya diganti. Bagian "Riwayat latihan Admin dan Trainer" di `docs/auth-rbac.md`, yang hilang dari docs meski rutenya masih ada, ditulis ulang
- fix(web): di Riwayat tab **Admin & Trainer**, sesi Telefun kini dibuka di layar Telaah yang sama dengan "Semua panggilan" (pemutar dengan Unduh rekaman, transkrip per baris, Unduh transkrip, Unduh PDF, hasil telaah, dan catatan trainer), bukan panel Monitoring yang tidak punya unduhan dan tidak menampilkan transkrip sesi baru. Layar dibuka hanya-baca (`TelefunReviewStage` `readOnly`): ada label "Hanya baca", tanpa Latihan lagi, Telaah ulang, Analisis, Tambah catatan, atau hapus catatan. Data dibaca lewat `GET /telefun/history/:id` yang sudah terbuka untuk admin/trainer, jadi hak akses tidak berubah. E2E baru `practice-staff-history-telefun-review.spec.ts` (RED lalu GREEN); kasus Telefun di `practice-staff-history.spec.ts` sengaja dipindah ke sana karena perilakunya diganti. Rencana: `plans/markdown/staff-history-telefun-telaah.md`
- test(e2e): "desktop: sidebar profil di kiri dengan foto besar, tab di kanan" (`sidak-agent-detail-layout.spec.ts`, tidak dijalankan CI) gagal sejak matriks pindah ke tab sendiri (`40c27f2c`): `scrollIntoViewIfNeeded` pada "Akar masalah" tidak menggulir apa pun karena bagian itu sudah terlihat penuh, jadi daftar tab tetap di layar. Test kini menggulir `#konten-halaman` sampai bawah setelah memastikan ruang gulirnya cukup untuk membawa daftar tab keluar layar, dan memeriksa posisi sidebar tidak bergeser. Cek lama (judul sidebar tetap terlihat) lulus juga tanpa sticky karena ruang gulir hanya ±70 px; uji mutasi tanpa `lg:sticky` kini gagal di cek posisi
- test(e2e): data contoh detail agen di `helpers/sidakAgentDetailDatesHarness.ts` kini mengirim `findingsCount` seperti API asli (`agent-directory.ts`), sehingga ringkasan bulan di tes tidak lagi menampilkan "undefined temuan". Field usang `totalPenaltyWeight` dan `isSamplingQa` dibuang, dan `periodSummaries` kini `satisfies AgentPeriodSummary[]` supaya field yang hilang atau usang gagal di `tsc -p tsconfig.e2e.json` (uji mutasi: tanpa `findingsCount` typecheck gagal). Halaman tidak berubah
- fix(web): anotasi periode berjalan di grafik Forecast SIDAK (desktop) tidak lagi saling menimpa. Posisi label "… temuan berjalan" kini dihitung satu fungsi (`countLabelPosition`) yang juga dipakai kotak Gap: label pindah ke atas titik berjalan bila titik proyeksi bulan yang sama ada tepat di bawahnya, kotak Gap bergeser ke atas/bawah label bila menimpanya, label diberi halo warna kartu, dan kotak Gap digambar di lapisan di atas seri (z 650) sehingga garis proyeksi tidak lagi mencoret teksnya (garis gap tetap di lapisan seri). Sebelumnya, saat jumlah berjalan sedikit di atas proyeksi (mis. 16 vs 14,1), label, kotak Gap, titik proyeksi dan garis proyeksi bertumpuk. Dua test baru di `sidak-forecast.spec.ts` (16 dan 2 temuan berjalan; RED lalu GREEN)
- feat(web): kartu detail periode berjalan di grafik Forecast SIDAK kini muncul di dekat titik bulan berjalan, bukan di pojok kiri atas grafik: di kiri titik (kanan dipakai kotak Gap), di kanan bila kiri tidak muat, dan di atas/bawah titik di layar sempit; titiknya tidak pernah tertutup. Kartu dirender di dalam grafik untuk membaca skala sumbu Recharts (`useXAxisScale`/`useYAxisScale`) lalu lewat portal ke lapisan HTML di atas SVG. `sidak-forecast.spec.ts` kini menegaskan kartu tidak menutupi titik dan berjarak ≤ 24 px darinya di 390 dan 1440, serta tidak menutupi kotak Gap di desktop (RED lalu GREEN)
- feat(web): grafik Tren layanan di halaman Forecast SIDAK lebih terbaca di periode berjalan. Angka di titik grafik kini diberi halo warna kartu (`paint-order: stroke`) sehingga terbaca di atas pita kisaran; angka proyeksi bulan berjalan (yang dulu menumpuk dengan titik berjalan, mis. "44,5" vs 51) tidak lagi digambar di titiknya. Di desktop angka itu pindah ke kotak Gap ("Proyeksi SES: …"). Klik/ketuk kolom bulan berjalan, atau fokus lalu Enter, membuka kartu detail (jumlah berjalan, Proyeksi SES, kisaran perkiraan, gap) yang ditutup dengan ×, Esc atau klik ulang. Kartu dibuka dari area klik transparan sendiri (`RunningHitArea`), bukan `onClick` grafik, karena Recharts memproses klik sebelum posisi kursor tercatat sehingga ketukan cepat tidak membawa bulan aktif. Test baru di `sidak-forecast.spec.ts` (RED lalu GREEN); test periode berjalan desktop sengaja diubah: label 14,1 di titik tidak ada lagi, "Proyeksi SES: 14,1" ada di kotak Gap
- test(e2e): `openAgentDetail` (`helpers/sidakAgentDetailDatesHarness.ts`, dipakai 12 spec detail agen) kini menunggu request mock detail agen lewat `waitForMockedApi` sebelum kembali, bila halaman memang memintanya (path detail bawaan, bukan leader tanpa akses SIDAK, bukan agen yang membuka detail orang lain). Sebelumnya batas 5 detik assertion pertama ikut menanggung pemuatan graf modul Vite dev, sehingga test `EditTemuanModal` di `sidak-temuan-dates.spec.ts` gagal di mesin yang sibuk. Dengan CPU 3× lebih lambat (CDP) kelima test itu gagal sebelum perubahan dan lulus sesudahnya; pada 4× test pertama (server dingin) masih gagal karena modul di dalam halaman detail baru dimuat setelah data datang. Tidak ada timeout yang dinaikkan. 12 spec: 102 lulus, 1 gagal ("desktop: sidebar profil di kiri" di `sidak-agent-detail-layout.spec.ts`, yang juga gagal tanpa perubahan ini dan tidak dijalankan CI)
- test(e2e): `openInputAudit` (`helpers/sidakTemuanDatesHarness.ts`, dipakai 7 spec Input Temuan) kini menunggu request mock `/sidak/folders` lewat `waitForMockedApi` sebelum kembali (kecuali leader, yang ditolak router), dan test reload di `sidak-input-layout.spec.ts` menunggu request yang sama setelah `page.reload`. Sebelumnya batas 5 detik assertion pertama ikut menanggung pemuatan graf modul Vite dev, sehingga "deep link membuka h1", "halaman tanpa konteks", "agen tidak ditemukan" dan test reload gagal bergantian di mesin yang sibuk. Dengan CPU 4× lebih lambat (CDP) tiga test pertama gagal sebelum perubahan dan lulus sesudahnya; test reload lulus 5 dari 6 run 4×, dan satu kegagalan pertama tidak terekam penyebabnya. Tidak ada timeout yang dinaikkan. Helper `openAgentDetail` punya pola yang sama dan belum diubah
- feat(web): Input Temuan SIDAK kini menunjukkan kolom konteks yang harus diisi berikutnya. Kolom kosong pertama dalam urutan Folder → Agen → Periode → Layanan diberi cincin biru yang berdenyut pelan (diam bila gerak dikurangi) dan label "← Isi ini dulu"; sorotan pindah setiap kali kolom terisi dan hilang setelah semuanya terisi. Logika ada di `SidakInputContextBar.tsx`, gaya `.sidak-next-step` di `index.css`. Dua test baru di `sidak-input-layout.spec.ts` (RED lalu GREEN) menunggu request mock folder/agen lewat `waitForMockedApi`, yang kini menerima audit apa pun yang punya `mockedApi`
- test(e2e): "cancelling during audio resume cannot resurrect a WebSocket or microphone" (`telefun-audio-fidelity-lifecycle.spec.ts`) tidak lagi berpacu dengan batas resume AudioContext 1,5 detik di `LiveSession`. Dulu tes harus menekan Akhiri lalu mengonfirmasi sebelum batas itu habis; di run yang lambat (server dev dingin) batas habis lebih dulu, sesi membuka WebSocket dengan audio terblokir, dan tes gagal dengan 1 koneksi (terbukti: jeda 2 detik sebelum Akhiri selalu gagal). Kini jam halaman dihentikan dengan `page.clock` dan hanya dimajukan 50 ms per langkah sampai kedua resume tertunda, lalu dilanjutkan setelah pembatalan. Uji mutasi: jeda 2 detik kini lulus; tanpa penjaga `intentionalClose` setelah resume di `liveSession.ts` tes gagal (1 koneksi)
- fix(api): ranking SIDAK dan matriks kuadran (`GET /sidak/ranking`) hanya memuat agen CCA, CCA Senior dan CSO (keputusan Fajar 15 Des). `getRankingData` kini memanggil `getDashboardData` dengan `excludeStaff` (aturan `isAgentExcluded` yang sama dengan forecast), termasuk data pembanding perubahan peringkat; sebelumnya staf yang dulu diaudit (mis. QA yang punya temuan lama di layanan SLIK) ikut tampil saat filter "Semua tim". Dashboard dan Laporan Manajemen tetap menghitung baris historis staf. `sidak-ranking-matrix-api.spec.ts` menambah staf QA di fixture (RED lalu GREEN), dan `sidak-staff-agent-months-api.spec.ts` yang mengunci keputusan 27 Nov kini mengharapkan ranking tanpa staf (sengaja diubah); komentar `excludeStaff` dan `docs/design.md` diperbarui
- refactor(web): lifecycle layar panggilan Telefun kini satu status union (`ringing | live | failed | ending | end-retry | ended`) dengan satu fungsi transisi di `apps/web/src/routes/telefun/components/phoneCallLifecycle.ts`, menggantikan lima flag state dan empat ref cermin di `PhoneInterface.tsx`. Perilaku dipertahankan (lihat `plans/markdown/telefun-phone-call-lifecycle.md` untuk tiga selisih kecil yang disengaja); `telefun-call`, `telefun-audio-fidelity-lifecycle`, `telefun-mic-device`, `telefun-agent-silence` dan `telefun-nonverbal` lulus (41 test). `AGENTS.md` tidak lagi menyebut `PhoneInterface.tsx` sebagai contoh lifecycle boolean-flag
- test(e2e): `expectAccessibleSampleTabs` (`helpers/sampleCaseTabs.ts`) memeriksa bahwa tab terakhir setelah End utuh di dalam strip tab dan lebar viewport, bukan `toBeInViewport({ ratio: 1 })`. Kontrak di `pdkt-flow-landing.spec.ts` menyatakan pemilihan keyboard tidak menggeser gulir vertikal halaman, sehingga strip yang terpotong 0,25 px oleh header (posisi gulir bulat vs tata letak pecahan) membuat assertion lama gagal terus di landing PDKT (juga di kode sebelum 14 Des). Uji mutasi: tanpa gulir horizontal di `useSampleCaseTabs`, assertion baru gagal
- test(e2e): pembuka ruang PDKT di E2E (`openPdktRoom` di `pdktFlowHarness.ts`, dipakai `openSubjectReview` dan dua test `pdkt-flow-navigation.spec.ts`) menunggu request `GET /api/v1/pdkt/mailbox` lewat `waitForMockedApi` sebelum assertion pertama. Sebelumnya batas 5 detik assertion ikut menanggung pemuatan graf modul Vite dev (±2,5 detik di mesin sepi); dengan CPU 3× lebih lambat (CDP) "trainer latihan ulang snapshot self tetap self" gagal persis seperti di run panjang yang sibuk, dan kini lulus sampai 4×. Tidak ada timeout yang dinaikkan

## 2026-12-14

- chore(web): CSP `connect-src` di `vercel.json` dan `apps/web/public/serve.json` tidak lagi mengizinkan `https://*.onrender.com` dan `wss://*.onrender.com`. Render sudah tidak dipakai (dikonfirmasi Fajar 14 Des; blueprint `render.yaml` sudah dihapus), jadi origin itu hanya melonggarkan policy
- fix(web): fokus setelah navigasi tetap sampai ke `h1` halaman baru meski modul halaman lambat dimuat. `useRouteFocus` dulu menghitung batas tunggu 1,5 detik sejak `onRendered`, padahal halaman lama lalu kerangka `PageSkeleton` masih tampil selama chunk lazy diunduh; di jaringan lambat (dan di Vite dev yang dingin) timer habis lebih dulu, fokus jatuh ke region konten, dan `h1` baru tidak pernah difokus. Batas tunggu kini baru mulai setelah `h1` lama lepas dan tidak ada kerangka `data-route-pending`. Test baru di `shell-focus.spec.ts` menunda modul KTP 2,5 detik (RED lalu GREEN); test "navigasi lewat sidebar" yang sebelumnya gagal kini lulus
- docs(plans): checklist `plans/markdown/sidak-supersede-status-guard.md` dan `api-error-leak-boundary.md` ditutup sesuai pekerjaan yang sudah masuk (`70df699c`, `e74d690d`) beserta bukti verifikasinya
- refactor(web): `apps/web/src/router.tsx` (1.152 baris, 72 rute) dipecah per modul ke `apps/web/src/router/` (`root`, `guards`, `tna`, `public`, `dashboard`, `profiler`, `sidak`, `practice`, `monitoring`, `redirects`); `router.tsx` tinggal entry (47 baris) yang menyusun `routeTree` dengan urutan yang sama dan tetap mengekspor guard serta tipe search TNA/EFEK. Pemindahan murni: 72 path, 51 lazy import dan isi tiap `createRoute` identik. Rujukan lokasi guard di `docs/LEADER_APPROVAL_ACCESS.md` dan `docs/auth-rbac.md` ikut diperbarui
- chore(web): ESLint `no-console` untuk `apps/web/src` (selain test): hanya `console.info/warn/error` yang boleh, karena output debug browser sampai ke console setiap pengguna. Delapan `console.log` debug Telefun (`PhoneInterface.tsx`, `liveSession.ts`, `telefun-recording-remux-service.ts`) dihapus; diagnostik `console.info` sample rate audio yang dibaca spec E2E tetap
- chore(repo): 253 plan selesai (tanpa checklist terbuka, tidak berubah lebih dari seminggu) dipindah dari `plans/markdown/` ke `docs/archive/plans/`; `plan/markdown/` (legacy), `advisor-plans/`, `prd.md` dan `dual-provider-analysis-report.md` ikut ke `docs/archive/` (keputusan Fajar 14 Des). Semua rujukan di kode, spec, docs, `ci.yml` dan antar-plan diperbarui; komentar di migration sengaja tidak diubah karena migration immutable. Aset gambar/PDF tetap di `plans/markdown/` karena sebagian ditulis spec E2E. `render.yaml` dihapus (deploy Render sementara sudah digantikan Coolify); `Dockerfile.render` tetap dipakai image GHCR Coolify, komentarnya diperbarui
- docs(agents): aturan Supabase di `AGENTS.md` disesuaikan dengan kode dan `docs/architecture.md` (keputusan Fajar 14 Des): route API memeriksa capability dan scope sendiri, lalu memakai client service-role backend sebagai jalur normal; tabel/RPC khusus backend tetap service_role-only; client JWT pemanggil (`createUserClient`) dipakai bila RLS atau RPC authenticated-only memang menjadi penjaganya. Sebelumnya tertulis service role hanya untuk "approved jobs", padahal 45 berkas service memakainya untuk request biasa
- fix(api): detail riwayat Telefun (`GET /telefun/history/:id`, juga respons create/update sesi) tidak lagi mengirim `scoring_last_error`, teks kegagalan pekerja scoring yang bisa memuat detail provider atau database. `projectTelefunHistoryRow` membuangnya bersama data klaim pekerja; field dihapus dari tipe `TelefunHistory` karena web tidak memakainya. Daftar riwayat sudah menyembunyikannya; `telefun-history-list-api.spec.ts` kini juga menegaskan detailnya (RED lalu GREEN)
- fix(api): respons error API tidak lagi membawa teks error database/provider (temuan audit repo 14 Des, rencana `plans/markdown/api-error-leak-boundary.md`). `apps/api/src/lib/user-facing-error.ts` menambah `UserFacingError` (pesan yang memang ditulis untuk pengguna) dan `publicErrorMessage(err, fallback)`; route hanya meneruskan pesan `UserFacingError`/`HTTPException`, selain itu pesan ramah per aksi, sedangkan teks asli tetap di log server. 31 kelas error domain yang pesannya ditulis sendiri kini turunan `UserFacingError`, dan pesan Indonesia di service yang sebelumnya sampai ke pengguna tetap sama. Aturan ESLint baru (`no-restricted-syntax` di `app.ts`, `routes/**`, `middleware/**`, `apps/telefun/src/**`) menolak `message:`/`error:` berisi `x.message` (109 kemunculan diperbaiki); pesan validasi zod lewat `validationMessage`/`validationDetails`. E2E baru `api-error-leak-api.spec.ts` (project `error-leak-stub`, juga di CI) memanggil seluruh matriks akses untuk 4 peran dengan stub Supabase yang selalu gagal: RED menemukan ±30 endpoint bocor (mis. `GET /admin/users`, `GET /telefun/sessions`, `GET /sidak/ranking`). Mock `sidak-agent-quickview-route.test.ts` mengikuti kontrak service baru (`UserFacingError`)
- fix(api): supersede versi aturan SIDAK kini memutuskan transisi `published → superseded` di satu UPDATE berguard `status = published` (temuan audit repo 14 Des, rencana `plans/markdown/sidak-supersede-status-guard.md`). Sebelumnya status dibaca dulu lalu di-UPDATE tanpa guard, sehingga dua permintaan bersamaan sama-sama berhasil dan yang kedua menimpa `superseded_by`/`change_reason`. Kini yang kalah mendapat 409 `CONFLICT`, versi bukan published 409, versi tak ada 404 `NOT_FOUND`, dan kegagalan database tak terduga 500 dengan pesan umum, bukan teks asli database. Spec baru `sidak-supersede-guard-api.spec.ts` (real backend lokal, RED dulu: dua permintaan bersamaan sama-sama 200)
- test(web): `tna-evaluation-flow.spec.ts` membaca angka populasi evaluasi dari baris yang labelnya persis "Per 100 sesi sampel" (bukan baris target "≤ 2 per 100 sesi sampel"), karena redesign TNA memisahkan label dan angkanya (sebelumnya satu teks "1 per 100 sesi sampel")
- fix(web): perbaikan redesign TNA dari CI PR 208. Teks bantuan formulir TNA dipindah ke luar label dan dibaca lewat `aria-describedby`, supaya nama kontrol hanya labelnya (mis. "Program" tidak lagi ikut cocok dengan bantuan "Layanan yang diukur"). Tautan program dan lokasi di EFEK selebar minimal 44 px di ponsel. Judul kosong di halaman TNA kembali "Tidak ada parameter untuk filter ini" untuk kedua mode; bedanya ada di keterangan. Spec TNA/EFEK disesuaikan: tautan dicari di tabelnya, angka "Dibanding layanan" +2,4, ringkasan impor "tidak ditemukan, dilewati", dan ekspor HTML tetap memakai kata lama karena ekspor tidak diubah
- feat(web): redesign TNA tahap 7, penutup. Semua spec browser TNA dan EFEK yang hermetik (11 berkas) masuk CI sebagai langkah "Hermetic browser E2E (TNA dan EFEK)" supaya tampilan baru diuji di setiap PR. Rencana kerja ditulis di `plans/markdown/tna-redesign.md` dan aturan tampilan TNA/EFEK ditambahkan ke `docs/design.md`
- feat(web): redesign TNA tahap 6, halaman EFEK. Ringkasan EFEK berjudul "EFEK" dengan tombol Impor peserta dan Sesi pelatihan baru di kepala; kartu program berangka besar diganti satu tabel program (sesi, dievaluasi, dibanding layanan, temuan per sesi, naik · stabil · turun) dan tabel sesi memakai status titik plus kata. Rincian program: lokasi TNA › EFEK › program, judul nama program dengan satu baris cakupan, Unduh laporan di kepala, ringkasan menjadi kalimat kesimpulan, status peserta tanpa pil, kolom "Δ skor" menjadi "Perubahan", dan kata "agent" menjadi "agen". Sesi pelatihan dan impor peserta: lokasi, form satu kolom, peserta terpilih dalam tabel, hasil cari langsung di bawah kotak cari, ringkasan impor sebagai daftar bertitik dengan "Langkah n dari 3", dan bilah simpan menempel. Tautan lokasi TNA setinggi 44 px di ponsel. Spec EFEK (`tna-efek-summary`, `tna-efek-sessions`, `tna-efek-exclusions-export`) diperbarui untuk tabel, judul, dan kata baru
- feat(web): redesign TNA tahap 5, Katalog program. Judul menjadi "Katalog program" dengan tombol Tambah program di kepala halaman; klaster tanpa program jadi satu baris bertitik; program tampil sebagai tabel (kode, jenis gap, klaster pemicu, layanan, latihan, dipakai) dengan program nonaktif dikelompokkan di bawah. Tambah dan Ubah program sekarang membuka halaman kerja sendiri (`/tna/katalog?ubah=`) dengan lokasi, jenis gap sebagai pilihan bersegmen, dan bilah simpan yang menghitung perubahan; Nonaktifkan pindah ke kotak terpisah di halaman itu dan meminta konfirmasi lewat dialog. `tna-catalog-flow.spec.ts` diperbarui untuk tabel, halaman kerja, dan dialog. Ikut dirapikan: format Prettier `shared.tsx`
- feat(web): redesign TNA tahap 4, halaman Hasil rencana. Judul menjadi "Hasil rencana"; empat ubin angka besar diganti satu kalimat ringkasan dengan angka penting ditebalkan, ditambah satu baris keterangan dengan tautan ke EFEK. "Kelompokkan menurut" menjadi pilihan bersegmen yang terlihat. Kelompok menjadi satu tabel (selesai, batang hasil dengan jumlah dalam kata, tercapai penuh, perubahan tingkat, durasi, tindak lanjut); "Lihat n rencana" membuka daftar rencana di baris bawahnya. `tna-effectiveness-flow.spec.ts` diperbarui karena ringkasan, daftar kelompok, dan pemilih kelompok berubah bentuk
- feat(web): redesign TNA tahap 3b, evaluasi rencana. Perbandingan peserta dan kelompok pembanding menjadi satu tabel (agen, awal per 100 sesi, evaluasi per 100 sesi, perubahan) dengan kalimat efek bersih di bawahnya; evaluasi per peserta memakai tabel TNA yang menjadi tumpukan berlabel di HP. Istilah di layar: "Verdict" menjadi "Hasil", "Kohort" menjadi "Kelompok", "baseline" menjadi "angka awal", "Δ" di sesi kelas EFEK menjadi "Perubahan". Ekspor HTML tidak berubah. `tna-evaluation-flow.spec.ts` dan `tna-efek-plan-link.spec.ts` diperbarui karena teksnya berubah
- feat(web): redesign TNA tahap 3, halaman Rencana. Lokasi TNA › Rencana, judul rencana, dan baris cakupan (program · intervensi · jadwal · jumlah peserta). Status menjadi titik + kata dengan keterangan (mis. "Aktif · evaluasi jatuh tempo …"), tombol Batalkan, Ekspor ringkasan, dan Aktifkan pindah ke atas, dan garis tahap Draf → Aktif → Evaluasi → Selesai menampilkan tanggal tiap tahap (WIB). Tiga blok angka awal menjadi satu tabel Target (angka awal lawan target, termasuk target latihan simulasi). Peserta menjadi tabel dengan foto/inisial, tim, dan temuan awal; draf diubah lewat form rencana baru. Ringkasan TNA pindah ke akhir dengan tombol Salin. Istilah "Baseline beku" diganti "Angka awal dibekukan" di halaman dan dialog. Tes `tna-flow`, `tna-evaluation-flow`, `tna-export-flow`, `tna-practice-flow`, `tna-efek-plan-link`, dan `tna-catalog-flow` diperbarui karena teks status ("Status: X" kini titik + kata ber-`data-testid="tna-plan-status"`), istilah angka awal, dan letak nama program berubah
- feat(web): redesign TNA tahap 2, halaman Kebutuhan dan susun rencana. Judul halaman kini nama parameter dengan lokasi TNA › Kebutuhan, cakupan, dan tanggal validasi (WIB). "Hasil validasi" menjadi daftar label dan isi, termasuk angka saat validasi dalam satu baris; "Rencana terkait" menjadi tabel dengan jadwal dan status titik + kata. Form rencana (`PlanForm.tsx`, dipakai juga saat mengubah draf) dibagi lima bagian bersekat: Program (pilihan radio, program yang cocok dengan penyebab atau layanan tampil dulu dengan alasannya, sisanya lewat "Pilih dari semua program aktif"), Rencana (jenis intervensi sebagai pilihan bersegmen dengan saran dari angka), Jadwal, Target (angka sekarang di bawah isian), Latihan simulasi (modul yang tidak dipakai bertuliskan "Tidak dipakai", tanpa kotak isian nonaktif), dan Peserta (tabel dengan foto, tim, temuan, kotak centang). Tombol simpan menempel di bawah dengan jumlah peserta terpilih. `tna-flow.spec.ts` (judul halaman) dan `tna-practice-flow.spec.ts` (isian sesi modul yang tidak dipakai kini tidak ada, bukan nonaktif) diperbarui karena tampilannya berubah
- feat(web,api): redesign TNA tahap 1 sesuai mockup "Redesign TNA" yang disetujui Fajar 14 Des ("setuju. tapi pakai skill impaccable untuk implementasi"). Halaman Kebutuhan kini berbentuk tabel: "Perlu dievaluasi" di atas, lalu tabel parameter (per 100 sesi, sebaran agen, temuan/sesi, tren sebagai titik + kata), lalu "Kebutuhan dan rencana terakhir" yang menggabungkan kebutuhan tervalidasi dengan rencana terbarunya. Detail parameter dibagi dua: bukti di kiri (tabel angka per periode, agen terdampak dengan foto, dugaan penyebab yang menyaring sampel tiket) dan form "Validasi kebutuhan" lengket di kanan (di HP: tombol lengket ke form). API detail parameter kini mengirim foto agen terdampak yang sudah ditandatangani (`foto_url`, `photo_frame`). Komponen baru di `routes/tna/shared.tsx` (Location, Section, StatusDot, DataTable, TableSkeleton, ChoiceGroup, StickyBar) dan gaya `.tna-table` di `index.css` (baris jadi tumpukan berlabel di bawah 640px). Teks tes `tna-flow.spec.ts` diperbarui karena judul dan heading halaman berubah; `tna-needs-api.spec.ts` memeriksa kolom foto (RED dulu)
- docs(db): kontrak "fungsi di schema yang diekspos" di `docs/architecture.md` diselaraskan dengan migration (permintaan Fajar 14 Des, temuan cek advisor mingguan). Aturan lama "jangan pernah REVOKE EXECUTE dari anon/authenticated" bertentangan dengan pengecualian yang sudah berlaku; sekarang aturan itu menjadi default, dengan pengecualian tercatat: allowlist `SERVICE_ROLE_ONLY_BY_DESIGN` dan `AUTHENTICATED_ONLY_BY_DESIGN`, helper legacy khusus production yang EXECUTE anon-nya dicabut `20261201090000` (`get_auth_role`, `is_approved_trainer`, `is_super_admin`, `qa_score_agent`, RPC SIDAK legacy; `publish_rule_version` khusus service-role), dan dasar penerimaannya (satu panggilan uji di image 17.6.1.121 mengembalikan 42501 tanpa crash). Tidak ada perubahan perilaku atau database.
- feat(web,api): unduhan Slide (PPTX) dan Slide (PDF 16:9) di detail agen SIDAK mendapat slide "Posisi di matriks kuadran" setelah slide perbandingan tim, sesuai mockup yang disetujui Fajar 14 Des (rencana `plans/markdown/sidak-agent-slide-quadrant.md`). Isinya sama dengan tab Matriks (semua parameter, garis target 95 dan rata-rata temuan tim, kuadran sama besar), dibanding tim agen sekarang pada jendela laporan; titik agen besar dan bernama, agen lain tanpa nama; panel kanan berisi kuadran, skor vs target, temuan vs rata-rata tim, dan sebaran tim. Hanya staf (seperti tab Matriks); agen tanpa titik di tim: slide dilewati; Ranking gagal: unduhan gagal dengan pesan. API slide report kini mengirim `period` (jendela audit) supaya browser meminta `/sidak/ranking` untuk periode yang sama. Spec baru `sidak-agent-slide-quadrant.spec.ts` (RED dulu); `sidak-agent-slide-download.spec.ts` diperbarui karena kontrak baru (mock mendapat `period` dan Ranking tim kosong) dan keduanya kini dijalankan CI; `access-matrix-api.spec.ts` memeriksa `period`. Warna kuadran file unduhan dipakai bersama dengan unduhan Ranking (`QUADRANT_SLIDE_COLOR`)
- feat(web): Posisi agen di Dashboard SIDAK (permintaan Fajar 14 Des): panel kanan "Agen di kuadran …" diganti "Peringkat agen" yang memuat semua agen dengan urutan Ranking (nomor rank, kuadran, skor, temuan, tautan ke detail agen; daftar bergulir di dalam panel). Titik di plot kini bisa di-hover atau difokus untuk menampilkan kartu rincian seperti tab Matriks Ranking (skor QA, total temuan, temuan per sesi, parameter paling sering); klik atau Enter menahan kartu supaya "Buka detail agen" bisa diklik, Esc menutupnya. Isi kartu dipindah ke `AgentQuadrantCardBody` (`AgentQuadrantCard.tsx`) yang dipakai Ranking, detail agen, dan Dashboard; `formatMatrixNumber` dan `topAgentParameter` pindah ke `agent-quadrant.ts`. Tes diperbarui karena panel "Agen di kuadran …" dihapus: asersinya di `sidak-dashboard-redesign` dan `-insights-narrative` serta daftar panel geometri pindah ke "Peringkat agen"; tes hover baru ditulis RED dulu
- fix(web): grafik Tren temuan di Dashboard SIDAK mengisi tinggi panelnya (minimal 340px, `flex-1`), jadi tidak ada ruang kosong besar di bawah grafik saat Parameter teratas di sebelahnya lebih panjang (laporan Fajar 14 Des dari prod, 8 parameter). Tes baru "grafik tren mengisi tinggi panel saat Parameter teratas lebih panjang" (RED dulu: grafik tertahan 315px), `docs/design.md` mencatat aturannya
- test(e2e): tes "menampilkan skeleton, bukan teks loading, saat dashboard pertama dimuat" tidak lagi gagal acak (permintaan Fajar 14 Des). Penyebab terbukti dari snapshot saat gagal: setelah `page.reload()` region "Konten halaman" masih kosong karena modul halaman dimuat ulang dari dev server Vite dan bisa lewat 5 dtk saat CPU padat, sedangkan asersi skeleton langsung berjalan dengan timeout 5 dtk. Tes kini menunggu request `/sidak/dashboard` terkirim (hanya terjadi setelah komponen dashboard terpasang) sebelum memeriksa skeleton; asersi dan timeout-nya tidak berubah. Yang diubah tesnya, karena tes itulah yang berlomba dengan pemuatan modul
- test(e2e): tes `mobile-shell.spec.ts` "review desain: target 44px, aria-expanded, safe area, umpan balik tekan" lulus lagi (permintaan Fajar 14 Des) dan spec-nya kembali dijalankan job CI `web-e2e-hermetic` (dikeluarkan di #197 karena tes ini). Penyebab gagal terbukti: Menu adalah dialog modal Base UI yang memberi `aria-hidden="true"` pada pembungkus aplikasi selama terbuka, jadi `getByRole` tidak menemukan tombol Menu di tab bawah; atributnya sendiri sudah `aria-expanded="true"`. Tes kini membaca atribut itu lewat locator CSS selama Menu terbuka, lalu menutup Menu dengan Esc dan memeriksa lewat role bahwa tombol kembali terjangkau dengan `aria-expanded="false"`. Yang diubah tesnya, karena tes itulah yang keliru; kode aplikasi tidak berubah
- feat(web): redesign Dashboard SIDAK sesuai mockup yang disetujui Fajar 14 Des (artifact "Redesign Dashboard SIDAK — waktu & kuadran", rencana `plans/markdown/redesign-dashboard-sidak.md`). Tren temuan memakai pola Forecast: dropdown "Tampilkan" (Total temuan atau satu parameter), anotasi periode berjalan dan gap proyeksi, tombol "Kembali ke total"; chip parameter dan sakelar "Garis proyeksi" dihapus. Tabel "Agen dengan temuan terbanyak" (`TopAgentsTable.tsx`, dihapus) diganti panel "Posisi agen": kuadran ringkas skor QA × jumlah temuan dari `/sidak/ranking?period=range` (semua agen, bukan 20 teratas) dengan pilihan kuadran, daftar agen per kuadran yang menaut ke profil agen, dan tautan ke matriks lengkap di Ranking. Heatmap menjadi "Kapan temuan terjadi" dengan tab Per hari / Per jam / Durasi panggilan sesuai sumber waktu layanan (Call: durasi; chat/pencatatan/SLIK: jam; email/CSO/BKO: hanya per hari dengan alasan), profil waktu dimuat saat tab dibuka. Gerak: titik kuadran dan baris agen muncul berurutan, penanda tab bergeser, isi tab memudar, tombol kuadran mengecil saat ditekan; semua mati dengan `prefers-reduced-motion: reduce`. Warna kuadran dipindah ke `QUADRANT_COLORS` di `agent-quadrant.ts` dan dipakai bersama matriks Ranking. Tes usang diperbarui karena fiturnya dihapus redesign ini: asersi chip/"Garis proyeksi"/tabel agen di spec `sidak-dashboard-brief`, `-forecast-state`, `-insights-charts`, `-insights-narrative` ditulis ulang ke dropdown dan panel kuadran, tes "Garis proyeksi menyembunyikan proyeksi tanpa lookup ulang" dihapus, fixture dashboard (`sidakDashboardInsightsHarness`, `sidakHomeFixture`, mock inline brief) mendapat mock `/sidak/ranking`. Spec baru `sidak-dashboard-redesign.spec.ts` (RED dulu) ditambahkan ke job CI `web-e2e-hermetic`. `docs/design.md` mendapat bagian Dashboard SIDAK dan aturan geraknya
- fix(web): kartu Kegiatan memberi spasi di antara judul, tanggal dan "Buka di Drive" agar teksnya tidak tersambung ("Tim12 Juni") saat dibaca axe dan alat bantu; tampilan tidak berubah karena wadahnya grid (CI run 49171096961)
- fix(web): nama kartu Kegiatan untuk pembaca layar kini diawali teks yang terlihat ("judul, tanggal, buka di Drive", lalu program, tahun dan keterangan akses), dan huruf "S" logo header digambar CSS (`::before`) sebagai hiasan, sehingga tes axe `label-content-name-mismatch` lolos tanpa dilonggarkan (WCAG 2.5.3). Tes kartu di `kegiatan.spec.ts` memakai nama baru
- test(e2e): `kegiatan.spec.ts` kini dijalankan CI (step "Hermetic browser E2E (Monitoring, Kegiatan dan Riwayat latihan)"). Tes axe-nya (RED) gagal di kode main: `label-content-name-mismatch` pada logo header dan kartu Kegiatan. Rencana `plans/markdown/nama-aksesibel-kegiatan.md`. Permintaan Fajar 14 Des ("Perbaiki tes Kegiatan")

## 2026-12-13

- test(e2e): tes baru di `transisi-halaman.spec.ts` (RED) untuk garis tipis saat pindah halaman dua kali dengan cepat: ketuk SIDAK lalu KETIK sebelum SIDAK selesai dimuat, garis tipis harus tetap tampil walaupun modul SIDAK tiba lebih dulu. Rencana `plans/markdown/garis-loading-pindah-cepat.md`. Permintaan Fajar 13 Des ("Buat PR")
- test(e2e): `motion-monitoring-kegiatan-riwayat.spec.ts` mengecek durasi garis tab Monitoring dan pil Riwayat latihan sebagai `0.28s` dengan properti `transform, width`; Chrome melaporkan satu durasi untuk dua properti, bukan `0.28s, 0.28s` seperti tertulis di tes (CI run 49129759856)
- feat(web): animasi Monitoring, Kegiatan dan Riwayat latihan tanpa library baru (mockup yang dilihat Fajar 13 Des, "Buat PR"). Monitoring: garis bawah tab bergeser ke tab terpilih (`TabsIndicator`), enam angka Ringkasan biaya dan tiga angka Pemakaian akun menghitung naik (`CountUp`, rupiah nol tetap "-"), baris Riwayat sesi, Biaya per pengguna dan Pemakaian per akun muncul berurutan. Kegiatan: kartu muncul berurutan lintas program dan muncul lagi saat tahun atau program berganti, foto memudar masuk setelah dimuat. Riwayat latihan KETIK, PDKT, Telefun dan Admin & Trainer: baris muncul berurutan, pil cakupan bergeser ke pilihan aktif. Kelas bersama `.motion-row` dan helper `rowMotion` (`components/motion/rowMotion.ts`). Semua mati dengan `prefers-reduced-motion: reduce`; aturan dicatat di `docs/design.md` §6
- test(e2e): spec hermetic `motion-monitoring-kegiatan-riwayat.spec.ts` (RED) untuk animasi Monitoring, Kegiatan dan Riwayat latihan: garis tab Monitoring bergeser ke tab terpilih, angka ringkasan Biaya AI dan Pemakaian akun menghitung naik, baris tabel muncul berurutan (40 ms, maks. 8), kartu Kegiatan muncul berurutan (50 ms) dan muncul lagi saat filter berganti, foto kartu memudar masuk setelah dimuat, pil cakupan Riwayat latihan bergeser, serta versi `prefers-reduced-motion: reduce`. Rencana `plans/markdown/animasi-monitoring-kegiatan-riwayat.md`. Job CI `web-e2e-hermetic` mendapat step baru yang menjalankan spec ini bersama `monitoring-biaya.spec.ts` dan `practice-staff-history.spec.ts` (semua `/api` di-mock, tanpa backend atau secret). Permintaan Fajar 13 Des ("Buat PR")
- feat(web): animasi Dashboard dan Heatmap SIDAK tanpa library baru (mockup yang dipilih Fajar 13 Des, "Buat PR"). Dashboard: empat angka KPI menghitung naik (`KpiCard` kini menerima angka + `format`, persen diformat di `routes/sidak/dashboard.tsx`), total "Pola temuan mingguan" menghitung naik, batang per hari tumbuh dari bawah berurutan (`.sidak-weekday-col` memegang tinggi, `.sidak-weekday-fill` yang diskalakan, jadi angka di atas batang tidak ikut ditarik) dan tingginya berpindah pelan saat data berganti, batang Parameter teratas tumbuh setelah terlihat. Heatmap (halaman dan tab detail agen): kotak kalender muncul per kolom minggu (`--col`, 6 ms per kolom), Total temuan dan Hari dengan temuan menghitung naik, cincin tanggal terpilih muncul pelan, keterangan tanggal memudar masuk, batang Per hari tumbuh setelah terlihat. `useSeenOnce` dipindah ke `hooks/useSeenOnce.ts` dan dipakai ulang Beranda. Semua mati dengan `prefers-reduced-motion: reduce`; aturan dicatat di `docs/design.md` §6
- test(e2e): spec hermetic `motion-dashboard-heatmap.spec.ts` (RED) untuk animasi Dashboard dan Heatmap SIDAK: angka KPI dan total heatmap menghitung naik, batang per hari tumbuh dari bawah berurutan, batang parameter dan batang "Per hari" tumbuh setelah terlihat, kotak kalender muncul per kolom, tanggal terpilih diberi cincin dan keterangannya muncul pelan, serta versi `prefers-reduced-motion: reduce`. Rencana `plans/markdown/animasi-dashboard-heatmap.md`. Job CI `web-e2e-hermetic` mendapat step baru yang menjalankan spec ini bersama `sidak-dashboard-insights-charts.spec.ts` dan `sidak-heatmap-time.spec.ts` (semua `/api` di-mock, tanpa backend atau secret). Permintaan Fajar 13 Des ("Buat PR")
- test(e2e): tiga tes browser yang kadang gagal sendiri kini stabil, tanpa melonggarkan yang dicek. `home-staff.spec.ts` (Beranda HP, baris Perlu perhatian) mengukur kotak setelah animasi masuk selesai lewat helper baru `settleFiniteAnimations`: selama baris masih naik 8px, `boundingBox` meleset sepersekian piksel (tercatat 63.99997 untuk batas 64 dan 43.99997 untuk batas 44). `transisi-halaman.spec.ts` (garis tipis saat halaman baru dimuat, dan penanda menu samping desktop) menunggu halaman awal selesai dimuat sebelum pindah halaman (`expectPageShown`): catatan diagnosis di CI menunjukkan isi Beranda yang baru tiba setelah klik SIDAK dikira isi halaman baru, sehingga garis tipis hilang sebelum sempat dicek. Permintaan Fajar 13 Des ("Buat PR perbaikan tes")
- test(e2e): tes "tim agen tidak diketahui" di `sidak-agent-detail-matrix.spec.ts` memeriksa bahwa semua permintaan ranking memakai folder ALL, bukan jumlahnya: React StrictMode di dev mengirim permintaan yang sama dua kali (CI run 49104215124)
- feat(web): matriks detail agen pindah ke tab sendiri `Matriks` (setelah Tren, hanya staf, dengan pemilih rentang bulan sendiri), hanya membandingkan agen di tim agen sekarang (folder `combinedTeam` quickview, semua batch) sehingga agen yang sudah pindah tim tidak ikut, dan label status `Mendekati target` diganti `Sedikit di bawah target` di web, filter daftar agen, dan slide (`Di bawah`), karena skor mulai dari 100 tiap bulan (masukan Fajar 13 Des). Ringkasan tidak lagi memuat matriks; ranking baru diminta saat tab dibuka. Spec e2e yang memakai label lama dan jumlah tab ikut diperbarui
- feat(web): tanda simpan berhasil di Input temuan SIDAK (mockup "Simpan" yang disetujui Fajar 13 Des). Pesan berhasil `StatePanel` memakai centang hijau yang muncul dan tergambar (0.25s + 0.3s), panel masuk 0.2s dan memudar keluar 0.2s (`data-leaving`) sebelum dilepas. Blok tiket yang baru disimpan atau diubah disorot hijau tipis 1.8s (`data-just-saved` di `TemuanGroupCard`, diisi dari `useTemuanForm` dan `useTemuanEdit` lewat `markSaved`). Dengan `prefers-reduced-motion: reduce` centang langsung tampil tanpa gerak dan pesan hilang tanpa memudar. Aturan dicatat di `docs/design.md` §6
- test(e2e): spec hermetic `tanda-simpan.spec.ts` (RED) untuk tanda simpan berhasil di Input temuan SIDAK: pesan berhasil memakai centang hijau yang tergambar dan masuk pelan, blok tiket yang baru disimpan atau diubah disorot sebentar, pesan memudar keluar sebelum dilepas, dan versi `prefers-reduced-motion: reduce`. Rencana `plans/markdown/tanda-simpan.md`. Job CI `web-e2e-hermetic` mendapat step baru yang menjalankan spec ini bersama `sidak-input-layout.spec.ts` dan `sidak-temuan-dates.spec.ts` (semua `/api` di-mock, tanpa backend atau secret). Permintaan Fajar 13 Des ("oke" untuk PR)
- fix(web): penanda menu samping desktop tampil. CI run 49100179754 tinggal gagal 2 tes (`transisi-halaman.spec.ts`: desktop memudar masuk dan desktop reduced motion), penanda tetap `hidden`. Sebab: efek `SidebarActiveIndicator` membaca ref `nav` milik Sidebar, padahal saat StrictMode memasang ulang efek, ref induk belum terpasang lagi sehingga efek berhenti dan tidak pernah jalan lagi. Kini `nav` diambil dari induk elemen penanda sendiri; prop `navRef` dihapus. `docs/design.md` §6 menyebut animasi menunggu isi baru tampil dan kerangka lewat `defaultPendingComponent`.
- fix(web): transisi antar halaman lulus di browser. CI run 49098858777 menunjukkan 5 tes `transisi-halaman.spec.ts` gagal: `useLocation` sudah berganti begitu navigasi dimulai, jadi `PageEnter` memakai isi lama (atau isi kosong saat `/sidak` dialihkan) dan langsung memberi sinyal tampil sehingga garis tipis tidak pernah muncul; Suspense bawaan router di `<Outlet />` akar (tanpa `defaultPendingComponent`) menelan fallback sehingga kerangka tidak pernah terlihat; dan penanda menu samping tidak diukur ulang saat item menu baru dipasang setelah profil dimuat. Perbaikan: `PageEnter` menunggu isi baru benar-benar tampil (elemen teratas baru tanpa kerangka, atau router selesai dan isinya terlihat) lewat MutationObserver di `#konten-halaman`, baru beranimasi dan memberi sinyal; `PageLoadBar` hanya hilang lewat sinyal itu (plus batas aman 15 dtk); router memakai `defaultPendingComponent: RoutePending` (kerangka di shell, pemuat lama di halaman publik); `SidebarActiveIndicator` juga mengamati `childList` dan grup menu yang baru muncul.
- fix(telefun): antrean skor tanpa batas (`fetchPendingJobs`) mengurutkan `scoring_next_attempt_at` dengan NULLS FIRST, sehingga baris yang tidak punya tanggal jadwal mengisi jendela `LIMIT` di depan pekerjaan yang sudah lewat jatuh tempo. Terbukti dengan dua baris sisa tanpa jadwal yang disuntik manual ke database uji (sumber baris sisa nyata di produksi belum terbukti; tidak ada tes unit yang menjaga urutan): tes `failed captures ahead of a due job cannot starve the unscoped production queue` gagal (`global queue must return the due control`), dan lulus lagi setelah urutan diganti NULLS LAST. Urutan sekarang NULLS LAST lalu `created_at` menaik supaya sama-sama due diproses berurutan. Baris tanpa jadwal tetap eligible, hanya tidak boleh mendahului yang sudah dijadwalkan
- feat(web): transisi antar halaman tanpa library baru (mockup "Transisi" yang dipilih Fajar 13 Des). Isi halaman baru memudar masuk 0.18s saat path berganti di HP dan desktop (`PageEnter` di `components/layout/PageTransition.tsx`, `Element.animate` pada elemen teratas halaman, tanpa me-mount ulang atau pembungkus tambahan; ganti query saja tidak dianimasikan). Garis tipis `.page-load-bar` tampil di bawah header setelah 0.15s selama halaman baru dimuat, kerangka `PageSkeleton` menggantikan ikon berputar sebagai fallback Suspense shell. Tab bawah HP memakai satu pil penanda yang bergeser ke tab aktif (0.28s `--ease-sheet`), ikon tab tidak lagi punya latar sendiri. Menu samping desktop memakai satu kotak penanda yang bergeser ke item aktif (`SidebarActiveIndicator`, permintaan Fajar 13 Des "Buatkan"). Job CI `web-e2e-hermetic` tidak lagi menjalankan `mobile-shell.spec.ts`: satu tesnya sudah gagal di kode main (cek `aria-expanded` tombol Menu saat dialog modal terbuka), dicatat di rencana. Dengan `prefers-reduced-motion: reduce` tidak ada gerak. Aturan dicatat di `docs/design.md` §6
- test(e2e): tes `[loop-exit] sticky corner and identity stay opaque in dark mode` (dan versi light) memberi `toBeVisible` matriks kalender timeout 30 dtk, bukan 5 dtk bawaan. Penyebab gagal acak terbukti: memuat modul rute lewat dev server Vite (ratusan request modul, chunk jadwal-shifting baru tiba setelah >10 dtk) melewati 5 dtk saat CPU padat (40 run dengan trace: 26 gagal, semua timeout `toBeVisible` dengan halaman masih "Memuat kalender jadwal", API bulan 200 di run lulus maupun gagal; beban sama dengan timeout 30 dtk: 12 dari 12 lulus). Asersi lain tidak berubah

- test(e2e): spec hermetic `transisi-halaman.spec.ts` (RED) untuk transisi antar halaman: isi halaman memudar masuk 180 ms di HP dan desktop tanpa me-mount ulang halaman (animasi pada elemen teratas di `#konten-halaman`), satu penanda tab bawah yang bergeser ke tab aktif, garis tipis saat halaman baru masih dimuat, kerangka (bukan ikon berputar) saat halaman pertama dimuat, dan versi `prefers-reduced-motion: reduce`. Rencana `plans/markdown/transisi-halaman.md`. Job CI `web-e2e-hermetic` kini juga menjalankan spec ini, `mobile-shell.spec.ts`, dan `main-landmark.spec.ts` (shell yang sama; semua `/api` di-mock atau di-abort, tanpa backend atau secret). Permintaan Fajar 13 Des ("Buat PR")
- docs(db): dua migration leader dari #193 (`20261213160000`, `20261213161500`) diterapkan ke prod 2026-12-13 atas OK Fajar dan review Ram, tercatat di prod sebagai `20261213093207` dan `20261213093215` (nama file repo tidak diubah karena migration yang sudah diterapkan tidak boleh berubah; keduanya idempoten, jadi `db push` aman). Hasil di prod: tiga fungsi di `app_internal` dengan owner, ACL, dan search_path sama, dua policy tetap terikat, leader aktif membaca peserta dan temuan tanpa galat 42883, leader pending 0 baris, tiga fungsi tak lagi muncul di advisor.

- fix(db): batasi pemeriksaan cakupan ke leader aktif dan pindahkan tiga fungsi dari API publik ke app_internal.

- fix(db): pulihkan baca peserta dan temuan sesuai cakupan leader dengan mengarahkan tiga fungsi lama ke helper internal, tanpa mengubah hak akses atau policy.
- test(e2e): tes ketuk di `sidak-agent-detail-matrix.spec.ts` mengharapkan nama depan saja ("Dimas") di layar 375px, sesuai label ringkas matriks di bawah 520px; CI sebelumnya mengharapkan "Dimas P."
- feat(web): bagian `Posisi di matriks` di tab Ringkasan detail agen SIDAK (permintaan Fajar 13 Des), hanya untuk staf. Komponen baru `AgentMatrixPosition` memanggil `/sidak/ranking` (period=range, rentang bulan tab Tren, layanan dan tahun halaman, folder ALL) dan memakai `AgentQuadrantMatrix` dengan prop baru `focusAgentId`: titik agen ini paling atas, namanya selalu tampil, cincin + denyut 3 kali (`matrix-focus-pulse` di `index.css`, mati saat reduced motion), nama agen lain hanya saat hover/fokus, ketuk titik membuka kartu rincian. Ranking tidak berubah bila prop itu kosong. `docs/design.md` § Detail Agen ditambah aturannya
- ci(e2e): step `Hermetic browser E2E (detail agen, matriks)` tetap jalan walau step hermetic sebelumnya gagal (`if: ${{ !cancelled() }}`). Di run pertama PR ini, `home-staff.spec.ts` gagal (tinggi tautan Tinjau 43,99997 px, padahal 44 di main untuk commit dasar yang sama) sehingga spec matriks tidak sempat jalan dan RED-nya tidak terlihat
- test(e2e): spec hermetic `sidak-agent-detail-matrix.spec.ts` (RED) untuk bagian `Posisi di matriks` di tab Ringkasan detail agen (permintaan Fajar 13 Des): hanya nama agen yang dibuka tampil dengan titik berdenyut tiga kali dan cincin penanda, nama agen lain muncul saat titiknya disorot, difokus keyboard, atau diketuk (dengan kartu rinciannya), tanpa denyut saat `prefers-reduced-motion: reduce`, agen yang membuka profilnya sendiri tidak meminta `/sidak/ranking`, serta state tanpa audit dan gagal muat. Harness detail agen kini memock `GET /sidak/ranking`. Job CI `web-e2e-hermetic` menjalankan spec ini di step sendiri. Rencana `plans/markdown/sidak-matriks-detail-agen.md`
- feat(web): animasi Beranda dan Ranking tanpa library baru (PR #194, mockup yang disetujui Fajar 13 Des). Beranda: baris "Perlu perhatian" muncul berurutan, angka hitungan, total temuan, dan agen diaudit menghitung naik (`useCountUp`, `CountUp`), batang "Temuan per layanan" tumbuh saat pertama terlihat, baris dan pintasan mengecil saat ditekan di HP. Ranking: baris muncul berurutan, penanda tab Tabel/Matriks bergeser (`TabsIndicator` opt-in di `components/ui/tabs.tsx`), isi tab memudar masuk, titik matriks muncul berurutan, baris mengecil saat ditekan di HP. Semua mati dengan `prefers-reduced-motion: reduce`; aturan dicatat di `docs/design.md` §6
- test(e2e): spec hermetic `motion-beranda-ranking.spec.ts` (RED) untuk animasi Beranda dan Ranking di layar HP, dengan versi `prefers-reduced-motion: reduce`, rencana `plans/markdown/animasi-beranda-ranking.md`, dan job CI baru `web-e2e-hermetic` yang memasang Chrome lalu menjalankan spec ini bersama `home-staff.spec.ts` dan `sidak-ranking.spec.ts` (semua `/api` di-mock, tanpa backend atau secret). Job CI ini tambahan, bukan perubahan cek yang sudah ada; browser tidak bisa dipasang di sandbox pengerjaan, jadi RED dan GREEN dibuktikan di CI. Permintaan Fajar 13 Des ("Buat PR-nya")
- ci(e2e): job migrations kini juga menjalankan 4 guard akses real-backend (`merged-permissive-policies`, `activity-logs-lockdown`, `qa-dashboard-summary-lockdown`, `sidak-profiler-read-lockdown`) dan 2 spec browser real-backend (`monitoring-models-real-backend.spec.ts`, `monitoring-thinking-levels-real-backend.spec.ts`) di stack hasil replay (usulan A5 tindak lanjut PR #186, pilihan Fajar 13 Des "Keduanya"). Langkah baru: muat `supabase/seeds/005_qa_indicators.sql` ke stack sekali pakai (dua guard lockdown menulis `qa_temuan` yang menunjuk indikator call dari seed itu, sedangkan `supabase init --force` hanya memuat `./seed.sql`), pasang Chrome stable, lalu jalankan spec browser dengan dev server Vite :3005 dan env port mati. Hanya workflow CI
- test(e2e): data uji RLS kini dicek terhadap katalog stack hasil replay migration (usulan A3 tindak lanjut PR #186, pilihan Fajar 13 Des "Keduanya"). Spec baru `rls-fixture-catalog-api.spec.ts` (project `rls-fixture-catalog-real-backend`, ikut langkah guard di job migrations CI) membandingkan setiap entri `apps/api/src/__tests__/fixtures/rls-*-config.ts` dengan `pg_policies` dan grant tabel/kolom: tabel harus ada, entri `serviceRoleOnly()` tidak boleh terbuka untuk `authenticated`/`anon`, peran yang diizinkan harus punya grant, nama policy yang diharapkan harus ada, dan policy permissive yang bisa dijangkau klien harus tercatat. Cek ini menemukan 10 selisih di main, jadi data uji ikut dibetulkan (bagian dari tugas ini): SELECT `ketik_review_jobs`, `pdkt_history`, `pdkt_mailbox_items` ternyata dibuka untuk `authenticated` lewat grant kolom dan policy (bukan `serviceRoleOnly()` seperti di 85afa6b8), dan policy UPDATE/DELETE `leader_access_requests` serta `leader_access_request_groups` (admin/trainer) belum tercatat. Tanpa perubahan database atau kode aplikasi
- fix(db): akses klien ke `telefun_coaching_summary` dan `telefun_replay_annotations` ditutup seperti di prod (pilihan Fajar 13 Des): migration `20261213064947_telefun_coaching_annotations_lockdown.sql` menghapus policy klien, mencabut grant `anon`/`authenticated`, dan menyisakan `service_role`; rollback, guard E2E `telefun-coaching-annotations-lockdown-api.spec.ts`, data uji RLS `serviceRoleOnly()` untuk kedua tabel, dan rencana `plans/markdown/telefun-coaching-annotations-lockdown.md`. Diterapkan ke prod 2026-12-13 atas OK Fajar; nama file memakai versi yang dicatat prod.
- docs(db): migration `20261212073000_merge_permissive_policies` diterapkan ke prod 2026-12-13 atas OK Fajar; `plans/markdown/merge-permissive-policies.md` mencatat gladi resik pada replika katalog prod, hash sebelum/sesudah, advisor 98 → 0, uji peran, dan dua drift prod yang sudah ada sebelumnya (fungsi leader yang rusak, policy Telefun coaching/anotasi yang hilang).
- test(e2e): suite antrean skor Telefun membersihkan baris sisa milik akun E2E lain sebelum mulai (`purgeOrphanedScoringResidue` di `telefunScoringQueueApiHarness.ts`). Halaman antrean global dipakai bersama, dan spec yang prosesnya mati sebelum `afterAll` meninggalkan baris `telefun_history` dengan `scoring_next_attempt_at` NULL, sehingga dua baris sisa saja cukup mengisi halaman `LIMIT` dan tes `failed captures ahead of a due job cannot starve the unscoped production queue` gagal. Purge hanya berjalan bila `E2E_SUPABASE_WORKDIR` diset (stack sekali pakai) dan hanya menyasar akun Telefun `e2e-browser-*-telefun-*@local.test`, jadi stack lokal Fajar di `apps/api/.env.integration` tidak pernah disentuh; jumlah baris yang dibersihkan dicatat di log. Tanpa mengubah asersi dan tanpa mengubah prioritas antrean produksi (`playwright.api.config.ts`: `workers: 1`, `fullyParallel: false`, jadi project dalam satu invokasi berurutan)
- test(e2e): `FIXTURE_DATE` jadwal shifting sintetis mengikuti tanggal UTC saat tes, bukan 2026-09-28 yang keluar dari jendela tanggal API (maks. 366 hari) mulai 29 Agustus 2027; spec API dan akses jadwal shifting memakai `FIXTURE_DATE`, bukan tanggal tetap.
- test(api): fixture model RLS di `apps/api/src/__tests__/fixtures/rls-*-config.ts` memakai nama policy baru dari migration `20261212073000_merge_permissive_policies.sql` (temuan cek PR #186, permintaan Fajar 13 Des): `profiles_select`/`profiles_update`, `leader_access_requests_select`/`_insert`, `leader_access_request_groups_select`/`_insert`, dan `write_trainer_insert`/`_update`/`_delete` di sepuluh tabel SIDAK/Profiler yang digabung. Hanya nama; peran yang diizinkan dan ditolak tidak berubah. Fixture diubah karena nama policy itulah yang diganti tugas ini
- test(api): data uji RLS disamakan dengan pg_policies dan grant: SELECT `profiler_folders`/`profiler_peserta`/`qa_temuan` hanya admin/trainer, cache `qa_dashboard_*` dan `activity_logs` hanya backend, operasi tanpa policy atau grant di `ketik_history`, `ketik_review_jobs`, `pdkt_history`, `pdkt_mailbox_items`, `telefun_history` ditandai `serviceRoleOnly()`, `profiles` UPDATE hanya pemilik atau admin, dan SELECT coaching/anotasi Telefun juga untuk admin/trainer. Atas izin Fajar.
- test(e2e): `sidak-period-usage-api.spec.ts` menurunkan max_rows PostgREST ke 10 lewat `pgrst.db_max_rows` pada role `authenticator` selama spec berjalan (direset di `afterAll`), sehingga bukti bahwa RPC usage tidak terpotong max_rows dan daftar periode berhenti di 10 baris berjalan di stack lokal mana pun.
- test(e2e): `applyWfmStubEnv()` mengisi `WFM_SCHEDULE_MAX_DATE_OFFSET_DAYS` sampai `FIXTURE_DATE` (2026-09-28) + 31 hari, sehingga 16 tes access-schedule tidak lagi ditolak VALIDATION_ERROR; gagal dengan pesan jelas bila melewati batas API 366 hari.
- test(e2e): `monitoring-models-api-policy.spec.ts` membandingkan harga aktif, provider, dan pilihan Telefun dengan katalog model (termasuk cadangan OpenAI/ElevenLabs), dan daftar Telaah memuat Gemini 4 Neon.
- test(e2e): `qa-dashboard-summary-lockdown-api.spec.ts` menghitung policy permissive saja; policy restrictive `require_active_account` (20261211003400) hanya mempersempit akses.
- test(e2e): `sidak-period-usage-api.spec.ts` tidak lagi menuntut proyek Supabase kosong dengan max_rows 10: RPC usage dibandingkan dengan `count(*)` `qa_periods` dan periode fixture, daftar periode dengan hasil PostgREST untuk tabel yang sama.
- test(e2e): fixture SIDAK (`sidak-year-picker`, `sidak-staff-agent-months`, `sidak-parallel-paging`, `monitoring-models-api-provider-usage`) memakai tahun lampau tanpa periode QA (juga di tahun sebelumnya), sesuai batas tahun di pilihan tahun dan forecast yang hanya membaca periode selesai lintas tahun; `sidak-parallel-paging` memeriksa `series` yang dikirim tanpa snapshot.
- test(e2e): `ketik-assignment-api` dan `ketik-integrity-api` memakai `gemini-3.5-flash-lite`, bukan `gpt-5.4-mini` yang sudah keluar dari allowlist KETIK/PDKT; stub integrity menjawab di endpoint Gemini.
- test(e2e): `telefun-scoring-api.spec.ts` mereset kebijakan thinking lewat `deleteAiThinkingPolicy()`, bukan 8 DELETE HTTP per tes yang menghabiskan batas 200 permintaan/menit (429).
- test(e2e): `exposed-function-guard-api.spec.ts` mencari container PostgREST dari stack yang benar-benar dituju (label `com.supabase.cli.project` pada container yang mempublikasikan port API target), bukan nama tetap `supabase_rest_trainerssuperappvite`. Sebelumnya cek D5.2 dan D5.3–8 gagal di stack uji sekali-pakai (`E2E_SUPABASE_WORKDIR`), dan bisa membaca konfigurasi stack yang salah bila stack repo ikut hidup. Temuan cek PR #186
- test(api): bersih-bersih tes integrasi `pdkt-mailbox-rpc` menghapus user auth lewat `deleteAuthUser` (URL dan kunci dari `.env.integration`), bukan `fetch` ke `127.0.0.1:54321` dengan kunci service role yang ditulis langsung. Sebelumnya `afterAll` gagal (dan tidak menghapus user) bila stack uji tidak di port 54321, dan bisa mengenai stack lokal lain yang kebetulan ada di port itu. Temuan cek PR #186
- test(api): tes integrasi `leader-access-scope-rpc` bisa jalan lagi (temuan cek PR #186, permintaan Fajar 13 Des). Seed `profiler_peserta` tidak mengisi `jabatan` (NOT NULL) dan memakai `batch_name` yang tidak ada di `profiler_folders` (FK), dan galat insert-nya diabaikan, jadi kedua tesnya selalu dilewati dengan "Cannot read properties of null". Seed kini membuat folder batch dengan nama unik per run, mengisi `jabatan`, dan melempar galat insert dengan nama tabelnya; folder ikut dihapus di `afterAll`. Yang diubah tesnya sendiri, karena tes itulah yang rusak

## 2026-12-12

- perf(db): gabungkan policy RLS permissive yang dobel (Supabase advisor 0006, 98 peringatan di 15 tabel) menjadi satu policy per tabel, peran, dan aksi lewat migration `20261212073000_merge_permissive_policies.sql`. Syarat akses tidak berubah: kondisi lama di-OR-kan persis seperti cara Postgres menggabungkan policy permissive; policy prod-only ikut digabung dan definisi lamanya disimpan di COMMENT agar rollback bisa memulihkannya. Fungsi SECURITY DEFINER (advisor 0028/0029) sengaja tidak dicabut izinnya sesuai kontrak crash-mitigation. E2E baru `merged-permissive-policies-api.spec.ts` (cek katalog gagal di main, matriks akses lulus sebelum dan sesudah); cek nama policy di `sidak-profiler-read-lockdown-api.spec.ts` dan `profiles-photo-function-lockdown-api.spec.ts` disesuaikan karena nama policy itulah yang diganti tugas ini. Rencana `plans/markdown/merge-permissive-policies.md`
- fix(web): perbaikan temuan review desain tampilan HP PR #178–#185 (dokumen "Review desain PR #178–#185", permintaan Fajar 12 Des). Desktop (≥ 1024px) tidak berubah, tanpa perubahan API atau database. (1) Ranking di HP: seluruh baris agen bisa diketuk (lapisan `::after` pada tautan nama), bukan hanya nama. (2) Chip halaman SIDAK di Menu kini 44px (sebelumnya 40px). (3) Tab bawah, strip tab SIDAK, dan chip Menu tidak lagi menebalkan huruf saat aktif, jadi lebar tab tidak melompat; aktif ditandai pil/isi, warna, dan garis bawah. (4) Strip tab SIDAK memudar di tepi yang masih menyimpan tab dan berhenti rapi di awal tab (scroll-snap). (5) Menu dan lembar filter bergerak dengan token easing baru `--ease-sheet` (`cubic-bezier(0.32, 0.72, 0, 1)`, 0,32 detik). (6) Kontrol sentuh HP (tab bawah, kotak modul, chip, tombol filter) mengecil ke `scale(0.97)` saat ditekan dan tanpa sorotan biru bawaan; mati bila reduced motion. (7) Meta viewport memakai `viewport-fit=cover` sehingga safe area di tab bawah, Menu, dan lembar filter benar-benar terisi. (8) Strip angka detail agen: angka besar Forecast kini statusnya (Membaik/Memburuk/Stabil, "—" bila data belum cukup), "3 bln ke depan" pindah ke teks kecil. (9) Tombol lembar filter "Tampilkan hasil" jadi "Selesai" karena filter sudah berlaku saat diubah. (10) Satu batas HP < 1024px: Ranking (sebelumnya < 768px) dan Beranda (sebelumnya ≤ 560px) ikut batas ini. Minor: `rounded-[10px]` diganti `rounded-lg`; latar lembar filter memakai token baru `--scrim` (terang dan gelap) bukan `bg-black/45`; penanda singkat Ranking ditulis "Prioritas +1"/"Prioritas −1"/"Baru" bukan ▲/▼, dan tidak tampil bila belum ada periode pembanding; tombol Menu di tab bawah punya `aria-expanded`. `docs/design.md`: `transition: all` diganti aturan transisi per properti, ditambah token easing, umpan balik tekan, satu batas HP, baris diketuk utuh, dan viewport-fit. E2E: `mobile-shell.spec.ts` (3 kasus baru), `sidak-ranking.spec.ts` (ketuk baris, kasus 768px baru, teks penanda), `mobile-filter-sheet.spec.ts` (label "Selesai" dan easing), `sidak-agent-detail-layout.spec.ts` (nilai Forecast) disesuaikan karena tampilan itulah yang diubah tugas ini
- docs(deploy): dua catatan tambahan label Caddy manual di `docs/deployment.md` (permintaan Fajar 12 Des "Oke"): "Reset To Defaults" atau kembali ke "Managed by Coolify" menghapus enam label health/retry sehingga 502 sesaat muncul lagi saat deploy, dan selama mode manual pengaturan Authentication tidak bisa diubah dari form Coolify. Hanya dokumen
- docs(deploy): catatan Caddy untuk rolling update Coolify (permintaan Fajar 12 Des "Siapkan PR-nya"). `docs/deployment.md`: kalimat lama "health 503 membuat proxy berhenti mengirim lalu lintas" dibetulkan (di Caddy itu baru berlaku dengan label `health_uri`); ditambah enam label Caddy wajib (`lb_try_duration`, `lb_try_interval`, `fail_duration`, `health_uri`, `health_interval`, `health_timeout`) dengan mode label "Managed manually", catatan bahwa label harus diubah sendiri kalau domain berganti, Rolling update drain time 10 detik, Coolify melewati jeda saat label diubah, dan cara cek `Caddyfile.autosave` serta `access.log`. Hanya dokumen
- feat(deploy): siap rolling update Coolify tanpa jeda (permintaan Fajar 12 Des "Siapkan rolling update"). Setelah SIGTERM, health check menjawab 503 (`{"status":"draining"}`) dan service tetap melayani selama `SHUTDOWN_DRAIN_DELAY_MS`, supaya proxy pindah ke container baru sebelum yang lama berhenti: API (`/api/health`, status `lib/drain-state.ts`, jeda di `api-runtime.ts`), web (`serve-static.mjs`: rute baru `GET /health` dan penanganan SIGTERM, sebelumnya Node sebagai PID 1 mengabaikan SIGTERM sampai dimatikan paksa), dan Telefun (`rolling-drain.ts`: panggilan yang berjalan ditunggu sampai `TELEFUN_DRAIN_TIMEOUT_MS`, panggilan yang masih datang selama jeda diterima, sisanya ditutup 1001 seperti sebelumnya). Bawaan 0 = perilaku lama. `HEALTHCHECK` ditambahkan di `Dockerfile.render` dan `Dockerfile.web` sebagai cadangan; templat `deploy/coolify/*.env.example` dan `docs/deployment.md` (pengaturan Coolify, aturan migration yang cocok untuk kode lama) diperbarui. E2E baru `service-rolling-drain-api.spec.ts` (project `service-rolling-drain`, masuk daftar CI; 4 kasus, gagal di main)
- feat(web): redesign tampilan HP tahap 4 (terakhir): Beranda dirapikan di HP (≤ 560px). Dua tombol aksi (mis. Input temuan + Rencana TNA) kini sebaris dan sama lebar, bukan ditumpuk; "N hal menunggu Anda" sebaris dengan judul Perlu perhatian; tiap baris Perlu perhatian jadi ringkas (angka, judul, keterangan, panah) dan seluruh baris bisa diketuk (tautan tindakan tetap bernama "Tinjau: …" untuk pembaca layar). Daftar agen terjauh dipotong satu baris. Layar latihan KETIK, Telefun, dan ruang kerja PDKT sudah tampil layar penuh tanpa tab bawah sejak sebelumnya, jadi tidak diubah. E2E HP di `home-staff.spec.ts` diganti mengikuti mockup yang disetujui (sebelumnya mengunci tombol selebar layar dan tombol tindakan di bawah teks).
- feat(web): redesign tampilan HP tahap 3: Ranking dan detail agen ringkas di HP. Ranking (< 768px): satu baris per agen setinggi ±60px berisi peringkat, foto/inisial, nama, perubahan posisi singkat (▲1/▼2/Tetap), jumlah kritikal, tim · batch, serta kolom Temuan dan Skor yang kini tampil juga di HP. Detail agen (< 1024px): foto 80px (sebelumnya 120px), tombol Input audit / Unduh laporan / Muat ulang jadi tombol ikon 44px sebaris dengan tombol kembali dan pemilih agen, dan strip tiga angka baru (`AgentStatStrip`: skor bulan terakhir, peringkat tim gabungan, forecast 3 bulan) di atas tab. Ikut diperbaiki: pemilih Tahun/Layanan dan kolom cari di layar sentuh kini benar-benar 44px (`h-11` = 38,5px karena font dasar 14px), dan strip halaman SIDAK diberi `data-scroll-x` supaya dikenali sebagai strip geser. E2E `sidak-ranking.spec.ts` dan `sidak-agent-detail-layout.spec.ts` (tes HP) diperbarui mengikuti mockup yang disetujui: batas foto ≥90px diganti 72–84px.
- feat(web): redesign tampilan HP tahap 2: filter SIDAK tidak lagi ditumpuk selebar layar di HP. Komponen baru `FilterSheet` (`components/ui/filter-sheet.tsx`): di < 1024px satu tombol berisi cakupan aktif (mis. "Call · Tim Call · Jan–Jun 2026", ditambah "proyeksi N bulan" di Forecast) membuka lembar "Filter" dari bawah layar berisi kontrol yang sama dan tombol "Tampilkan hasil"; di desktop kontrol tetap sebaris. Dipakai Dashboard dan Forecast (lewat `DashboardFilters`), Ranking, dan Heatmap. Indikator utama Dashboard kini terlihat di layar pertama HP. Tanpa perubahan API. E2E baru `mobile-filter-sheet.spec.ts` (kasus HP gagal di main); `sidak-forecast.spec.ts` disesuaikan: di HP kontrol 44px diperiksa pada tombol cakupan dan di dalam lembar (kontrol itulah yang dipindah tugas ini), dan dua kasus tab agen menunggu kotak tab terbaca setelah ubah ukuran (sebelumnya balapan `boundingBox()` dengan render ulang, kini juga terpicu filter)
- feat(web): redesign tampilan HP tahap 1 (mockup "Redesign tampilan mobile" disetujui Fajar 12 Des). Tab bawah setinggi 64px dengan pil di belakang ikon tab aktif dan `aria-current`; "Lainnya" diganti "Menu". Drawer bawah diganti Menu layar penuh (`MobileDrawer.tsx`): cari halaman (termasuk sub-halaman SIDAK dan Administrasi), baris akun ke Pengaturan akun, kisi modul 2 kolom, chip halaman SIDAK, Administrasi dengan lencana, pilihan tema Terang/Gelap, Keluar. Ikon menu di kiri header HP dihapus; avatar di kanan membuka Menu. Halaman SIDAK punya strip tab sub-halaman yang bisa digeser di HP (`SidakMobileTabs.tsx`). Semua isi tetap dari `buildNavModel`, tanpa perubahan API atau akses. E2E baru `mobile-shell.spec.ts` (4 kasus, gagal di main); spec lama yang menyebut tombol "Lainnya", isi drawer lama, atau tombol "Menu" tanpa `exact` disesuaikan (`authenticated-shell`, `shell-focus`, `sidebar-nav-state`, `tna-flow`) karena kerangka itulah yang diganti tugas ini; `sidak-heatmap` kini menggulir kalender ke layar sebelum memeriksa hari karena header HP lebih tinggi. Rencana `plans/markdown/mobile-redesign.md`
- refactor(ui): tahap 3 audit tampilan selesai. Komponen dasar `components/ui` (20 file: tombol, input, tab, dialog, tabel, paginasi, dll.) memakai token ukuran huruf; hover paginasi memakai `bg-foreground/5` supaya terlihat di atas kartu terang dan gelap. Kelas lama `.text-page-title`/`.text-section-title`/`.text-card-title` dihapus dari `index.css` (tidak dipakai). Penjaga baru di `eslint.config.mjs` (bagian dari tugas ini): `design/no-legacy-text-size` menolak `text-xs/sm/base/lg/2xl/3xl` dan `design/no-raw-palette-color` menolak warna palet Tailwind mentah di `apps/web/src`; berkas lama yang sengaja masih memakai warna palet (slide KTP, warna identitas modul/tim/kategori, isian pekat di bawah teks putih) didaftar di `ignores`. `docs/design.md` diperbarui
- refactor(web): tahap 3 audit tampilan (halaman umum: Akun, login/callback, menunggu persetujuan, reset password, kerangka aplikasi, menu bawah HP, LeaderAccessGate, pengaturan): 51 ukuran huruf dan 42 warna ke token, 11 file. Warna identitas modul (`app-config.ts`) dan warna kategori nilai (`scoring.ts`) sengaja dibiarkan
- refactor(sidak): tahap 3 audit tampilan (SIDAK, bagian 2): 383 kelas ukuran huruf diganti token dan 109 warna Tailwind mentah (rose, amber, emerald, orange, blue) diganti token `destructive-text`/`warning`/`success`/`info`, 57 file. Skrip pemetaan kini membiarkan isian pekat di bawah teks putih, `bg-white/N` di atas latar gelap, dan varian `dark:` yang pasangannya belum ditokenkan; berkas ekspor/slide/PDF/PPTX SIDAK tidak disentuh
- refactor(simulasi): tahap 3 audit tampilan (KETIK, PDKT, Telefun, latihan, komponen simulasi): 480 kelas ukuran huruf diganti token dan 95 warna Tailwind mentah (slate, amber, emerald, sky) diganti token `fg2`/`muted-foreground`/`warning`/`success`/`info`, 75 file. Isian warna pekat di bawah teks putih (lencana amber, gelembung chat agen hijau) dan efek hover putih di atas latar gelap dibiarkan memakai warna asli supaya tetap terbaca di mode gelap; kartu penilaian hold Telefun memakai latar `bg-card/60` dan rona 5% supaya tidak putih di mode gelap
- refactor(profiler): tahap 3 audit tampilan (KTP): 178 kelas ukuran huruf (termasuk rem acak seperti `text-[0.93rem]`) diganti token, 28 file. Berkas slide, PDF, dan PPTX tidak disentuh supaya hasil unduhan tidak berubah; warna per tim di `profilerFormatters.ts` juga dibiarkan karena itu warna identitas tim, bukan warna status
- refactor(dashboard): tahap 3 audit tampilan (Admin + Beranda: Pengguna, Akses, Batas latihan, Aktivitas, Kegiatan, detail pengguna): 158 kelas ukuran huruf rem diganti token, 23 file; `text-xl` (2) dibiarkan
- refactor(tna): tahap 3 audit tampilan (TNA + EFEK): ukuran huruf lama (text-xs/sm/base/lg/2xl/3xl dan rem acak) diganti token design system (caption/label/body/h3/h2/h1), 19 file, 179 kelas.
- refactor(monitoring): tahap 3 audit tampilan (Monitoring): 118 kelas ukuran huruf rem diganti token (`text-xs`→`text-caption` 12px, `text-sm`→`text-label` 13px, +0,75px dari 12,25px; `text-base`→`text-body`, `text-lg`→`text-h3`, `text-2xl`→`text-h2`, `text-3xl`→`text-h1`) dan warna amber Tailwind diganti token `--warning` (varian `dark:` dihapus karena token sudah punya warna gelap). Diubah dengan skrip pemetaan yang sama untuk semua modul; `text-xl` (3) dibiarkan karena tidak ada token 17,5px
- feat(web): tahap 2 audit tampilan, judul halaman dan pesan galat seragam (mockup "Mockup judul dan pesan galat seragam" disetujui Fajar 12 Des). Komponen baru `PageHeader` (`components/ui/page-header.tsx`: judul `h1` 22px di HP / 28px mulai 640px Outfit 800, titik warna modul + nama, deskripsi, baris info, aksi 44px di HP) dipakai `SidakPageHeader` (semua halaman SIDAK), `Surface` TNA/EFEK, `ManagementShell` (Admin), Monitoring, dan Akun (label kapital "AKUN" dihapus); halaman dengan kepala sendiri (Riwayat KETIK/PDKT/Telefun/staf, detail pengguna, Biaya per pengguna, detail sesi, KTP, KTP saya, LeaderAccessGate) memakai `pageTitleClass` yang sama. `StatePanel` (`components/ui/state-panel.tsx`: kartu bergaris tanpa latar warna, titik status + kalimat, kosong bergaris putus) menggantikan kedua `QaStatePanel` (dihapus) di 26 file, kartu galat dan kosong Dashboard SIDAK, dan galat TNA (judul "Data TNA belum bisa dimuat" + pesan); `InlineAlert` untuk galat aksi di Monitoring. Komponen `SystemPage` untuk 404 dan 403 (kode abu, tombol utama hitam, bukan ungu); Menunggu persetujuan dan Reset password memakai token sehingga punya mode gelap. E2E baru `ui-seragam-fase2.spec.ts` (10 dari 12 gagal di main); teks di `sidak-first-visit.spec.ts` dan tes unit `sidak-filter-pairing` disesuaikan karena kartu Dashboard SIDAK itulah yang diganti; `docs/design.md` diperbarui
- fix(web): tahap 1 audit tampilan web vs design system v2 (permintaan Fajar 12 Des), tanpa mengubah tata letak. (1) Teks merah di kotak galat lolos kontras WCAG AA: varian `destructive` di `Alert`, kedua `QaStatePanel`, dan semua `text-destructive` di teks (66 file) kini memakai token `text-destructive-text` (#be123c), bukan warna isi tombol hapus. (2) Galat jaringan tidak lagi tampil "Failed to fetch": `rpcFetch` dan `fetchApi` memakai `fetchOrNetworkError` (`src/lib/api/network-error.ts`) yang menulis "Server tidak bisa dihubungi. Periksa koneksi Anda, lalu coba lagi." (`AbortError` tetap diteruskan); berlaku di TNA, Monitoring, Parameter QA, dan modul lain. (3) `alert()`/`confirm()` bawaan browser diganti: gagal tambah tahun/folder/ganti nama KTP tampil di dialognya (`role="alert"`), hapus tim memakai `ConfirmDialog`, gagal ekspor PDF/PPTX KTP memakai toast, logout semua perangkat di Akun memakai `ConfirmDialog`. (4) Tab Monitoring tidak lagi menimpa `id` panel Base UI, jadi `aria-controls` menunjuk panel yang ada. (5) Tabel Harga & kurs tidak lagi membuat halaman bergeser di HP (label `sr-only` lolos dari wadah gulir; wadah kini `relative`). (6) Teks 10–11px di Monitoring › Model, sumbu grafik EFEK, dan lencana menu bawah HP jadi 12px. Juga: kerangka aplikasi memakai `h-dvh` (bilah alamat Safari iPhone tidak menutup bawah layar) dan `index.html` punya `meta theme-color` terang/gelap. E2E baru `ui-audit-fase1.spec.ts`; selektor `p.text-destructive` di `monitoring.spec.ts` dan tes unit `account-logout-all-sessions` disesuaikan karena kelas dan dialog itulah yang diganti tugas ini; `docs/design.md` diperbarui. Laporan audit: https://claude.ai/artifact/GTJjchoxhoNvXxa7bym7hk
- feat(sidak): nama kuadran matriks agen diganti sesuai pilihan Fajar supaya langsung dipahami agen dan manajemen: "Banyak salah kecil" (skor memenuhi garis, temuan banyak) menjadi "Kurangi Temuan" dan "Sedikit tapi berat" (skor di bawah garis, temuan sedikit) menjadi "Tingkatkan Skor". Berlaku di tab Matriks Ranking SIDAK dan unduhan PowerPoint/PDF (satu sumber `QUADRANT_TITLES`). E2E `sidak-ranking-matrix.spec.ts` memakai nama baru dan memeriksa keduanya di slide; `docs/design.md` dan rencana `plans/markdown/sidak-matriks-agen.md` diperbarui

## 2026-12-11

- feat(sidak): tab Tren detail agen: tombol filter seri diganti dropdown `Tampilkan` (bawaan Total temuan, lalu Total + semua parameter dan tiap parameter) dan dropdown baru `Garis pembanding` (rata-rata tim bawaan / layanan / tanpa) yang digambar sebagai garis putus-putus datar lewat prop baru `averageLine` di `ParamTrendChart` (nilai dari `comparisonTable` dibagi jumlah bulan, tanpa perubahan API). Sisa tab mengikuti design system v2: grafik tanpa kotak bersarang, bagian dipisah garis, judul `text-h3`, angka `tabular-nums`, baris belang, Arah memakai titik + kata; tabel Perbandingan temuan tanpa kartu bersarang, header satu baris dalam wilayah gulir yang bisa difokus (tidak lagi "Kesesuaia n" di HP), kalimat arti persen, header "Rata-rata layanan"/"% vs layanan". E2E `sidak-agent-detail-tabs.spec.ts` diubah dan ditambah; tes `agent-comparison-table.test.tsx` diubah karena tata letak tabel itulah yang diganti; rencana `plans/markdown/sidak-agent-trend-dropdown.md`
- feat(sidak): Ranking SIDAK bisa diunduh sebagai PowerPoint dan PDF landscape, bukan hanya Excel (permintaan Fajar). Tombol `Unduh Excel` diganti menu `Unduh` (Excel / PowerPoint / PDF); PowerPoint dan PDF membuka pop up "Isi file": `Hanya matriks` (bawaan) atau `Matriks dan tabel ranking` (14 agen per slide tabel), dengan jumlah slide. Slide matriks mengikuti pilihan tab Matriks (parameter, hitung, ukuran kotak, garis tengah) dan selalu memaksa semua nama tampil di grafik; daftar nama lengkap per kuadran ada di kanan grafik, atau di slide "Nama agen per kuadran" berikutnya bila tidak muat, jadi tidak ada nama yang terpotong. File dibuat di browser lewat `SlideCanvas` yang sama dengan slide laporan agen (`makePptxCanvas`/`makePdfCanvas` kini diekspor); pptxgenjs dan jsPDF dimuat hanya saat mengunduh. Tab Matriks mendapat kembali pilihan `Tampilkan semua nama` dari mockup yang terlewat di PR #174; pengaturan matriks kini disimpan di halaman supaya ikut ke file. File baru `RankingDownloadMenu.tsx`, `utils/rankingSlides.ts`; tanpa perubahan API atau database. E2E: tiga kasus baru di `sidak-ranking-matrix.spec.ts`; kasus Excel di `sidak-ranking.spec.ts` diubah (klik `Unduh` lalu `Excel`) karena tombol itulah yang diganti tugas ini; `docs/design.md` dan rencana `plans/markdown/sidak-matriks-agen.md` diperbarui
- feat(sidak): Ranking SIDAK punya tab baru `Matriks` (mockup "Matriks agen SIDAK" disetujui Fajar): titik per agen di layanan dan filter yang sedang dibuka, mendatar skor QA dan tegak jumlah temuan, dibagi empat kuadran sama besar (Prioritas coaching, Banyak salah kecil, Sedikit tapi berat, Pertahankan). Bisa pilih satu parameter, hitung per sesi audit, skala asli, garis median, dan cari agen; klik titik membuka rincian dan tautan ke detail agen; daftar nama per kuadran di bawah grafik. API `GET /sidak/ranking` kini mengirim `sessions` dan `parameterFindings` per agen (dihitung di loop `getDashboardData` yang sudah ada, tanpa query baru) dan `parameters` (parameter yang punya temuan, terbanyak dulu); field opsional, tanpa migrasi. Komponen baru `AgentQuadrantMatrix.tsx` + `agent-quadrant.ts`; E2E baru `sidak-ranking-matrix.spec.ts` dan `sidak-ranking-matrix-api.spec.ts` (project `sidak-ranking-matrix-stub`, masuk daftar CI); `docs/design.md` diperbarui; rencana `plans/markdown/sidak-matriks-agen.md`
- feat(monitoring): tab baru Monitoring > Pemakaian akun (`/monitoring/pemakaian`, admin dan trainer) untuk melihat akun mana yang membuat egress Supabase naik: per akun jumlah permintaan, data yang dibaca API dari Supabase (MB), menu terbanyak, dan terakhir aktif, terbesar dulu, untuk 7/30/90 hari; pekerjaan tanpa akun tampil satu baris per server. Semua klien Supabase di API memakai `meteredFetch` (`apps/api/src/lib/usage-meter.ts`) dan `requestLogger` menghitung tiap permintaan untuk akunnya; ringkasan dikirim ke RPC `record_api_usage` setiap 5 menit dan saat server berhenti. Migrasi `20261211150000_api_usage_daily` (tabel ringkasan harian 90 hari, hanya `service_role`; RPC `record_api_usage` dan `get_api_usage_summary` masuk daftar service-role-only guard) dengan rollback. Rute `GET /v1/ai/monitoring/account-usage`, capability `monitoring.accountUsage.read`, baris baru di matriks akses. E2E baru `monitoring-account-usage-api.spec.ts` (project `monitoring-account-usage-stub`, masuk daftar CI); `docs/MONITORING_TOKEN_USAGE_BILLING.md` diperbarui; rencana `plans/markdown/account-usage-monitoring.md`
- fix(ai): panggilan GenerateContent ke Gemini 4 Neon dan Hydrogen kini mematikan tulis cache (`cacheControl: { mode: "OFF" }`), karena mulai 2027-01-12 Google menagih tulis cache Gemini 4 sebesar 1,25x harga input, sedangkan SuperApp tidak pernah mendapat baca cache (0 token cache di `ai_usage_logs` November–Desember 2026). Baca cache tetap diizinkan; model Gemini lain dan Telefun Live tidak berubah. Flag baru `disableCacheWrites` di registry model, helper `disablesGeminiCacheWrites`; field dikirim lewat `httpOptions.extraBody` karena `@google/genai` 2.30 belum punya `cacheControl`. E2E baru `gemini-cache-writes-api.spec.ts` (project `gemini-cache-writes-stub`, masuk daftar CI); `docs/MONITORING_TOKEN_USAGE_BILLING.md` diperbarui; rencana `plans/markdown/gemini-4-cache-writes.md`
- feat(sidak): halaman Parameter QA menampilkan porsi skor akhir, jumlah bobot, dan perubahan draft langsung di halaman (mockup "Parameter QA usulan desain" disetujui Fajar). Riwayat versi kini garis waktu di atas detail untuk desktop dan HP (kolom kiri dan Select Versi dihapus); kepala versi menyebut tanggal dibuat, versi asal, dan ringkasan "Dibanding v{n} yang berlaku"; bobot kategori jadi bilah Non-critical | Critical yang bisa digeser; daftar parameter jadi tabel Parameter · Bobot · Porsi skor · N/A · Ambang dengan baris jumlah per kategori (peringatan bila bukan 100%), tanda Baru/Diubah/Dihapus di draft, dan bobot yang bisa diketik langsung (memakai endpoint edit parameter yang sama). Dialog tambah/edit memberi perkiraan porsi skor dan Urutan pindah ke bawah. Porsi skor dihitung di browser dengan rumus `scoreSession`; tanpa perubahan API atau database. Hook muat parameter versi kini dipakai bersama dialog Publish. E2E `sidak-settings.spec.ts`: kasus baru 2a–2d, kasus 1a, 1f, 1g, 1i diubah karena tampilan itulah yang diubah; rencana `plans/markdown/sidak-parameter-qa-v2.md`
- feat(sidak): halaman detail agen mengikuti mockup "Detail agen SIDAK" yang disetujui Fajar dan design system v2. Sidebar profil tanpa ikon dengan foto bulat, peran · tim dan batch · masa kerja dalam satu paragraf (tidak lagi "Batch Batch"); "Posisi agen" (skor terbaru, peringkat, forecast, pelatihan) sebagai baris label–nilai di sidebar desktop dan di awal Ringkasan pada layar sempit; Tahun dan Layanan pindah ke baris tab, rentang bulan ke tab Tren, filter bulan dan cari ke tab Temuan; grafik skor per bulan netral dengan bulan terpilih penuh; bahan coaching, tiket pengurang, dan akar masalah digabung dalam satu blok bulan terpilih dengan tombol `Salin bahan coaching` (`AgentCoachingBrief` dihapus); tab Temuan tanpa kartu, badge, dan ikon; status memakai titik + kata dan angka memakai koma desimal; judul `h2` semua tab memakai `text-h2`. Hanya tampilan: data, hook, endpoint, dan ekspor tidak berubah. Spec E2E detail agen (`sidak-agent-detail-layout`, `sidak-agent-detail-states`, `agent-self-browser`, pola tombol di harness unduhan laporan) diubah karena teks dan struktur halaman itulah yang diganti; E2E web belum dijalankan (Chrome tidak bisa diunduh di lingkungan agen). `docs/design.md` diperbarui; rencana `plans/markdown/sidak-agent-detail-v2-redesign.md`
- refactor(ui): token tipografi bernama sesuai tangga `docs/design.md` bagian 3: `text-h1` 28px, `text-h2` 22px, `text-h3` 16px, `text-body` 14px, `text-label` 13px, `text-caption` 12px (`@theme` di `index.css`, hanya ukuran huruf seperti kelas `text-[..px]` yang digantikan, jadi tampilan tidak berubah). Semua `text-[13px]` (262), `text-[12px]` (63), dan `text-[14px]` (6) di web diganti token, begitu juga h1 Beranda. `cn` kini dibuat di `src/lib/utils.ts` dengan `createCn` yang mengenal token ini, dan 95 file komponen mengimpor `cn` dari `@/lib/utils`; tanpa itu `cn` mengira `text-label` sebuah warna dan bisa membuang warna teks asli. Ukuran di luar tangga (15/11/10px) dan input 16px Jadwal Shifting tidak diubah. Rencana `plans/markdown/design-system-v2-tipografi.md`
- feat(ui): foto orang memakai satu skala di seluruh aplikasi (mockup "Design system v2 dan foto" disetujui Fajar). Root aplikasi 14px membuat foto jauh lebih kecil dari kelasnya: baris Forecast dan tabel peserta 21px, kartu peserta 28px, profil 84px. Kini `Avatar` punya ukuran px `xs 24 · sm 32 · md 40 · lg 56 · xl 80 · 2xl 120 · 3xl 160` dan komponen baru `PersonPhoto` (bulat, posisi foto dari Profiler, inisial dua huruf, `loading="lazy"` di daftar) dipakai di baris Forecast, kartu dan profil agen SIDAK (kini bulat, 120/160px), tabel/kartu/profil/dialog Statistik Profiler, dan KTP saya. API Forecast agen, daftar agen, dan detail agen SIDAK ikut mengirim `photo_frame` (field opsional, tanpa migrasi), jadi kepala tidak lagi terpotong di SIDAK. `docs/design.md` mendapat bagian 2 Warna, 3 Tipografi, Foto orang, Tombol, Formulir, Muat/kosong/gagal, Radius dan bayangan, Dialog atau halaman; `docs/design-guidelines.md` yang bertentangan dijadikan penunjuk. E2E baru `person-photo-size.spec.ts` dan kasus baru di `sidak-forecast-cross-year-api.spec.ts`; ekspektasi ukuran di tes unit `profiler-participant-card` diubah karena ukuran itulah tugas ini; rencana `plans/markdown/design-system-v2-foto.md`
- fix(sidak): forecast layanan dan agen kini membaca periode selesai tahun sebelumnya bila jendela bulan dimulai dari Januari, sehingga data 2025 ikut dipakai dan forecast tidak kosong di Januari–Februari; jendela yang dimulai setelah Januari tetap hanya membaca tahun terpilih. Periode Desember (1–15 Desember) dihitung setengah bulan: hitungan temuan Desember dibagi 0,5 sebelum dihaluskan dan proyeksi Desember dikali 0,5, jadi Desember tidak lagi diproyeksikan dua kali terlalu tinggi dan Desember yang sudah selesai tidak membuat layanan atau agen tampak membaik. Uji laju Poisson agen memakai paparan per periode. Ringkasan layanan memakai satuan bulan berikutnya. Metode tetap SES α 0,4: backtest prod Jan 2025–Nov 2026 memberi SES 0,81× naif, auto-ARIMA 0,91×, Prophet 1,37×. Versi kontrak snapshot naik ke v4. E2E baru `sidak-forecast-cross-year-api.spec.ts` (project `sidak-forecast-cross-year-stub`); ekspektasi Desember di `sidak-forecast-method-api.spec.ts` dan `sidak-forecast-periods-api.spec.ts` disesuaikan karena mengubahnya adalah tugas ini; rencana `plans/markdown/sidak-forecast-cross-year-december.md`
- fix(sidak): pilihan Tim di Dashboard SIDAK kembali menampilkan semua tim pada kunjungan pertama. Sejak 3e039d19 halaman langsung memuat tim bawaan (`folder_ids=…`), sedangkan API dashboard menjawab permintaan bertim dengan tim itu saja, sehingga tim lain hilang dari menu dan ganti Layanan tidak bisa memasangkan timnya. Kini route `/sidak/dashboard` mengirim daftar tim yang sama dengan jawaban tanpa filter (`getAllFolders`) bila ada `folder_ids`; data dashboard, permintaan web, dan Ranking tidak berubah. Kasus E2E baru di `sidak-dashboard-brief-api.spec.ts` (project `sidak-dashboard-brief-real-backend`, belum dijalankan karena tidak ada stack Supabase lokal di lingkungan ini dan project ini tidak ada di CI); tes unit `sidak-filter-pairing` Dashboard kini memakai bentuk jawaban API yang baru
- test(web): 129 tes unit web yang gagal di main kini lulus (843 dari 843). Semua penyebabnya tes lama yang menguji UI atau kontrak yang sudah sengaja diubah: editor skenario PDKT satu halaman (menggantikan wizard tiga tahap), menu "Menu lainnya" dan dialog hapus kotak masuk PDKT, pesan error kotak masuk tanpa teks server, replay riwayat PDKT lewat URL, nama lampiran PDKT, Telefun (finalizer sesi, riwayat landing, prompt live), KETIK (backup pengaturan tidak lagi dipakai saat GET gagal, sejak 63785527), daftar temuan SIDAK satu kolom, filter modul riwayat simulasi SIDAK berupa tombol, dan tim bawaan SIDAK yang dipilih dari `/sidak/folders` sebelum data dimuat (3e039d19). Hanya tes dan helper tes yang diubah, kode aplikasi tidak; check yang diubah adalah tes itu sendiri karena memperbaikinya adalah tugas ini.
- fix(deploy): webhook Coolify di workflow `Coolify images` kini menunggu dan meminta ulang bila Coolify menjawab "Deployment already queued for this commit." untuk sebuah app. Diukur 11 Des: PR 163 di-merge 3 menit setelah PR 164 saat deploy api dan Telefun masih berjalan, sehingga Coolify melewatkan keduanya (app image selalu memakai commit `HEAD`) dan perbaikan PR 163 baru jalan setelah redeploy manual. Kini job deploy meminta ulang hanya app yang terlewat (`?uuid=<app>`) setiap 20 detik sampai Coolify membuat deploy baru, paling lama 25 menit, lalu gagal dengan pesan jelas bila masih sibuk; app yang sudah dapat deploy baru tidak dipanggil dua kali. Job deploy diberi batas 30 menit. Diuji dengan Coolify tiruan (dua app terlewat lalu masuk, dan kasus waktu habis)
- fix(sidak): pilihan tahun di Dashboard SIDAK dan detail agent kini diambil dari periode QA, bukan dari baris tahun yang sedang dibuka, sehingga data tahun lain (mis. impor Rekap QA 2025) bisa dipilih saat 2026 dibuka; helper `availableYearsFromPeriods` di `shared-constants.ts` dipakai `getDashboardData`, `getAgentDetail`, dan respons dashboard kosong; halaman Data Laporan, Periode, dan Ranking tidak berubah; E2E baru `sidak-year-picker-api.spec.ts` (project `sidak-year-picker-real-backend`)
- perf(deploy): deploy Coolify tidak lagi mengunduh ratusan MB. Diukur 11 Des: deploy api 21 menit 48 detik, hampir semuanya langkah "Pulling latest images", karena commit dev-only `minimatch` mengubah lockfile sehingga lapisan dependensi backend 166 MB dan `node_modules` web 52 MB diunduh ulang lewat jaringan VPS yang lambat; web bahkan mengunduh ulang 55 MB di setiap commit. Kini: (1) image backend hanya memuat dependensi produksi api dan telefun (±30 MB, bukan 166 MB), dipasang di stage terpisah dengan file bookkeeping pnpm dihapus dan waktu file diseragamkan, sehingga bump dependensi dev-only atau perubahan kode saja menghasilkan lapisan dependensi yang sama persis (cache hit, tidak ada unduhan); `tsx` dipindah ke `dependencies` Telefun karena dipakai saat runtime; `apps/web` tidak lagi ikut ke image backend. (2) Image web hanya membawa `serve-handler` dan dependensinya (±0,7 MB lewat `scripts/docker/copy-runtime-packages.mjs`) dan `dist`; commit yang tidak mengubah web menghasilkan image web yang sama; build image gagal bila server statis tidak bisa menyajikan `/`. (3) Workflow `Coolify images` membangun image bersamaan dengan CI (bukan setelahnya), lalu memindahkan tag `latest` dan memanggil webhook Coolify hanya setelah CI commit yang sama lulus. Perilaku container dan CMD tidak berubah; rencana `plans/markdown/coolify-deploy-small-layers.md`
- chore(deps): `minimatch` 11.0.6–11.0.9 di jalur ESLint (dev-only) dipaksa ke 11.0.10 lewat override, sehingga `pnpm audit` tidak lagi melaporkan GHSA-3924-r96c-gp9w (temuan audit S7).
- test(security): spec guard RPC punya test D5.10 yang memeriksa seluruh katalog: setiap fungsi `SECURITY DEFINER` di `public`/`graphql_public` yang bisa dipanggil klien wajib diawali guard service-role, kecuali signature persis di `CLIENT_DEFINER_BY_DESIGN` yang memeriksa pemanggilnya sendiri. Project `db-guard-real-backend` kini jalan di job CI `migrations` pada stack hasil replay, jadi fungsi baru tanpa guard menggagalkan CI (temuan audit S4). Ini menambah check, bukan mengubah perilaku runtime.
- fix(auth): akun `pending` (belum disetujui) tidak lagi bisa membuka halaman aplikasi seperti PDKT, KETIK, Telefun, dan Beranda lewat tautan langsung atau refresh. Semua guard route web kini mewajibkan status aktif, sama seperti API, dan mengarahkan akun yang belum aktif atau berstatus tidak dikenal ke `/waiting-approval`. `/account` tetap cukup dengan sesi. E2E baru `account-pending-routes.spec.ts`; helper `mockAuth` kini menerima `status`; rencana `plans/markdown/web-route-active-account.md`
- fix(pdkt): klik Kembali saat daftar email ruang baru selesai dimuat tidak lagi melempar pengguna kembali ke ruang. Pemilihan email otomatis dulu menavigasi setelah Kembali dimulai dan menang atas navigasi itu. Kini ruang berhenti menulis URL begitu Kembali diklik atau saat animasi keluarnya berjalan. Ini akar masalah `pdkt-replier-attribution.spec.ts` yang flaky (sebelumnya gagal 3 dari 4 kali, kini 6 dari 6 lulus); spec tidak diubah
- perf(deploy): image backend (`Dockerfile.render`) kini memasang dependensi dari `package.json`, lockfile, dan patch saja sebelum menyalin kode, sehingga lapisan `node_modules` (±175 MB terkompresi) hanya dibangun ulang dan diunduh ulang VPS Coolify saat dependensi berubah, bukan di setiap commit; commit biasa hanya mengubah lapisan kode (±5 MB). Ini penyebab deploy Coolify yang biasanya 1–2 menit menjadi 12 menit lebih: langkah "Pulling latest images" mengunduh ulang lapisan dependensi lewat jaringan VPS yang lambat. Perilaku container tidak berubah; build Docker belum diuji lokal (tanpa Docker daemon), `pnpm install --frozen-lockfile` dengan manifest saja sudah diuji.
- fix(pdkt): akun dengan batas latihan PDKT 0 (belum dibuka) tidak lagi bisa membuka ruang simulasi atau melihat email bersama. Tombol Mulai simulasi nonaktif dengan keterangan, daftar email bersama tidak dimuat, dan tautan langsung ke ruang kembali ke landing. API menolak daftar, detail, dan balasan dengan 403 `PRACTICE_NOT_ALLOWED`, dan migrasi `20261211120000_pdkt_mailbox_practice_access` menerapkan aturan yang sama di RLS dan RPC balasan. Batas positif yang habis tetap bisa membaca dan membalas email tertunda. E2E baru `pdkt-practice-access-api.spec.ts` (project `pdkt-practice-access-real-backend`) dan `pdkt-flow-access.spec.ts`; rencana `plans/markdown/pdkt-simulation-access.md`
- chore(security): laporan audit keamanan `docs/security-audit-*.md` tidak di-commit karena repo publik dan laporan memuat celah yang belum ditutup.
- fix(auth): policy RLS SIDAK, Profiler, grup akses, TNA, EFEK, dan Kegiatan memeriksa kelayakan akun sebelum memberi hak akses. Masa aktif memakai hari terakhir WIB. Profil sendiri dan Kegiatan terpublikasi tetap bisa dibaca sesuai kontrak.
- fix(profiler): foto peserta di bucket private memakai URL signed lima menit di Profiler dan SIDAK. Referensi foto lama tetap berlaku di database dan ekspor mengambil URL baru. Spec Storage dan policy diperbarui sesuai kontrak privasi yang berubah.

## 2026-12-10

- fix(simulasi): tampilan Riwayat Admin & Trainer (KETIK, PDKT, Telefun) kini setara dengan Riwayat saya: tab cakupan berbentuk segmen dengan tab aktif yang jelas (dulu "Riwayat saya" ikut ditandai aktif oleh router), judul dan deskripsi bergaya halaman, kolom cari berikon, select dan tombol bergaya, daftar sesi menjadi tabel dalam kartu (Skenario, Pelaksana + peran, Peserta, Tanggal, Skor/status) yang meringkas ke satu baris info di ponsel, skeleton saat memuat, tombol Coba lagi saat gagal, Reset filter saat hasil kosong, paginasi bernomor, dan lencana "Hanya baca" di detail; data, API, dan parameter URL tidak berubah; asersi "Pelaksana Rekan (role)" di `practice-staff-history.spec.ts` diganti pemeriksaan kolom Pelaksana karena tampilan itulah yang diubah
- feat(telefun): ringkasan coaching Telefun (3–5 rekomendasi setelah penilaian) kini punya pilihan model sendiri di Monitoring → Model lewat tugas baru `telefun_coaching`; karena hanya butuh teks, semua model teks boleh dipilih, termasuk GPT 6 Luna (SumoPod), sedangkan transkripsi, penilaian audio, dan anotasi tetap di `telefun_assessment` (Gemini); bawaan kode tetap Gemini 3.8 Flash; dulu coaching ikut model penilaian, jadi bila `telefun_assessment` di Monitoring diatur ke model lain, coaching kini kembali ke Gemini 3.8 Flash sampai `telefun_coaching` diatur; semua provider membalas `{"recommendations": [...]}` yang divalidasi, balasan rusak (mis. `[]`) gagal tanpa menyimpan ringkasan; tanpa migrasi (`ai_model_policy.task` teks bebas); E2E baru `telefun-coaching-model-api.spec.ts` (project `telefun-coaching-model-stub`, masuk daftar CI); fixture coaching di `telefun-language-evidence-api.spec.ts` dan `telefun-scoring-api.spec.ts` serta asersi model coaching di spec penilaian diubah karena kontrak itulah yang diganti; `docs/TELEFUN_ASSESSMENT_CONTRACT.md` diperbarui; rencana `plans/markdown/telefun-coaching-model.md`
- fix(telefun): relay OpenAI Realtime 2.1 / 2.1 Mini kini mentranskripsi ucapan agen dengan `gpt-live-transcribe` (`languages: ["id"]`), menggantikan `gpt-4o-mini-transcribe` yang dihentikan OpenAI pada 2027-02-26; nama model ada di satu konstanta `TELEFUN_RELAY_OPENAI_TRANSCRIPTION_MODEL_ID`; Eleven Realtime tidak berubah; asersi transkripsi di E2E `telefun-relay-providers-api.spec.ts` diubah karena kontrak itulah yang diganti; pembuka `docs/telefun.md` tidak lagi menyebut Telefun "Gemini Live only"
- docs(deploy): templat env Coolify di `deploy/coolify/` kini memakai `PORT=3000` untuk api, telefun, dan web, sama dengan port yang dipakai Coolify (label Traefik di VPS) dan nilai prod; templat lama menulis 3001/3002/3005 sehingga bila ditempel apa adanya domain menjawab 502; domain asli (`api.`, `telefun.`, domain utama) diisi menggantikan `GANTI_DOMAIN_*`
- fix(deploy): API dan Telefun kini berhenti dengan rapi saat Coolify men-deploy: CMD `Dockerfile.render` menjalankan `exec node --import tsx` langsung di folder service (dipilih `SERVICE`), sehingga SIGTERM dari `docker stop` sampai ke Node dan shutdown rapi yang sudah ada berjalan (worker melepas klaim, HTTP ditutup, sesi Telefun diakhiri); sebelumnya rantai sh → pnpm → tsx → node menelan sinyal itu sehingga container dimatikan paksa setelah batas waktu (audit skalabilitas API 2026-12-10, langkah 1); `SERVICE` selain `api`/`telefun` kini gagal jelas; E2E baru `service-stop-signal-api.spec.ts` (project `service-stop-signal`, masuk daftar CI) menjalankan CMD image apa adanya dan mengirim SIGTERM hanya ke proses teratas; rencana `plans/markdown/graceful-deploy-stop.md`
- fix(telefun): konsumen AI tidak lagi menolak hold pertama. Di Gemini 3.1 Live (dan model cadangan OpenAI/Eleven) aplikasi tidak mengirim kode `HOLD_END`, sehingga AI tidak bisa menghitung hold tetapi tetap diberi aturan "hold kedua boleh ditolak sekali" dan bisa salah mengira hold pertama sebagai hold kedua; di model itu kini setiap hold selalu diterima (kesal cukup lewat nada). Di Gemini 3.8/4 Live aturannya dipertegas: sebelum kode `HOLD_END` pertama, setiap permintaan hold adalah hold pertama dan wajib diterima; permintaan menunggu atau cek tanpa hold tidak dihitung. Kalimat "boleh sampaikan keberatan" (marah) diganti contoh jawaban setuju dengan nada kesal; tipe kritis bertanya "mau cek apa" sambil tetap setuju. E2E baru "hold pertama tidak ditolak" di `telefun-consumer-prompt.spec.ts`
- fix(ai): panggilan Gemini yang gagal (kuota habis/HTTP 429, error HTTP lain, gangguan jaringan, timeout, dibatalkan, kunci belum diatur) kini dicatat di `ai_usage_logs` dengan `status` `failed`/`timeout`, token dan biaya 0, dan `error_message` singkat tanpa isi dari Gemini (hanya kategori dan kode HTTP), sama seperti OpenAI dan SumoPod; dulu hanya panggilan sukses yang tercatat sehingga Monitoring tampak normal saat kuota Gemini habis (audit skalabilitas API 2026-12-10, langkah 3); di Monitoring → Biaya baris gagal ikut terhitung di "Panggilan AI" dengan biaya Rp0; E2E baru `gemini-failure-usage-api.spec.ts` (project `gemini-failure-usage-stub`, masuk daftar CI); fixture `gemini-egress-proxy-api.spec.ts` kini menerima dan memeriksa penulisan log gagal itu karena perilaku inilah yang diubah; rencana `plans/markdown/gemini-failure-usage-log.md`
- perf(api): cek login di API diingat paling lama 60 detik (keputusan Fajar): permintaan berulang dengan token yang sama tidak lagi bertanya ke Supabase Auth dan membaca `profiles` setiap kali; pemeriksaan status, masa aktif, dan role tetap dijalankan di setiap permintaan; akhiri-semua-login dan logout semua perangkat langsung menghapus ingatan login di instance itu, di instance lain paling lambat 60 detik; kunci cache adalah hash token, maksimal 5.000 entri; `AUTH_CACHE_TTL_MS` (0 mematikan, default 0 saat test); modul baru `apps/api/src/lib/auth-cache.ts`; spec real-backend `auth-check-cache-api.spec.ts`; rencana `plans/markdown/auth-check-cache.md`
- test(telefun): fixture egress Gemini menyediakan kebijakan konteks bawaan dan memeriksa bahwa pembacaannya tetap langsung ke Supabase.
- feat(telefun): admin dan trainer bisa menyalakan atau mematikan batas konteks Gemini Live di Pengaturan Telefun → Sesi & AI. Perubahan langsung tersimpan dan berlaku pada panggilan baru untuk semua pengguna. Batas 14.000 → 10.000 token menyala secara bawaan. Kebijakan global dan riwayat perubahannya disimpan melalui RPC khusus backend pada migrasi `20261210060243_telefun_live_policy`.
- fix(telefun): panggilan Gemini Live panjang kini jauh lebih murah: setup Gemini memangkas konteks mulai 14.000 token ke 10.000 token (`TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION` di `packages/types`, dipakai setup server dan browser); sebelumnya `slidingWindow` tanpa `triggerTokens` baru aktif di ±102rb token yang tak pernah tercapai, padahal Gemini menagih seluruh konteks tiap giliran; simulasi dari dua panggilan prod 2026-12-10: 10 menit Rp22.360 → Rp15.730, 15 menit Rp22.814 → Rp13.929, panggilan < ±5 menit tidak berubah; instruksi sistem selalu dipertahankan, model mengingat ±3 menit terakhir percakapan; E2E baru `telefun-live-transcript-fidelity-api.spec.ts` "compressed from 14k" (model bawaan dan gemini-4-live); asersi `telefun-live-protocol.test.ts` disesuaikan; rencana `plans/markdown/telefun-live-context-window-cap.md`
- fix(telefun): biaya Gemini Live di `ai_usage_logs` tidak lagi terlalu tinggi ±30–35%: rincian token TEXT/AUDIO dari Gemini yang jumlahnya sedikit kurang dari total (bentuk respons prod, selisih ±27 token per giliran) kini tetap dipakai sehingga token teks (instruksi sistem dan transkrip, hampir separuh konteks) dihargai $0,75/juta, bukan tarif audio $3/juta; sisanya dicatat sebagai `input_unspecified_tokens` dengan tarif flat; rincian hanya dibuang bila melebihi total; baris lama tidak diubah (contoh sesi 10 menit 2026-12-10: tercatat Rp34.122, tarif benar Rp22.360); E2E baru `telefun-live-transcript-fidelity-api.spec.ts` "breakdown is partial"; asersi lama di `usage-modality.test.ts` yang mengunci aturan buang-bila-tidak-cocok disesuaikan karena aturan itulah yang diperbaiki; `docs/MONITORING_TOKEN_USAGE_BILLING.md` menjelaskan aturan baru; rencana `plans/markdown/telefun-live-usage-partial-modality.md`
- feat(telefun): model OpenAI GPT-Live 1.1 (full duplex, bisa mendengar sambil bicara) bisa dipilih di Pengaturan Telefun; lewat jalur WebSocket server yang sama (tanpa WebRTC, kunci `OPENAI_API_KEY` hanya di server) dengan penerjemah baru `GptLiveRelayAdapter.ts` untuk protokol `/v1/live/sessions` (`session.start` ketat, cue sebagai `session.instructions.append`, catatan nada sebagai `session.thinking.append`, akhir giliran disimpulkan dari audio berhenti 700 ms karena GPT-Live tidak mengirim tanda akhir jawaban); tanpa model backend tambahan; biaya $0,05 per menit suara (`usage-elevenlabs.ts` menjadi `usage-per-minute.ts` untuk ElevenLabs dan GPT-Live); suara lewat `OPENAI_GPT_LIVE_VOICE_MALE`/`_FEMALE`; E2E baru di `telefun-relay-providers-api.spec.ts` dan daftar model di `telefun-flow-landing.spec.ts` kini delapan
- fix(telefun): deskripsi model cadangan di Pengaturan Telefun tidak lagi menyebut kebutuhan `OPENAI_API_KEY`/`ELEVENLABS_API_KEY` (atas permintaan Fajar); pesan jelas saat kunci belum diatur tetap muncul di layar panggilan; tes `telefun-flow-landing.spec.ts` kini memastikan daftar model tidak memuat teks kunci API
- fix(guard): pengaman database produksi kini mengenali Coolify (dari `COOLIFY_RESOURCE_UUID` yang dipasang Coolify sendiri), sehingga API dan Telefun di VPS menyala tanpa `ALLOW_PROD_DB_IN_DEV=1` dan tanpa peringatan; variabel itu bisa dihapus dari Coolify; E2E `dev-database-guard-api.spec.ts` "di Coolify tetap menyala tanpa peringatan"
- docs(deploy): templat env Coolify per service di `deploy/coolify/` (api, telefun, web) siap tempel, tinggal ganti nilai `GANTI_...`; web mencatat bahwa `VITE_*` diisi lewat GitHub Actions Variables, bukan Coolify; `TELEFUN_INTERNAL_URL` dihapus dari `.env.example` karena tidak dibaca kode runtime mana pun, dan `ELEVENLABS_*` (Eleven Realtime) ditambahkan ke `.env.example`
- fix(deps): override `protobufjs` naik ke ^7.6.6 (jalur `@google/genai`) untuk menutup advisory GHSA-85hq-9rm8-3w8q dan GHSA-vr58-973w-rrxh yang membuat `pnpm audit --prod` di CI gagal
- feat(telefun): model cadangan non-Google untuk Telefun: OpenAI Realtime 2.1 / 2.1 Mini dan Eleven Realtime Max / Mini kini bisa dipilih di Pengaturan → Sesi & AI → Model AI (Gemini 3.8 Live tetap bawaan); browser tetap memakai jalur WebSocket yang sama ke server Telefun, lalu `RealtimeRelayAdapter` di server meneruskan ke WebSocket OpenAI/ElevenLabs dan menerjemahkan audio, cue hold/diam/waktu, transkrip, interupsi, dan akhir giliran (tanpa WebRTC, kunci API hanya di server); tanpa `OPENAI_API_KEY`/`ELEVENLABS_API_KEY` panggilan ditolak sebelum menghubungi penyedia dengan pesan jelas di layar panggilan; biaya OpenAI dicatat dari token `response.done` (tarif resmi bila belum ada baris harga di DB), ElevenLabs $0,08 per menit tersambung karena tidak melaporkan token; id registry baru (`openai-realtime-*`, `elevenlabs-realtime-*`) terpisah dari `gpt-realtime-*` yang tetap pensiun; E2E baru `telefun-relay-providers-api.spec.ts` (server Telefun asli, OpenAI/ElevenLabs palsu di loopback) masuk daftar CI; `telefun-flow-landing.spec.ts` kini mengharapkan tujuh model (Gemini dulu) dan menambah tes "Model cadangan OpenAI dapat dipilih dan disimpan"; rencana `plans/markdown/telefun-relay-providers.md`
- fix(sidak): Analisis Parameter di Penjelasan proyeksi Forecast kini rapi: Perbaikan terbesar dan Risiko terbesar dua kolom sejajar (bertumpuk di layar sempit), Stabil menjadi satu baris ringkas selebar penuh di bawahnya tanpa angka nol (dulu kolom ketiga yang jatuh sendirian di baris kedua), kelompok kosong ("Tidak ada parameter berisiko.") tampil sebagai teks redup alih-alih baris merah bertitik, dan judul kelompok memakai huruf kalimat; teks AI dan backend tidak berubah; E2E baru `sidak-forecast.spec.ts` "y2 Analisis Parameter"

## 2026-12-09

- perf(db): migrasi `20261209160000_rls_auth_initplan_and_fk_indexes` membungkus `auth.uid()`/`auth.role()` di semua policy RLS `public` menjadi `(SELECT auth.uid())` agar Postgres menghitungnya sekali per query (InitPlan), bukan per baris (52 peringatan `auth_rls_initplan` di Performance Advisor prod); karena policy prod dan migrasi tidak identik, migrasi menulis ulang policy yang ada lewat satu blok `DO` dan gagal bila masih ada panggilan telanjang; hak akses tidak berubah; ditambah enam index foreign key yang memang dipakai mencari (`pdkt_mailbox_items.history_id`, `profiler_folders.year_id`, `qa_service_rule_indicators.rule_version_id`, `qa_temuan.rule_indicator_id`, `ketik_session_reviews.session_id`, `ketik_typo_findings.session_id`); rollback dan baris README; spec real-backend baru `rls-initplan-fk-indexes-api.spec.ts`; rencana `plans/markdown/rls-initplan-fk-indexes.md`
- feat(sidak): status agen di Forecast (Memburuk/Membaik/Stabil) kini memakai uji laju Poisson: rata-rata temuan 3 bulan terakhir dibanding rata-rata bulan sebelumnya, berarah bila |z| ≥ 1,28 (minimal 5 periode; 3–4 periode selalu Stabil); backtest prod Jan–Nov 2026 menunjukkan label "Memburuk" aturan lama hanya benar 53% dan aturan baru 68% (Membaik 74% → 76%), dengan agen Stabil turun dari 79% ke 69%; kolom "vs rata-rata lama" (`findingsTrend`) kini berisi selisih yang diuji itu dan tooltip-nya diperbarui; proyeksi angka (SES α 0,4), keyakinan, Pantauan, dan arah layanan tidak berubah; `docs/forecasting-sidak.md` memuat aturan dan tabel backtest; E2E `sidak-forecast-method-api.spec.ts` diperbarui (lonjakan di dalam 3 bulan terakhir kini Memburuk) dan ditambah kasus chat (lonjakan lama, angka kecil, data 4 bulan tetap Stabil)
- refactor(access): hapus capability `profiler.view` dan entri persetujuannya di `LEADER_APPROVAL_MODULE` karena tidak ada route web maupun API yang memakainya lagi (semua tampilan KTP ada di dalam `/profiler` di balik `LeaderAccessGate`); satu kasus di `route-guards.test.ts` yang hanya menguji entri itu dihapus karena kontrak yang sama kini dibuktikan E2E `authenticated-shell.spec.ts` "leader: ktp view requires approval"; `docs/LEADER_APPROVAL_ACCESS.md` diperbarui (tabel subroute, checklist QA nomor 14, bagian katalog capability, nomor baris router yang basi)
- fix(profiler): leader yang akses KTP-nya belum disetujui tidak lagi memicu permintaan tahun, folder, dan jumlah peserta di belakang gerbang persetujuan (isi halaman `/profiler` kini dirender di dalam `LeaderAccessGate`; backend sudah membalas kosong untuk leader tanpa persetujuan, jadi tidak ada data yang bocor); tes `authenticated-shell.spec.ts` "leader: ktp view requires approval" yang selalu gagal ditulis ulang: dulu membuka `/profiler/table` yang kini langsung dialihkan sehingga helper menunggu URL yang tidak pernah muncul, dan mock status aksesnya tidak memuat `module` sehingga gerbang tertahan di "Memuat status akses…"; kini tes membuka `/profiler?batch=…`, memastikan "Menunggu Persetujuan" tampil tanpa panggilan data Profiler, dan mock SIDAK ikut dilengkapi
- feat(profiler): beranda KTP mengikuti mockup Varian B: deret tahun di kepala halaman (menggantikan select tahun di dalam kartu), judul "Peserta {tahun}" (dulu "Folder tahun {tahun}"), satu kotak "Cari nama, tim, atau layanan" menggantikan kotak cari nama di atas halaman dan saringan "Cari tim atau folder" (nama tim/folder disaring di browser, nama peserta lewat endpoint pencarian yang sudah ada dan tampil di bagian "Peserta cocok (n)"; ulang tahun disembunyikan selama mencari), ulang tahun menjadi strip sel dengan "{Hari ini|Besok|N hari lagi} · {tanggal}", "Genap {umur} tahun", "Tim › Folder" yang membuka peserta, dan daftar tim satu baris per tim dengan chip folder, jumlah peserta, dan batang relatif ke tim terbesar; status pencarian nama diekstrak ke `useProfilerPersonSearch` yang dipakai bersama kotak cari di dalam folder; laci "Kelola folder" tidak berubah; E2E baru `profiler-year-landing.spec.ts`, dan judul di tiga spec Profiler diperbarui karena memang diganti; dua tes combobox di `profiler-team-switcher.spec.ts` kini dibuka di dalam folder karena kotak cari atas tidak lagi tampil di beranda
- docs(profiler): catat penyebab jeda ±5 detik saat menutup context di tes hermetic (cegatan `page.route` masih aktif) dan keputusan menunda perubahan helper `hermeticShell`
- test(profiler): dua tes `profiler-phase3-add-import-teams.spec.ts` yang sesekali gagal ("rute lama … dialihkan" dan "leader: tanpa form tambah/impor") dipecah menjadi lima tes yang masing-masing memuat aplikasi sekali; penyebabnya batas 30 detik per tes: "rute lama" memuat aplikasi tiga kali dan memakan 13,3 detik saat mesin santai, dan 27,7–29,1 detik saat CPU dibebani 4×; setelah dipecah semua ≤ 9,2 detik pada beban yang sama; isi pengecekan tidak berubah (pengalihan impor kini juga memeriksa `batch`), batas waktu tidak dinaikkan
- feat(profiler): KTP saya mengikuti mockup tahap 2: kepala dengan foto bulat, "KTP saya · {folder}", nama, dan "Jabatan · Tim · bergabung {bulan tahun}"; bilah keterangan "Data ini hanya bisa dilihat. Jika ada yang salah, hubungi admin atau trainer Anda." dengan tab "Tampilan" Profil / "Slide saya" (dulu "Slide"); data sensitif tetap terbuka (penyamaran di mockup tidak diikuti, sesuai keputusan); pratinjau slide diekstrak menjadi `SlideStage` (orientasi, Layar penuh, Simpan gambar, Simpan PDF) yang dipakai tab Slide dan Slide saya, sehingga `SlideModeControls` dan `summaryLine` yang tidak terpakai lagi dihapus; E2E baru `profiler-saya-page.spec.ts`, dan nama tab/tombol di `agent-self-browser.spec.ts` diperbarui karena memang diganti
- feat(profiler): tab Ekspor mengikuti mockup tahap 2: pilih "Siapa yang diekspor" (Folder ini, Seluruh {tim} yang memuat peserta folder lain di tim lewat reducer status dengan galat + Coba lagi, atau Peserta terpilih dari Pilih banyak di tab Peserta, yang kini disimpan di workspace agar tetap ada saat pindah tab), "Kolom yang ikut" untuk Excel/CSV (Identitas & pekerjaan selalu ikut; Data pribadi & latar belakang, Kontak darurat, dan Data sensitif bisa dilepas, data sensitif tercentang secara default sesuai keputusan Fajar), daftar format dengan tombol "Unduh .xlsx/.csv/.pptx/.pdf" (dulu kartu "Excel (.xlsx)" dst.), dan nama file `KTP_{tahun}_{Tim}_{Folder}` (dulu `{folder}_peserta`); slide PPTX/PDF menulis folder masing-masing peserta; `useProfilerExport`, `ProfilerExportGrid`, dan `ProfilerExportCard` dihapus karena tidak dipakai lagi; E2E baru `profiler-export-panel.spec.ts`, dan nama tombol serta nama file di `profiler-workspace.spec.ts` diperbarui karena memang diganti
- feat(profiler): tab Slide mengikuti mockup tahap 2: kolom "Pilih peserta" di kiri dengan kotak "Cari nama di folder ini" menggantikan combobox dan deret "Daftar slide" di bawah, pratinjau dengan "Slide X dari N" dan tombol "Slide sebelumnya/berikutnya" (dulu "Peserta sebelumnya/berikutnya"), tombol baru "Layar penuh" (slide diperbesar memenuhi layar lewat mode `fill` di `SlideCanvas`), "Simpan gambar" dan "Simpan PDF"; galat simpan tampil sebagai toast menggantikan `alert()`; data sensitif tetap tampil (keputusan Fajar); E2E baru `profiler-slide-panel.spec.ts`, dan nama tombol/landmark di `profiler-workspace`, `profiler-phase4-overview-stats-slides`, dan `profiler-phase1-fixes` diperbarui karena memang diganti
- feat(telefun): begitu nada dering selesai dan telepon diangkat, layar panggilan diredupkan dengan ajakan "Silakan bicara — Ucapkan greeting sekarang." (sekali di awal saja) agar agen tahu sudah boleh bicara; layar kembali normal setelah suara agen terdeteksi (tampil minimal 1,5 detik) atau bila konsumen bicara, panggilan di-hold, gagal, atau diakhiri; lapisan tidak menghalangi tombol Hold/Mute/Akhiri; status ajakan memakai satu reducer (`waiting → shown → done`); dua E2E baru di `telefun-call.spec.ts`
- feat(profiler): tab Statistik mengikuti mockup tahap 2: "Dihitung dari N peserta di folder ini", kartu Jabatan, Jenis kelamin, Pendidikan, Masa kerja di 157 (< 1 tahun, 1–3 tahun, > 3 tahun, Belum diisi), dan Tim, tiap kartu region berjudul h2; kartu baru "Kelengkapan data" (keputusan Fajar) menghitung peserta yang belum punya foto, NIK OJK, dan tanggal bergabung (tiap baris membuka daftarnya) serta "Akun tertaut: x dari N"; nilai kosong ditulis "Belum diisi"; E2E baru `profiler-stats-panel.spec.ts`, dan judul kartu di `profiler-workspace.spec.ts` diperbarui karena memang diganti
- feat(sidak): Grafik Forecast menyorot periode berjalan yang belum final, memakai garis aktual dan proyeksi netral, dan menampilkan selisih temuan berjalan terhadap proyeksi SES untuk bulan yang sama; di layar sempit keterangan tampil di bawah plot. Dashboard SIDAK dan perhitungan forecast tidak berubah.
- feat(profiler): langkah Periksa impor mengikuti mockup tahap 2: lokasi "… › Tambah peserta › Impor dari Excel", judul "Impor peserta ke {folder}", "File: … · N baris terbaca", tiga kartu ringkasan (siap diimpor, perlu diperbaiki di Excel, sudah ada di folder), saringan "Semua · N" / "Bermasalah · N", dan tombol "Impor N peserta" (dulu "Simpan N peserta"); duplikat kini dikenali dari NIK OJK (terhadap folder dan baris sebelumnya di file), dengan nama sebagai cadangan bila NIK kosong; tanggal yang tidak ada di kalender (mis. 1998-02-31) ditolak; alasan berbunyi "Nama/Tim/Jabatan wajib diisi" dan "Tanggal lahir “…” tidak valid"; E2E baru `profiler-import-review.spec.ts`, dan ekspektasi teks di `profiler-phase3-add-import-teams.spec.ts` diperbarui karena teksnya memang diganti
- feat(profiler): Tambah peserta menjadi satu halaman sesuai mockup tahap 2: lokasi "… › folder › Tambah peserta", judul "Tambah peserta ke {folder}", dan pilihan "Cara menambah" (Isi manual, Impor dari Excel, Pilih dari folder lain); "Pilih dari folder lain" (`?view=tambah&cara=salin`) menggantikan dialog `AddMemberPicker` dengan daftar di halaman: cari nama/NIK OJK/folder, saring tahun (default tahun folder tujuan, termasuk tahun lalu lewat "Semua tahun"), hitungan hasil, peserta yang sudah ada di folder tujuan tidak bisa dipilih, galat salin tampil di halaman (bukan hanya toast), dan status muat/salin lewat reducer; tanpa perubahan API; breadcrumb lokasi dan `locateFolder` dipindah ke komponen bersama dan dipakai juga oleh profil peserta; E2E baru `profiler-add-page.spec.ts`
- fix(simulasi): pencarian tab "Admin & Trainer" di riwayat KETIK, PDKT, dan Telefun kini juga mencocokkan nama peserta (sebelumnya hanya skenario dan pelaksana, sehingga sesi atas nama peserta seperti agent tidak ketemu); migrasi `20261209130000_practice_staff_history_search_subject` menambahkan `subject_name` ke `search_text` view `practice_staff_history` (kolom dan grant sama, service_role saja) beserta rollback dan baris README; label kotak cari "Cari pelaksana, peserta, atau skenario"; `practice-staff-history-api.spec.ts` diperluas dengan kasus cari nama peserta
- docs(profiler): catat migrasi `20261209120000_profiler_peserta_batch_name_restrict` sudah diterapkan ke produksi (readback: ON DELETE RESTRICT, tervalidasi, tercatat di riwayat migrasi)
- fix(db): migrasi `20261209120000_profiler_peserta_batch_name_restrict` mengubah FK `profiler_peserta.batch_name` dari `ON DELETE CASCADE` ke `ON DELETE RESTRICT` (tetap `ON UPDATE CASCADE`, nama constraint dicari dari kolomnya) agar database sendiri menolak menghapus folder, tim, atau tahun yang masih berisi peserta, beserta rollback dan baris README-nya; spec real-backend `profiler-folder-restrict-api.spec.ts`; pembersihan `monitoring-numbers-api.spec.ts` kini menghapus peserta sebelum folder karena tidak lagi bisa mengandalkan cascade
- fix(profiler): folder yang masih berisi peserta tidak bisa dihapus (keputusan Fajar): `DELETE /profiler/folders/:id` dan `DELETE /profiler/years/:id` kini menolak 409 `FOLDER_NOT_EMPTY` bila folder beserta subfoldernya, atau folder tahun itu, masih berisi peserta, dan tidak lagi menghapus baris peserta sendiri (dulu menghapus folder ikut menghapus peserta dan, lewat cascade, seluruh temuan QA mereka; menghapus tahun atau tim juga ikut menghapus isi di bawahnya); folder tak dikenal 404 dan galat lain tidak lagi dikirim mentah sebagai 400; dialog hapus folder di web pindah ke `DeleteFolderDialog` dengan satu reducer status, tidak menawarkan tombol hapus untuk folder berisi, dan menampilkan penolakan backend di dialog menggantikan `alert()`; `quotedInList` dipindah ke `postgrest-filters.ts`; spec baru `profiler-folder-delete-api.spec.ts` (dipasang di CI) dan `profiler-folder-delete.spec.ts`
- feat(profiler): edit peserta menjadi satu halaman sesuai mockup tahap 2: tab diganti lima bagian yang terlihat sekaligus dengan navigasi "Bagian formulir", bilah simpan menempel di bawah dan menghitung perubahan, baris Folder "Tim › Folder" dengan Pindah folder, label "Email OJK"/"No. telepon aktif"/"Jenis kelamin", galat nama di bawah isian, lokasi "… › nama › Edit", dan hapus lewat dialog konfirmasi (menggantikan `confirm()`, galat hapus tampil di dialog dan peserta tidak hilang); peringatan NIK OJK ganda di tahun yang sama lewat endpoint baru `GET /profiler/peserta/nik-check` (`profiler.write`, hanya `id, nama, batch_name`, maks 5, tidak memblokir simpan, gagal cek ditulis jujur); spec baru `profiler-edit-page.spec.ts` dan `profiler-nik-check-api.spec.ts` (dipasang di CI), satu baris baru di matriks akses, dan mock `nik-check` ditambahkan ke spec tahap 2 karena form Edit kini memanggilnya
- feat(profiler): profil peserta mengikuti mockup tahap 2: lokasi "KTP / Profiler {tahun} › tim › folder › nama" menggantikan tautan "Kembali ke {folder}", kepala dengan NIK OJK dan baris "Bergabung di 157 sejak …", grup sebelumnya/"n dari m"/berikutnya, tombol "Edit profil" (dulu "Edit"), data dalam satu kartu berbagian (folder "Tim › Folder", kontak darurat dan rekening digabung), dan kolom samping "Ringkasan" berisi Akun aplikasi, Kualitas (SIDAK) dengan tautan "Buka Analisis QA", dan Catatan; data sensitif tetap terbuka; KTP saya memakai kartu yang sama; target aksi 44px; E2E baru `profiler-profile-page.spec.ts`, dan spec lama disesuaikan untuk nama tombol dan tautan yang memang diganti; komentar `ProfilerPersonSearch` yang masih menyebut endpoint lama diperbaiki
- feat(profiler): kotak "Cari nama peserta" memakai endpoint khusus `GET /profiler/peserta/search?q=&year_id=` menggantikan `GET /peserta?search=` yang mengirim semua kolom (termasuk KTP, NPWP, rekening, alamat) tanpa batas baris dan membaca `%`/`_` sebagai wildcard: hanya `id, nama, jabatan, batch_name`, hanya folder tahun yang diminta, maksimal 20 baris dengan `total` (hasil terpotong diberi tahu di UI), wildcard di-escape, scope leader dipertahankan; filter di tab Peserta diberi nama "Filter folder ini" agar tidak tertukar dengan pencarian global; spec API baru `profiler-people-search-api.spec.ts` (dipasang di CI) dan satu baris baru di matriks akses
- feat(profiler): workspace KTP memakai strip tim + chip folder di atas konten menggantikan panel kiri `w-72` dan sheet "Pilih folder": ganti tim satu klik (membuka folder pertamanya, atau tim itu sendiri bila tanpa subfolder) dan ganti folder satu klik; kotak "Cari nama peserta" global (combobox) mencari di semua folder tahun aktif lewat `GET /profiler/peserta?search=` (scope leader tetap dari backend), menampilkan "tim › folder", dan membuka folder beserta profil peserta (`?batch=&participant=`) dengan pesan terpisah untuk kurang dari 2 huruf, memuat, kosong, dan gagal; pengelolaan folder (tambah, ubah nama, duplikat, hapus) pindah ke laci "Kelola folder" untuk penulis; ekspektasi spec lama yang terikat panel kiri diperbarui karena layout memang diganti; E2E baru `profiler-team-switcher.spec.ts`
- fix(sidak): Jadwal shifting mengikuti modern web guidance: tab Hari ini/Kalender terhubung ke `role="tabpanel"` (menggantikan section ber-`aria-label`), `role="region"` ganda di tabel harian dan matriks kalender dihapus, tab dan tombol bulan menjadi 44px, `aria-label` di `<span>`/`<dl>`/`<dd>` diganti teks sr-only, satu live region terpusat yang diumumkan setelah pengguna berhenti mengetik (menyebut bulan di Kalender) menggantikan dua `aria-live` per ketikan, "Bulan jadwal" menjadi label grup, input tanggal dan cari nama 16px di ponsel agar iOS tidak memperbesar halaman; di Hari ini "Cari nama" dan "Bagian layanan" dipindah ke kanan seperti Kalender; dua E2E baru di `sidak-jadwal-shifting-access.spec.ts`
- feat(sidak): Jadwal shifting format Hari ini punya kolom "Cari nama" (penyaringan di klien, berjalan bersama filter bagian layanan, tanpa request baru) memakai komponen yang sama dengan Kalender; kontrol filter dibungkus `<search>`, tanggal dikirim lewat `<form>` + tombol submit (Enter bawaan browser, `aria-label` ganda dihapus), kolom cari nama tanpa autocorrect/kapitalisasi, ringkasan Kalender "—contains" diganti "— nama memuat", dan select Bagian layanan disejajarkan tinggi (44px) dan labelnya dengan kontrol lain; E2E baru ditambahkan di `sidak-jadwal-shifting-today.spec.ts`
- feat(sidak): Periode QA menjadi kalender tahunan: tiap tahun 12 kotak bulan (Januari–Desember) yang mengisi lebar konten dengan jumlah kolom mengikuti container query (2/3/4/6); bulan kosong ditambah dengan satu klik "Tambah {bulan tahun}" menggantikan form Bulan/Tahun dan pesan duplikat, bulan berisi menampilkan jumlah temuan dan bar relatif, tombol hapus hanya muncul untuk bulan yang boleh dihapus, bulan berjalan bertanda "Bulan ini", dan "Buka tahun" menampilkan tahun lain dalam rentang lama; ekspektasi E2E `sidak-periods.spec.ts` ditulis ulang karena tata letak dan alur tambah memang diganti
- feat(sidak): ⓘ "Tentang skor ini" kini ada di ketiga skor bulanan detail agen (Bahan coaching, "Skor {bulan}" di sidebar, kartu detail bulan) lewat satu komponen `ScoreSourceInfoTip`, dengan teks: skor SuperApp = rata-rata 5 tiket dengan pengurang skor terbesar, sedangkan Control Monitoring QA memakai tiket pilihan internal QA; catatan dasar peringkat juga dihapus dari ekspor HTML Statis/Interaktif
- fix(sidak): teks ⓘ "Tentang skor ini" di Bahan coaching kini menyebut alasan beda angka: tiket yang masuk rekap QA dipilih berdasarkan keputusan internal QA

## 2026-12-08

- feat(sidak): detail agen: catatan dasar peringkat ("Semakin tinggi peringkat…") di sidebar dihapus, dan skor di "Bahan coaching" diberi tombol ⓘ "Tentang skor ini" (hover/ketuk) yang menjelaskan skor dihitung SuperApp dari data temuan SIDAK sehingga bisa berbeda dengan skor di rekap QA; ekspektasi E2E catatan peringkat yang selalu terlihat dibalik karena memang diganti
- feat(sidak): baris agen Forecast: kolom "vs biasanya" menjadi "vs rata-rata lama" dengan nilai bersatuan ("+0,8 temuan") dan penjelasan di `title` (selisih terhadap rata-rata bulan sebelum 3 bulan terakhir, penentu tab Memburuk/Membaik); kolom "Tren" menjadi "Tren temuan"; `docs/design.md` disesuaikan
- feat(sidak): Forecast tidak lagi menampilkan kalimat status penjelasan AI ("Data berubah sejak penjelasan AI terakhir…", "Penjelasan AI belum dibuat…") di bawah kesimpulan, dan isi "Cara membaca perkiraan" (metode · bulan data · horizon · periode terakhir, penjelasan proyeksi AI) langsung tampil di bawah grafik tanpa `<details>`; `docs/design.md` disesuaikan
- style(sidak): tab Prioritas agen di Forecast (Memburuk, Membaik, Stabil/stagnan, Pantauan) tanpa titik warna status; warnanya tidak dipakai di baris agen sehingga hanya hiasan, tab aktif tetap ditandai warna label dan garis bawah
- fix(sidak): catatan metode di bawah grafik Forecast kini hanya menyebut "SES (Simple Exponential Smoothing) atau pemulusan eksponensial sederhana" dan "Sebelum 8 Desember 2026: regresi linear sederhana"; jumlah data di baris agen, "Cara membaca perkiraan", dan panel penjelasan proyeksi ditulis dalam "bulan" (mis. "3 bulan · s.d. Nov 26"), bukan "titik"
- fix(sidak): panel "Parameter yang bergerak" di Forecast tidak lagi menyisakan kolom kosong di desktop: jumlah kolom mengikuti jumlah kelompok yang tampil, dan bila hanya satu kelompok barisnya dibuat dua kolom dengan ringkasan 6 baris
- feat(sidak): baris agen di Prioritas agen (Forecast) memakai kolom sejajar di desktop dengan header Agen, Temuan (terakhir → prediksi), vs biasanya, Skor, Data, dan grafik kecil tren temuan per bulan sampai prediksi; di layar sempit nama + grafik kecil di atas, tiga angka sebaris, lalu baris data; angka memakai format Indonesia dan label status berulang di tiap baris dihapus
- feat(sidak): di bawah grafik Tren layanan Forecast tampil catatan metode (pemulusan eksponensial, artinya, dan bahwa sebelum 8 Desember 2026 dipakai regresi linear beserta alasan penggantiannya); teks memuat forecast agen tidak lagi menyebut "regresi"
- feat(sidak): angka proyeksi Forecast (kesimpulan, grafik, parameter) selalu dihitung dari data terkini lewat `series` di lookup, juga saat snapshot belum ada atau usang, sehingga pindah layanan, tim, atau bulan tidak lagi membuat proyeksi kosong; Perbarui memanggil `POST /sidak/dashboard/forecast/refresh-all` yang membuat ulang penjelasan AI filter terpilih dan melengkapi semua layanan × tim yang punya data (snapshot segar dipakai ulang, admin dan trainer berbagi); kalimat status kini menyebut penjelasan AI, dan ekspektasi E2E lama (kalimat "Data berubah…", Perbarui = lookup `forceRefresh`) disesuaikan karena perilakunya memang diganti
- test(sidak): kontrak state forecast Dashboard SIDAK (label data usang, Perbarui Prediksi memaksa refresh, "Garis proyeksi" tanpa lookup ulang, proyeksi lama dibuang saat data berubah, prediksi Total + satu parameter) kini dibuktikan `sidak-dashboard-forecast-state.spec.ts` (hermetik); unit test `sidak-dashboard-forecast-state.test.tsx` yang ketujuh test-nya gagal sejak redesain SIDAK (`folders is not iterable`) dihapus
- docs(sidak): tandai tasklist rencana redesain Forecast (kesimpulan, parameter, agen bertab) selesai
- style(sidak): rapikan Forecast setelah audit desain: kalimat kesimpulan lebih besar dari angka kunci, label "Perkiraan ({bulan})", baris status data hanya saat usang atau belum ada, label tab agen netral dengan hover dan pudar tepi di layar sempit, baris agen di tab tanpa lencana status berulang dan nama agen `h3`, "Kembali ke total" bergaya ghost, baris parameter tanpa efek skala saat ditekan
- feat(sidak): "Prioritas agen" di Forecast memakai tab Memburuk (bawaan), Membaik, Stabil/stagnan, Pantauan dengan jumlah per tab, menggantikan empat lajur berdampingan dan area gulir desktop; ekspektasi E2E tata letak lajur lama ditulis ulang ke tab karena memang diganti
- feat(sidak): Forecast menampilkan panel "Parameter yang bergerak" dari forecast per parameter di snapshot: kelompok naik/turun/hampir tetap menurut arah API, urut besar perubahan, maks 3 baris per kelompok dengan sisanya disebut nama, tombol "Lihat semua", dan klik baris memilih parameter di grafik
- feat(sidak): Forecast dibuka dengan kalimat kesimpulan ("Temuan {layanan} diperkirakan … sekitar {kisaran} per bulan hingga {bulan}") dan strip angka kunci (periode berjalan berwarna amber, hanya angka); grafik menampilkan satu seri lewat pemilih "Tampilkan" dengan "Kembali ke total" dan pita kisaran untuk parameter terpilih, menggantikan chip seri, batas 2 seri, dan toggle prediksi; metode dan insight AI pindah ke `<details>` "Cara membaca perkiraan"; titik periode berjalan di grafik tren berwarna amber di semua halaman; ekspektasi E2E tata letak lama (chip seri, `forecast-summary`, insight yang langsung terlihat) disesuaikan karena memang diganti
- feat(sidak): grafik tren total (Forecast, Dashboard SIDAK, Beranda) menampilkan pita "Kisaran perkiraan" di sekitar garis proyeksi, lebarnya `expectedError` (galat backtest) per titik, mulai selebar nol di titik aktual terakhir; tooltip bulan proyeksi menampilkan `lo–hi`, legenda menyebutnya, dan pita tidak muncul untuk parameter atau saat `expectedError` null
- test(sidak): kontrak penjelasan AI forecast (satu panggilan per snapshot, model forecast, tiga blok parameter menurut arah) kini dibuktikan `sidak-forecast-method-api.spec.ts`, dan forecast agen untuk leader (403 tanpa scope, hanya peserta dan layanan yang disetujui) dibuktikan `access-scope-api.spec.ts`; tiga unit test lama yang menguji hal sama dihapus, dan `sidak-dashboard-forecast.test.ts` me-mock pemuat kebijakan model/thinking AI sehingga tidak lagi timeout menunggu Supabase
- test(sidak): hapus dua unit test forecast agen yang memeriksa aturan regresi lama (slope ±0,5, satu periode = Pantauan); kontrak penggantinya dibuktikan `sidak-forecast-method-api.spec.ts` dan `sidak-forecast-periods-api.spec.ts`
- test(sidak): spec Dashboard insights mengunci jam browser ke 15 Juni 2026 (data fixture April–Mei, proyeksi Juni–Agustus) sehingga tidak gagal di Desember saat rentang default menjadi "Semua bulan"; ikut menyesuaikan dua assertion usang yang sebelumnya tertutup kegagalan itu (request heatmap dengan `mode` di akhir query, label bar hari yang kini memuat persentase)
- feat(sidak): forecast layanan dan agen memakai exponential smoothing (α 0,4) menggantikan regresi linear, sesuai backtest prod Jan–Nov 2026; arah Membaik/Memburuk hanya muncul bila pergeseran level melebihi galat backtest, agen < 3 periode masuk Pantauan, API mengirim `expectedError` per titik proyeksi, `findingsSlope` menjadi `findingsTrend`, dan snapshot lama dianggap usang
- fix(deps): override unzipper ke 0.12.5 (GHSA-2756-j7rr-9464, jalur exceljs) supaya `pnpm audit --prod` di CI lolos lagi
- test(sidak): spec stub periode Forecast mengisi `OPENAI_API_KEY` dummy seperti spec stub lain, sehingga api-e2e CI tidak crash lagi tanpa `.env.local` dan deploy Coolify untuk perubahan forecast tidak di-skip

## 2026-12-07

- test(sidak): pastikan skenario filter tim Forecast selalu memulai dari rentang sebelum Desember dan memasang locator tombol Semua bulan yang tepat
- fix(sidak): forecast hanya memakai periode QA selesai, menutup Desember pada akhir tanggal 15 WIB, dan menandai periode berjalan dengan titik terpisah
- test(sidak): harness hermetic Heatmap (analytics polish) me-mock `GET /sidak/heatmap/time-profile`, dan test Dashboard menunggu `/sidak/heatmap?` karena `mode` kini di akhir query; 7 test yang gagal sejak `3e49f084` lulus lagi
- fix(sidak): Heatmap kembali menyatakan terang-terangan bila rentang bulan/tim dari cakupan bersama diabaikan (hilang di redesign distill), dan penyebut "Hari dengan temuan" memakai jumlah hari kalender tahun itu
- fix(sidak): Heatmap "Per hari" dan "Profil waktu temuan" jadi grup berlabel, bukan landmark region; tabel jam diberi nama lewat `<caption>`; bar hari Dashboard tanpa tooltip `title` yang mengulang angka
- fix(sidak): durasi Call di Heatmap tampil sebagai empat bar kategori yang selalu terbuka (bukan satu garis tipis terlipat); bar hari, jam, dan durasi menjadi daftar beraksesibilitas tanpa `title`, angka per kategori jam terlihat, tombol ⓘ terbuka juga saat hover, petunjuk kalender bisa dibuka lewat ⓘ (mengikuti modern-web-guidance)
- feat(sidak): pangkas teks halaman Heatmap dan tab Heatmap detail agen — satu peringatan volume + tombol ⓘ, strip angka menggantikan narasi dan 7 kartu insight, bar hari horizontal, jam per layanan sebagai bar bertumpuk (klik memilih layanan), durasi Call dilipat pada semua layanan; E2E heatmap diperbarui ke kontrak tampilan baru
- docs(deployment): web produksi utama di VPS (`trainerssuperapp.my.id`); Vercel hanya cadangan saat VPS terganggu
- chore(agents): tolak unit test baru tanpa persetujuan dan spec API yang tidak terdaftar di proyek Playwright (`scripts/check-agent-rules.mjs`), dan minta konfirmasi sebelum `git stash`/`reset --hard`/`clean`; ketiganya pola gagal yang muncul di eval ablasi teks agent
- docs: hapus bagian dokumen domain yang mengulang kode, sudah usang, atau berupa riwayat fase (architecture, modules, database, auth-rbac, deployment, design, SIDAK, telefun; ±691 KB → ±73 KB); bagian aturan bisnis dan kontrak tetap
- chore(agents): ganti aturan prosa agent dengan pemeriksaan otomatis (`scripts/check-agent-rules.mjs` di pre-commit dan CI, lint akses Supabase langsung dari web, hook perintah dan edit-penilai) lalu pangkas AGENTS.md, AGENT_WORKFLOW.md, dan skill ke aturan yang tidak bisa dicek mesin
- chore(gitignore): abaikan penanda sesi `.taste-skill/`
- style(pdkt): rapikan format Prettier di `PdktStageNav`, `PdktIdentityTab`, dan `pdktSettings` tanpa perubahan perilaku
- feat(simulasi): riwayat latihan hanya-baca lintas akun Admin dan Trainer di KETIK, PDKT, dan Telefun (view `practice_staff_history` + rollback)
- feat(pdkt): rombak halaman awal dengan menu di header, contoh telaah interaktif, profil aspek, tindak lanjut, dan saringan hasil terbaru
- fix(simulasi): aksesibilitas landing KETIK dan Telefun (penanda tab berbentuk garis, cincin fokus tab dan panel, tab contoh di ponsel, Home/End, tabel bisa digeser keyboard, gerak `motion-safe`) lewat komponen bersama `components/simulation/landing`
- feat(telefun): rombak halaman awal Telefun mengikuti KETIK (menu di header, Contoh telaah statis bertab, kartu Progres latihan dengan profil enam aspek suara, saring "Perbaiki dulu"); `TelefunStageDemo` dihapus
- fix(ketik): kartu Progres latihan di halaman awal KETIK mengikuti tema (putih bergaris di tema terang), bukan lagi pita gelap di kedua tema
- feat(ketik): menu modul KETIK pindah ke header aplikasi, sebaris dengan breadcrumb, lewat slot `HeaderActions`
- feat(ketik): rombak halaman awal KETIK (bar menu modul, Contoh telaah interaktif, pita Progres latihan dengan profil lima aspek, saring "Perbaiki dulu") dan tambahkan `aspects` ke ringkasan riwayat
- feat(simulasi): Unduh PDF telaah KETIK, PDKT, dan Telefun mencetak tampilan aplikasi lewat dialog cetak, menggantikan PDF jsPDF
- feat(telefun): kembalikan catatan nada per giliran (varian C) untuk konsumen marah dan pasrah, tanpa kata aksi

## 2026-12-06

- docs(telefun): hasil spike contextUpdate Gemini Live (diterima, tidak memicu jawaban, tidak bocor) dan skrip spike-nya
- fix(telefun): hapus kata aksi nonverbal dari prompt konsumen dan beri warna suara pada kode hold, diam, dan pamit
- docs(telefun): plan konsumen Live sehidup varian C tanpa kebocoran arahan (bersihkan kata aksi, spike contextUpdate)
- docs(telefun): hasil Task 0 cascade TTS — gerbang latensi gagal (p50 11,3 dtk vs Live 1,2 dtk), eksperimen berhenti; tambah skrip spike `scripts/telefun/cascade-ab.ts`
- docs(telefun): catat keputusan admin-only, Gemini 4 Neon, ambang latensi, dan kandidat fallback TTS di plan cascade
- docs(telefun): plan uji coba mesin suara LLM teks + TTS ber-tag vs native audio
- feat(ai): enable Gemini 4 Neon for Penilaian Telefun (`telefun_assessment`)
- fix(ai): urutkan pilihan model AI dari yang terbaru di aplikasi
- fix(sidak): hapus PDF A4 dari unduhan laporan detail agen

## 2026-12-05

- perf(telefun): persingkat ambang hening VAD Hardcomplain di Gemini 4 Live
- feat(telefun): perbarui konteks Hardcomplain setelah hold lama di Gemini 4 Live
- fix(telefun): pertegas arahan vokal dan dialog konsumen Hardcomplain
- fix(telefun): kurangi kebocoran arahan internal dan buat respons konsumen lebih natural
- fix(deps): pin minimatch 11.0.10 for serve-handler and record the exceljs glob 7 audit exception
- fix(web): reload once when a lazy chunk from an old build is missing after a redeploy

## 2026-12-04

- feat(ai): add Gemini 4 Neon for KETIK, PDKT, and Telaah
- fix(sidak): use service hours for non-Call agent slides
- docs(workflow): clarify wording for changelog entries
- fix(deps): pin DOMPurify 3.5.0 to clear the production audit
- feat(sidak): chart service duration for every month in long agent slide decks
- feat(sidak): show every month and a year-long heatmap in agent audit slides
- feat(sidak): add editable PPTX and widescreen PDF slides to agent report exports
- fix(deps): pin DOMPurify 3.4.18 to clear the production audit
- feat(telefun): configure Gemini 4 Live thinking level in Monitoring
- feat(telefun): add Gemini 4 Live as a selectable voice model

## 2026-12-03

- fix(sidak): count QA period usage in one database request
- chore(deps): update ESLint to 10.16.0 and Prettier to 3.10.1
- test(api): cover blocked accounts and untrusted user headers in rate-limit E2E

## 2026-12-02

- fix(api): rate limit signed-in requests per verified user instead of per IP, so trainers sharing one office IP each get their own 200 requests per minute; requests that never sign in stay capped per IP
- feat(ketik): make the AI consumer read like a person: one of four anger styles per angry session, no reviewer words like "template", a plain reply to the check-in question, usually one chat per turn, loud only at the peak, and a tone that eases when the agent is specific and honest
- fix(ketik): attach forgotten proof only when an agent sentence asks for it in this chat, not when the agent says to bring proof to the police, a bank or a portal, and never add a fourth chat or edit the consumer's text to attach it
- docs(ketik): add a step-by-step plan to make the KETIK AI consumer read like a person and to stop the attachment guard sending proof the agent asked for elsewhere
- ci(deploy): call the Coolify deploy webhook with POST, which Coolify now requires, and fail the deploy job unless api-image, web-image and telefun-image each come back with a queued deployment
- fix(deps): pin patched cross-spawn 7.1.2, minimatch 11.0.9 for serve-handler, and ws 8.23.1 for Telefun and @google/genai so the production dependency audit passes again
- ci(deploy): build the Coolify images automatically after CI passes on main, tag them with the commit CI checked, and ask Coolify to redeploy api-image, telefun-image and web-image through the deploy webhook once both images are pushed

## 2026-12-01

- docs(db): record that the Profiler photo, profiles, and prod-only function lockdown and the signup requested-role migrations are applied to production, with the readback, and correct the auth-rbac note that said postgres cannot change storage policies
- fix(auth): store the role a person picks when requesting access (agent, leader, or trainer) on their pending profile through the signup trigger instead of always agent, stop the web client from writing profiles, and drop the now-unused profiles self-insert policy
- fix(db): stop anyone with the anon key from listing Profiler photos, stop users from rewriting their own profile email or reading every profile as a leader, codify the signup self-insert policy, and remove anon access to prod-only functions and tables

## 2026-11-30

- docs(db): record that the SIDAK findings and Profiler read_all lockdown migration is applied to production, with the readback
- fix(db): drop the open read_all policy on SIDAK findings, Profiler participants and folders and restore read_admin_trainer so only admins and trainers can read them directly
- docs(db): bring the D5.1 snapshot note in the architecture doc up to the 41-signature service-role-only allowlist and name the module specs that also assert the denial
- test(db): add the AI model and thinking-level policy RPCs and the SIDAK qa_temuan year-version RPC to the exposed-function guard's service-role-only allowlist so db-guard-real-backend passes again
- docs(db): record that the SIDAK dashboard summary lockdown migration is applied to production, with the readback
- fix(db): close direct client access to the SIDAK dashboard summary caches and their refresh function so signed-in users can no longer read or wipe them
- docs(db): record that the activity_logs lockdown migration is applied to production, with the readback
- fix(db): close direct client access to activity_logs so signed-in users can no longer read, change or delete other users' activity logs
- feat(sidak): compare agent scores by audit month and show agents without audit records
- fix(sidak): start the heatmap Sore time group at 15:00 so 14:00–14:59 counts as Siang

## 2026-11-29

- docs(sidak): record the QADATA call duration m.ss rule, the Hermes nested-list KET/SEB parser fix, and the L2611065015 insert plus 43-row duration backfill in the heatmap time plan

## 2026-11-27

- fix(web): keep public filters, sign-in, and module previews usable on mobile
- feat(sidak): split Call heatmap durations into four groups
- fix(sidak): count findings of people who are SIDAK staff today in the months they were audited, across dashboard, ranking, and management report, while keeping them out of the active agent list, audit coverage, and both forecasts
- fix(sidak): pair the chat service with the renamed "Tim Digital Chat" folder
- docs(sidak): record the phantom-row rule version and rule indicator repair in the heatmap time plan
- feat(sidak): report monthly audit coverage in management Excel and PDF exports
- docs(sidak): record the May 2026 rule version and rule indicator repair and the open phantom-row gap in the heatmap time plan
- docs(sidak): record the Hermes sync's per-period rule version choice, the fail-closed period lookup, and the actual January–November time backfill path in the heatmap time plan
- docs(sidak): record Fajar's Phase 3 audit-coverage decisions (active-agent denominator, dashboard session unit, total-only coverage, ninth Excel sheet, compact PDF table)
- docs(sidak): record Fajar's decision that the Phase 3 audit-coverage target is 5 sessions per agent for every service

## 2026-11-26

- docs(sidak): record the approved Hermes parser unit tests and the fail-closed parse_dt fix, with proof that the January–November sync dry-runs are unchanged, in the heatmap time plan
- docs(sidak): close the heatmap time plan's in-app verification item against the rule-applied sheet profile, as Fajar decided
- docs(sidak): record that the production heatmap time profile matches a read-only recount of the same filters cell for cell in the heatmap time plan
- docs(sidak): record the January–November sheet text, score, and indicator sync, the Hermes 13-digit Instagram ticket parsing, the duplicate-key hold in the sync, and the data-level profile check in the heatmap time plan
- docs(sidak): record the per-ticket service time apply, the six wrong-date fixes, the eight new finding inserts, and the 77-row indicator comparison report for QA in the heatmap time plan
- docs(sidak): record the January–October service time and call duration backfill, the reversed service date fix, and the per-ticket matching dry-run in the heatmap time plan
- docs(sidak): record the November full sync, the service-before-sample date order rule, and the January–October time backfill dry-run in the heatmap time plan
- docs(sidak): record the Hermes daily sync carrying service time and call duration, and the scoped November 2026 fill, in the heatmap time plan
- docs(sidak): record the production apply of the service time and call duration migration and close the heatmap time plan's release gate
- feat(sidak): store optional service time and call duration on QA findings and display per-service time profiles in the Agent heatmap and input/edit/import flows
- docs(sidak): stop treating the 20 off-hours chat tickets as a backfill blocker in the heatmap time plan, since their NULL-and-report rule is already set, and leave only the date-only JAM cell for QA
- docs(sidak): drop email, CSO, and BKO from the heatmap time analysis plan and limit stored service time to chat, pencatatan, and SLIK with a database CHECK
- docs(sidak): record that email JAM meaning differs per QA officer rather than by date, store no email time for existing data, and enable it only once QA standardizes on reply time in the heatmap time plan
- docs(sidak): record in the heatmap time plan that email JAM switched from distribution time to reply time, and use only reply time from a validFrom date (provisionally 2026-09-01) so the two meanings never mix
- fix(sidak): replace heatmap focus shadows with two-tone outlines and clarify theme defaults
- fix(sidak): finish agent detail audit for color tokens, headings, dialog focus, and loading feedback
- fix(sidak): restore keyboard tab entry, forced-colors selection, native scrolling cues, and table captions in agent detail
- fix(sidak): enlarge agent detail touch targets and reveal the active tab without scrolling the page
- fix(sidak): make agent detail tabs manually activated, expose keyboard-scrollable tables, and provide a named trend chart with readable monthly totals
- fix(sidak): give heatmap calendar cells a 24px target pitch on every pointer and expose the calendar as an ARIA grid with weekday rows and aria-selected day cells
- fix(sidak): make the heatmap calendar one tab stop with arrow-key, Home, and End navigation, and keep its intensity colors, selection, and focus visible in forced-colors mode
- fix(sidak): keep the heatmap 0-finding cells visible against the card in the dark theme
- fix(sidak): give the heatmap selected and focused day a two-tone ring that keeps 3:1 contrast on the darkest and lightest cells in both themes
- fix(sidak): raise the heatmap calendar month, weekday, and day-number labels to the 12px text floor
- fix(sidak): widen compact heatmap cells to a 24px touch pitch on coarse pointers and make the "Tampilkan tanggal" text toggle its switch
- feat(sidak): show the heatmap calendar as a compact continuous year grid by default, with a "Tampilkan tanggal" switch for day numbers and per-month gaps
- docs(sidak): set chat operating hours to 07:45–16:50 in the heatmap time plan and treat only 13-digit tickets as Instagram comment replies when chat JAM falls outside them
- docs(sidak): treat off-hours chat JAM by ticket format in the heatmap time plan, keeping non-`L` tickets as Instagram comment replies and holding `L` tickets for QA review instead of guessing AM/PM
- docs(sidak): close the heatmap time plan's open questions (SLIK JAM is service time, column G date and column H JAM are the same event, no AHT target) and keep chat JAM outside operating hours as NULL plus a report instead of guessing AM/PM
- docs(sidak): record in the heatmap time plan that email JAM is the leader-to-agent distribution time and CSO/pencatatan JAM is the ticket creation time, label each service's time in one map, and drop the cross-service hour matrix

## 2026-11-25

- docs(sidak): plan service-time and call-duration findings for the SIDAK heatmap, with the JAM meaning for email/CSO/pencatatan held as a gate before the production migration
- fix(sidak): round weekday-bar percentages, hide them on days without findings, and give the count stronger weight than the percent
- feat(sidak): show each weekday's share of the week's findings as a percentage next to its count in the weekday bars
- feat(telefun): take Telaah agent turns from the post-call agent-recording transcript instead of Gemini Live, and count a standalone "ee" as a filler word
- fix(telefun): label the call controls Hold/Unhold and Mute/Unmute instead of the awkward Tahan/Bisukan copy
- chore(agent): let a single read-only SELECT/WITH execute_sql on production ask for approval instead of being denied by guard-remote
- feat(telefun): add an offline script that scores Live and post-call agent transcripts against manual references (WER)
- refactor(telefun): share the Gemini transcription config between server and web setup
- fix(telefun): retire Gemini 3.0 Flash Live as a selectable model and keep it as readonly history
- fix(telefun): keep Gemini Live transcripts whole, language-hinted, and free of leaked directions
- feat(sidak): add leader, critical, follow-up report sheets and executive PDF
- feat(sidak): ship compact SIDAK conclusion strip
- fix(sidak): enforce leader service scope on data reports
- fix(sidak): make showArchived actually filter archived/soft-deleted peserta
- docs(sidak): document leader service scope and 403s for SIDAK report endpoints in auth-rbac

## 2026-11-24

- docs(sidak): point SIDAK logic source-of-truth at 001_sidak_core.sql and packages/types/src/sidak.ts

- docs(sidak): plan management reports (Excel/PDF, monthly to yearly, team and leader rollups) for reports-data

- feat(sidak): add management report (POST /sidak/reports/management) with Excel export — monthly/quarter/semester/year/YTD/custom presets, Ringkasan, Rekap Tim, Rekap Agen, Pareto, Detail Temuan, dashboard-parity totals

## 2026-11-23

- feat(web): redirect trainers-superapp.vercel.app to trainerssuperapp.my.id

- docs(deploy): note that the old Coolify Nixpacks resources were deleted

- docs(deploy): record that Coolify production now runs the GHCR image resources

- feat(deploy): build API/Telefun and Web images on GitHub Actions and push to GHCR for Coolify

- chore(gitignore): keep local Cloudflare security-audit notes out of the public repo

- docs(plans): close the Supabase egress reduction plan and track it

- chore(eslint): block removed useApi wrapper imports through any path, including the @ alias

- docs(claude): point to the hook scripts instead of listing each hook

- docs(plans): close the SIDAK temuan row-cache plan and track it

- test(e2e): wait for the hermetic shell route by pathname so normalized search params do not time out

- test(e2e): stub the ai_thinking_policy read in the no-backend API specs

- fix(web): ignore Enter that confirms IME composition in chat and profiler inputs

- fix(web): follow the system color scheme and apply the theme before React loads

- docs(db): record the production apply of the qa_temuan year versions

- perf(sidak): validate year-row cache with per-year change versions

- feat(ai): configure Gemini thinking levels per use case

## 2026-11-22

- fix(eslint): stop flagging the gemini-live transport name as a model id

- chore(eslint): reject model ids outside registries

- chore(eslint): route AI SDK imports through usage wrappers

## 2026-11-18

- feat(ai): add SumoPod Claude Sonnet 5.5 and Claude Opus 5.5 as selectable text models

- feat(ai): add SumoPod GPT 6 Luna and DeepSeek V4.1 Flash as selectable text models (not Telefun)

- feat(ketik): show message times to the second and response times in Telaah

- docs(ketik): record the deferred-replies migration applied to production

- fix(ketik): defer consumer replies and preserve the quiet window

- fix(ketik): allow longer scenario image descriptions

## 2026-11-17

- test(ketik): reapply later migrations in rollback round trips and guard the list

- docs(ketik): record the consumer_close migration applied to production

- docs(ketik): mark the implicit-state plan done locally

- refactor(ketik): centralize consumer close transitions

- refactor(ketik): centralize scenario editor image-read lifecycle

- docs(ketik): order the consumer_closed migration checks around the pinned rollback test

- docs(ketik): keep scenario editor open state single-sourced in the implicit-state plan

- docs(ketik): correct the consumer_closed guard facts in the implicit-state plan

- docs(ketik): plan removing the scenario-editor and consumer_closed implicit state machines

- fix(ketik): abort provider work when the review worker gives up a claim

- docs(ketik): keep the external lease-loss fence test unchanged in the R3 plan

- docs(ketik): approve changing the second late-provider deadline test in the R3 plan

- refactor(ketik): name chat recovery completion for both recovery paths

- docs(ketik): plan review-deadline provider cancellation and W1/W2 review follow-ups

- refactor(ketik): derive settings save guards from reducer snapshot

- refactor(ketik): move legacy chat turn lifecycle into reducer

- docs(ketik): plan moving the last client lifecycle decisions from refs into reducers

- fix(ketik): keep a loading review result when a newer status refresh fails

- fix(ketik): fence same-run review status reads so late polls cannot replace results

- docs(ketik): audit review polling races and lifecycle ownership

- refactor(api): use one promise to guard graceful shutdown

- fix(ketik): keep release promise in host state and expose faulted health

- refactor(ketik): derive review worker shutdown outcome from host state and reject illegal transitions

- chore(agents): add verify skill, Verified commit trailer gate in observe mode, zero Playwright retries, and flaky-test and three-round escalation rules

- docs(ketik): align review troubleshooting and lease guidance with current worker behavior

- fix(ketik): bound deadline review release and make worker host lifecycle explicit

- docs(ketik): record authorized target apply of the review job transition migration

## 2026-11-16

- refactor(ketik): centralize review job status transitions with guarded SQL updates

- docs(ketik): record authorized target apply of the session status transition migration

- refactor(ketik): centralize backend chat status transitions with guarded SQL updates

- docs(agents): allow subagents whenever the agent judges them needed instead of only on explicit request

- fix(ketik): preserve pending goodbye responses during expired chat resume

- refactor(ketik): make usage display and PDF download lifecycles explicit and fence stale session results

- refactor(ketik): make assignment, history actions, CSV export, and replay playback lifecycles explicit

- refactor(ketik): centralize client session, chat, and review lifecycles in explicit reducers and keep failed response recovery manual and idempotent

- feat(profiler): upload participant photos through a validated API route instead of writing to Supabase Storage from the browser, and record the Telefun recording upload as the one approved direct frontend Storage write

- docs(deployment): bring the deployment guide under Prettier (table padding only) and spell out a prose "+" that Prettier would have turned into a list item

- docs(architecture): correct the frontend-to-Supabase edge to Auth plus the two legacy Storage uploads (no Realtime), drop the duplicated Gemini Live edge, and re-run Prettier on the rollback index and database doc

## 2026-11-15

- test(e2e): bring the Telefun playback and SIDAK HTML report specs under 1,000 lines by moving the AudioWorklet input test and the print tests into focused files

- test(e2e): expect Gemini 4 Hydrogen as the third KETIK and PDKT model choice, unselected by default, in the model-picker specs

- test(e2e): split the 1,172-line EFEK spec into session, summary, and exclusion/export files with a shared harness

- test(e2e): split the 14 E2E specs above 1,100 lines into focused files with one shared helper per original spec, keeping the listed tests identical and repeating file-level setup in each file

- docs(skills): let the TDD skill use the read-only Explore and log-reader agents for broad searches and long logs without asking

- docs(agents): move the auto-updated session learnings block out of AGENTS.md into the gitignored handoff notes

- perf(sidak): share one cached year of temuan rows across the dashboard, trend, and agent directory so repeated reads within 60 seconds stop rescanning qa_temuan, with scope applied per request and the existing write hooks clearing it

- fix(deps): patch Hono and its Node adapter across production paths

- test(ci): align Telefun fixtures and isolate the idle database probe

- fix(monitoring): derive active AI pricing and task choices from selectable models

- feat(telefun): enable Hydrogen assessment and hide database errors

- fix(telefun): simplify annotation schema and verify Hydrogen replay annotations

## 2026-11-14

- test(telefun): record bounded Hydrogen audio smoke and annotation failure

- docs(database): record production Hydrogen pricing migration

- feat(ai): add Gemini 4 Hydrogen alongside Gemini 3.8 Flash

- docs(database): record verified production apply of AI model policy migrations
- fix(monitoring): enforce model policy contracts and verify selected models end to end

## 2026-11-13

- feat(monitoring): add dynamic AI model policy per task and Monitoring Model tab with audit log
- docs(agents): record the Supabase egress probe and agent directory cache learnings in the auto-updated session block
- perf(sidak): cache the scored agent directory for 60 seconds so Home and the Agents page stop rescanning a year of temuan, with scope applied per request and local invalidation on temuan and peserta writes
- docs(database): record the production apply of the EFEK ↔ TNA plan link migration
- feat(tna): link EFEK training sessions to a TNA plan, prefill sessions from a plan, and show linked sessions on plan detail without changing the verdict

## 2026-11-11

- fix(sidak): show up to five largest score-deducting tickets in the agent coaching brief and copied summary
- docs(agents): record the leader single-folder Profiler learnings in the auto-updated session block
- feat(profiler): open a leader's only permitted KTP folder directly instead of the folder picker; leaders with several folders still choose
- refactor(home): remove the unused agent-summary endpoint, its service, type and real-backend spec
- feat(agent): drop Beranda for agents so /dashboard redirects to their own SIDAK and the nav holds only SIDAK, KTP, KETIK, Telefun and PDKT

- feat(agent): open the agent's own read-only SIDAK agent detail after login instead of the summary page, and add a slide view to KTP saya
- feat(agent): land agents on SIDAK saya after login and show their own KTP profile, both self-only and read-only
- feat(home): show the nearest participant birthday in the staff home attention list, renamed to Perlu perhatian

## 2026-11-10

- perf(telefun): remove the retired OpenAI WebRTC orphan sweep

- perf(sidak): cache SIDAK reference tables for 60 seconds with local invalidation on writes

- perf(ketik): back off the idle review worker poll and wake it on local enqueue

## 2026-11-09

- perf(sidak): fetch dashboard note text only for the focus parameter

- perf(sidak): count heatmap, trend, forecast, comparison, and EFEK findings from is_countable

- docs(db): record the production apply of the qa_temuan countability flag

- perf(sidak): add a generated countability flag with Unicode trim parity

- docs(kegiatan): record the production apply of the Knowledge Sharing and New Hire programs

- feat(kegiatan): add the Knowledge Sharing and New Hire programs

- chore(git): ignore the local .handoff/ session notes

- docs(db): record the production apply of the TNA foreign key indexes

- perf(db): index the ten TNA foreign keys flagged by advisor lint 0001 and add a catalog E2E guard

## 2026-11-08

- docs(lifecycle): record verified remote migrations

- fix(lifecycle): fence asynchronous workflows and verify recovery

- fix(access): make leader approval and group reassignment transactional with expected-status guards and safe conflict errors
- fix(auth): ignore late modal responses and navigation while still completing profile provisioning for an account already created
- fix(pdkt): persist reply drafts before send and retain them until acknowledged success, with single-flight confirmation
- fix(kegiatan): freeze saving drafts and serialize mutations so delayed writes cannot discard new edits
- refactor(telefun): centralize settings save/error phases without changing draft retry behavior

## 2026-11-07

- test(e2e): fix the seven pre-existing browser failures by mocking the agent home and Telefun month-count calls and running static-security only under its own static-server config

- docs(tna): record the full browser suite run after phase 6 with no new failures and seven pre-existing ones

- docs(tna): close phase 6 with the T5 review report and results, export, and badge sections in modules and auth-rbac docs

- feat(tna): add the Hasil rencana dashboard tab and the due plan badge in navigation, with a shared due-count mock in browser test harnesses

- feat(tna): add a printable HTML summary export on active, evaluating, and completed plan detail

- docs(agents): forbid new implicit state machines; lifecycle state uses one explicit status union with guarded transitions, and existing boolean-flag lifecycles are marked legacy

- feat(tna): add the effectiveness aggregate API over completed plans and the due plan count endpoint for the navigation badge

- style(tna): realign the phase 6 decision table after recording approvals

- docs(tna): approve phase 6 decisions K38-K43 and add the T0 discovery report

- docs(tna): close phase 5 with the T6 review report and catalog sections in modules, database, and auth-rbac docs

- docs(tna): record the phase 5 T4 read-only production check that found no SIDAK parameters without a master, so no backfill is needed

- feat(tna): add the program catalog tab with in-place create and edit forms, deactivation confirmation, uncovered clusters, and the program row on plan detail

- docs(tna): record the phase 5 catalog migration 20261107120000 production apply with read-only preflight and verification

- feat(tna): add the program catalog API (list with plan counts, uncovered clusters, create, edit, activate or deactivate) and show the activation program snapshot on plan detail

- feat(tna): add phase 5 program catalog writers and a frozen program snapshot on activation (migration 20261107120000 with paired rollback and real-backend E2E)

- docs(tna): add phase 5 T0 discovery report on program catalog consumers, seed, and schema

- docs(tna): cancel phase 4 because leaders get no TNA access, and approve phase 5 decisions K32-K37

- docs(archive): move the legacy superpowers specs and plans to docs/archive/superpowers so the disabled workflow no longer looks active

- ci(e2e): run the seven no-backend Playwright API projects (gate, rate-limit, consumer-email and language-evidence stubs, dev-database guard, subdomain robots, Gemini egress proxy) on every push and pull request

- docs(workflow): fix the focused E2E and typecheck commands agents use, mark the Supabase MCP as production, rename pr-ready to push-ready with push-to-main, let local bug fixes stay in Lane B, drop the Turborepo agent block, and block Git hook bypass

- docs(tna): record the phase 3 practice migration 20261104120000 production apply with read-only preflight and verification

- docs(tna): close phase 3 with the T5 review, share practice module labels between API and web, and document practice targets, the frozen snapshot, and the bounded service-role history read

## 2026-11-06

- feat(tna): add the practice targets section to the plan form and a practice progress section with live, frozen, and retryable states on the plan detail
- feat(tna): accept practice targets when creating or editing a draft plan, freeze server-computed practice progress at completion, and report it in the evaluation narrative

- test(sidak): type the mapped period summaries as rows in the agent-detail service-default E2E spec so the E2E typecheck passes again

## 2026-11-05

- docs(ops): record moving the Coolify GitHub App webhook to the HTTPS panel after the port 8000 block stopped auto-deploys

- fix(sidak): open agent detail on the agent's latest audit service for the year instead of a carried-over SIDAK scope service, so transferred agents show their newest service and a carried service with no audits no longer lands on an empty state

## 2026-11-04

- feat(tna): show live and frozen simulation practice progress on the plan detail, reading history through one bounded service-role module shared with SIDAK

- feat(tna): add phase 3 practice targets table, frozen practice snapshot, and guarded writers (migration 20261104120000 with paired rollback and real-backend E2E)

- docs(tna): add phase 3 T0 discovery report (simulation sources, RPC body changes, daily practice limit finding)

- docs(tna): record Fajar's phase 3 decisions K17–K24 (shared practice targets, both session sources, bounded service-role read, no agent view yet)
- docs(tna): plan phases 3–6 (simulation practice targets, leader read access, program catalog UI, effectiveness dashboard) with decisions K17–K43 for Fajar

- docs(telefun): note that too-short agent speech is now marked permanent and leaves the scoring queue
- fix(telefun): mark permanent scoring failures so the worker queue stops re-claiming them (no repeat Gemini transcription for too-short speech)
- fix(telefun): answer too-short agent speech with 422 AGENT_SPEECH_TOO_SHORT and show the reason in Telaah instead of a generic retry prompt
- fix(telefun): transcribe agent audio before assessment and compute speech metrics with rubric clamps and fenced retries
- docs(plans): plan a separate Gemini transcription pass for Telefun agent audio, with code-computed WPM and filler counts
- chore(deps): drop the stale ecc-universal allowBuilds placeholder that pnpm removed; the package is not in the lockfile
- build(web): drop the unused shadcn devDependency (run the CLI with pnpm dlx) so the unpatched deepmerge advisory leaves the lockfile
- build(web): bump shadcn to 4.23.0, which moves to zod 4 and removes the last zod 3 copy flagged by the zod memory-exhaustion advisory
- test(e2e): run browser E2E on installed Chrome stable instead of the bundled Chromium 156.0.8078.4, which predates Chrome's late-October security fixes

## 2026-11-03

- docs(plans): record the production check of the SIDAK first-visit single load
- perf(sidak): pick the default team from the scoped team list before the first load so Dashboard, Ranking and Forecast load once on a first visit; leaders never get an out-of-scope default
- docs(plans): record the post-deploy production timings for the second SIDAK performance batch
- perf(sidak): read dashboard temuan without the peserta embed and look up forecast snapshot fingerprints while the data loads; resolve forecast scopes together
- docs(plans): record the post-deploy production timings for the SIDAK parallel paging fix
- perf(sidak): fetch year-wide qa_temuan pages in parallel for Beranda attention, agent directory, dashboard and trend, and load directory inputs concurrently; add real-backend E2E and the production performance report
- fix(deps): clear GHSA-g3hv-75wg-m249 in the prod audit by moving serve-handler to minimatch 11.0.3 (with a one-line pnpm patch for its named export) and ignoring the advisory for the exceljs glob 7 / readdir-glob tree, whose minimatch 3.x/5.x lacks the vulnerable code and has no compatible upgrade
- docs(plans): record the production apply and read-back of the search_path pin and legacy definer move migrations
- test(db): reconcile the D5.1 service_role-only allowlist with the local catalog (30 exact signatures), add a D5.9 anon/authenticated denial matrix for every entry, and update Group B for the delegated PDKT reply wrappers
- fix(db): move the unguarded legacy consume_rate_limit and get_service_trend_dashboard functions from public to app_internal; add production-shaped E2E
- docs(plans): record the read-only production readback for the search_path pin and two unguarded legacy SECURITY DEFINER functions
- fix(db): pin search_path on set_updated_at and the production-only QA/role helpers flagged by advisor lint 0011; add catalog E2E guard

## 2026-11-02

- fix(simulasi): sapaan agen KETIK dan Telefun mengikuti nama perkenalan, fallback netral saat ambigu, dan koreksi eksplisit; tambahkan regresi E2E serta bukti penerimaan AI nyata

## 2026-10-31

- fix(telefun): jeda 5 detik teguran agen diam dihitung dari akhir suara konsumen, bukan dari turnComplete
- docs(plans): catat hasil suite E2E penuh untuk PDF telaah per sesi
- feat(simulasi): PDF telaah KETIK, Telefun, dan PDKT memuat percakapan dengan AI beranotasi

## 2026-10-30

- feat(telefun): unduh PDF telaah panggilan beserta catatan trainer dan transkrip

- feat(ketik): unduh PDF hasil telaah dan transkrip per sesi

- docs(plans): add the per-session review PDF plan for KETIK, Telefun, and PDKT
- perf(kegiatan): store activity images as 800 px WebP and load the first cards eagerly
- fix(tna): resolve Impeccable audit findings for contrast, touch targets, and EFEK filters
- test(web): guard dialog close hit area on Batas latihan and Setujui dialogs
- fix(kegiatan): align activity form controls and enlarge dialog close hit area
- fix(kegiatan): stop activity form dialog from overlapping and overflowing
- feat(kegiatan): laman publik /kegiatan dan menu admin Kelola Kegiatan dengan validasi kontrak bersama
- docs(kegiatan): dokumentasikan modul Kegiatan Trainers dan laporan verifikasi akhir
- fix(web): harden static routes with robots policy, secured 404s, and preserved SPA fallback
- fix(web): reject percent-encoded hidden paths on Vercel
- docs(web): record Preview smoke results and Vercel edge NUL behavior
- docs(ops): record Coolify Caddy log retention rollout and production crawler smoke
- docs(web): record Vercel production crawler smoke and firewall 403 for scanner paths
- feat(api,telefun): serve Disallow-all robots.txt at the API and Telefun host roots
- docs(ops): record subdomain robots production smoke and Coolify Watch Paths
- docs(ops): record Coolify panel port block and SSH key-only hardening on the VPS

## 2026-10-29

- feat(kegiatan): API publik dan admin untuk Kegiatan Trainers

- feat(kegiatan): kontrak bersama dan capability pengelolaan kegiatan

- feat(kegiatan): tabel trainer_activities, RLS, dan bucket media

- feat(landing): ganti menu Modul dan Alur kerja dengan tombol Kegiatan Trainers di header dan ajakan bawah

- docs(kegiatan): tambahkan plan laman Kegiatan Trainers dan menu Kelola Kegiatan untuk dikerjakan Codex

- revert(web): kembalikan Log Aktivitas ke `/dashboard/activities`; `/kegiatan` disiapkan untuk laman publik Kegiatan Trainers (perbaikan race tautan SIDAK di E2E beranda tetap dipertahankan)

- feat(web): buka Log Aktivitas di `/kegiatan` dengan guard yang sama dan pertahankan `/dashboard/activities` sebagai alias; tunggu href tautan SIDAK diperbarui di E2E tren beranda

- test(telefun): tunggu giliran konsumen tiruan selesai diputar sebelum memajukan jam di E2E teguran agen diam agar tidak flaky

- docs(telefun): catat uji dengar empat panggilan lokal oleh Fajar sebagai gate terakhir plan arahan nada

- feat(telefun): tagih agen yang diam lima detik dengan kontrol berbasis aturan

- feat(telefun): putar klip nonverbal di awal giliran konsumen

- chore(telefun): tambahkan klip nonverbal TTS untuk konsumen marah dan sedih

- fix(efek): tab EFEK dari rincian program mempertahankan filter dan toggle proper input, dan Sesuaikan analisis diberi penanda buka-tutup

- feat(efek): anggap proper input APPK sesuai secara default dan sediakan toggle skor SIDAK resmi

- feat(efek): tampilkan kesimpulan lebih dulu dengan median dan sumbu grafik yang jujur

- fix(deps): tambal advisory produksi (undici, body-parser, qs, dompurify, fast-uri, dll.) lewat override pnpm, naikkan minimum Node ke rilis yang sudah ditambal (22.23.4 untuk CI dan image Render), dan tambahkan probe keamanan respons undici

- fix(ketik): tahan balasan konsumen sampai agen selesai mengetik

- docs(efek): tambahkan plan proper input dianggap sesuai secara default dengan toggle, plus penataan tampilan, untuk dikerjakan Codex

- docs(ketik): tambahkan plan konsumen menunggu agen selesai mengetik untuk dikerjakan Codex

- feat(telefun): kirim arahan nada per giliran untuk konsumen marah dan sedih

- feat(telefun): pilih suara konsumen sesuai tipe marah dan sedih

## 2026-10-28

- docs(telefun): tandai Task 0 plan arahan nada lulus beserta bukti dan catatan urutan byte audio TTS

- docs(telefun): tambahkan plan arahan nada per giliran, suara per tipe konsumen, dan klip nonverbal untuk dikerjakan Codex

- test(telefun): amati audio setelah hold pada audio thread agar respons singkat tidak terlewat

- test(api): perbarui assertion basi di unit test KETIK timing (frasa "fase akhir" kini ada di panduan penutupan persona) dan SIDAK forecast (model kini gemini-3.8-flash)

- refactor(api): hapus opsi temperature yang tidak terpakai dari jalur Gemini sehingga KETIK, PDKT, dan SIDAK forecast hanya mengirim temperature ke OpenAI, sesuai deprecation parameter sampling Gemini

- chore(dev): tambahkan scripts/dev-local.mjs untuk menjalankan dev ke Supabase lokal dan perbaiki seed akun lokal agar bisa login dengan peran yang benar

- docs(telefun): track rencana investigasi crackle playback live beserta bukti verifikasi lokal

- fix(telefun): jaga kontinuitas playback PCM dengan lead 240 ms dan antrean antar-turn

## 2026-10-27

- feat(telefun): tambahkan tiga contoh acuan nada untuk setiap tipe konsumen tanpa mengubah kontrol panggilan atau pilihan suara

- fix(telefun): susun ulang prompt konsumen dan selaraskan arahan ekspresi dengan tipe serta de-eskalasi

- test(telefun): tetapkan gate energi pita full-call sejajar sumber untuk semua channel, validasi kontrol direct dan guard band CELT, tanpa mengubah bitrate atau ambang retensi

- fix(telefun): pensiunkan riwayat OpenAI terminal tanpa claim/provider, pertahankan cache completed dan lease aktif, serta lanjutkan antrean Gemini

## 2026-10-26

- fix(telefun): cegah scoring jika salah satu rekaman gagal, pertahankan rekaman valid, gagalkan enqueue/claim/hasil terlambat, dan lindungi retry sampai cleanup selesai

- fix(telefun): pisahkan input Gemini 16 kHz dari playback/rekaman full-call pada rate output native, pertahankan agent-only mic dan 32 kbps, serta finalisasi kedua recorder sebelum membersihkan graph

## 2026-10-25

- fix(telefun): konsumen marah menagih respons agen alih-alih menunggu pasif, dengan pengingat nada di akhir prompt yang tetap tunduk pada hold dan kontrol penutupan aplikasi; tipe lain dan pilihan suara tidak berubah

## 2026-10-23

- feat(telefun): telaah menandai kategori bahasa termasuk pengulangan dan efektivitas kalimat, memverifikasi dua bukti pengulangan, serta menjaga navigasi kutipan bertumpang tindih dan hasil lama

- fix(telefun): panggilan memakai mikrofon yang dipilih dan dicek di dialog Siapa yang berlatih (mis. headset Jabra), pilihan diingat per browser, dan panggilan gagal jelas bila mic itu hilang alih-alih pindah diam-diam ke mic laptop

- fix(telefun): konsumen AI kembali memilih Mas/Mbak atau Pak/Bu dari suara agen seperti Agustus, memakai "Kak" hanya saat ragu, tanpa meniru sapaan dari contoh kalimat

- fix(telefun): konsumen AI memanggil agen dengan sapaan netral "Kak" atau tanpa sapaan dan tidak lagi menebak Mas/Mbak/Pak/Bu, karena jenis kelamin agen tidak diketahui prompt

- fix(telefun): konsumen marah ngotot menolak solusi pertama dan baru menerima dengan berat hati setelah ada langkah konkret dan kepastian waktu, dan domisili provinsi seperti "Lampung" dijawab dengan kota/kabupaten spesifik hanya saat agen memprobingnya

- fix(pdkt): catat peserta yang dipilih saat membalas pada Riwayat, Monitoring, dan SIDAK tanpa mengubah snapshot pembuat email atau riwayat lama

- fix(telefun): konsumen marah tetap konsumen saat agen kasar atau menghina, bernada tinggi dan bertempo cepat, dengan kontrak peran di awal prompt dan tanpa kata "maaf" yang bisa ditiru sebagai gaya agen

- fix(web): allow blob: in connect-src for serve.json so the Telefun waveform renders on the VPS

## 2026-10-22

- feat(deploy): tambahkan proxy HTTP opsional khusus Gemini di API dan Telefun tanpa mengubah koneksi langsung saat GEMINI_PROXY_URL kosong

- feat(deploy): web mengizinkan panggilan https/wss ke *.trainerssuperapp.my.id agar web, API, dan Telefun bisa berjalan di VPS Coolify

- feat(deploy): API dan Telefun bisa dijalankan sementara di Render (Dockerfile.render + render.yaml dengan FFmpeg), pengaman database produksi dan pembatas spam mengenali Render, dan web mengizinkan alamat onrender.com

## 2026-10-21

- feat(telefun): pulihkan foto konsumen, tata ulang layar panggilan dengan waveform mikrofon langsung dan retry aman tanpa mengubah timer panggilan atau hold

- feat(telefun): tampilkan telaah dalam satu kolom tanpa catatan berulang, dengan navigasi bagian, alasan skor yang dapat dibuka, dan tombol sembunyikan/tampilkan telaah

- feat(ketik): tampilkan telaah dalam satu kolom tanpa catatan berulang, dengan navigasi bagian, alasan skor yang dapat dibuka, dan tombol sembunyikan/tampilkan telaah

- fix(ketik): the AI consumer treats attachment descriptions as its own facts, sees one indexed attachment list so it sends the right image, and remembers what each sent image showed

- fix(ketik): show consumer and agent message timestamps in Telaah without inventing missing legacy times

- docs(db): record the verified production apply of KETIK post-expiry closing and complete the production task

- fix(ketik): at session expiry the consumer sends one goodbye with a reason, the agent can keep sending closing messages without AI replies until Akhiri chat, and Telaah shows the consumer phone number
- docs(ketik): correct the proactive-attachment plan fallback to match the shipped guard
- fix(ketik): send scenario attachments proactively when their topic comes up, and have the backend add the matching unsent image when the AI forgets the tag after a proof request or a reply that tells what the image shows

## 2026-10-20

- docs(db): record the production apply of the KETIK consumer NIK/email migration
- fix(ketik): drop the verification hint and the practice-data note from the simulation Data konsumen panel so the agent gets no clue, and record the one-time Probing −20 decision
- feat(ketik): add NIK and email to Pengaturan Identitas with neutral notes for deliberately malformed data, a Data konsumen panel beside the chat (bottom sheet on narrow screens), a Telaah consumer-data card, missed-confirmation marker and Verifikasi data section, and NIK/email in CSV exports and Monitoring
- fix(ketik): skip NIK/email/domicile verification for sessions finished before NIK and email existed, so an old bare "Jakarta" domicile is never penalized on re-review
- fix(ketik): keep the "do not invent new data" consumer rule beside the NIK/email rule and label verification notes as NIK, Email and Domisili
- feat(ketik): store consumer NIK and email in KETIK history, have the consumer give them only when asked (with a server-computed correction for malformed data), and score verification of malformed NIK/email/domicile in the review with server-validated evidence
- feat(ketik): add the 150-consumer practice pool with NIK and email, malformed-identity detection and correction, and the shared NIK/email/verification contract
- docs(ketik): extend the verification rule to province-level or bare-Jakarta domicile while treating shared city/regency names as the city
- docs(ketik): penalize never asking for malformed NIK/email and show the session data plus a missed-verification marker beside the Telaah transcript
- docs(ketik): state that the consumer never volunteers NIK or email before the agent asks
- docs(ketik): plan a 150-consumer pool and let the consumer refuse or give a server-computed corrected NIK/email when the agent confirms malformed data
- docs(ketik): plan an unspaced NIK in the Data konsumen panel and a Verifikasi data section in Telaah for sessions with malformed NIK or email
- docs(ketik): record the NIK/email decisions — Gmail addresses, a Data konsumen side panel, and review credit for confirming deliberately malformed NIK or email at least once
- docs(ketik): plan NIK and email on KETIK consumer identities with a larger, region-consistent consumer pool
- feat(ketik): send each KETIK agent message as it is typed, keep the sent/read ticks, type published consumer replies out one at a time in the original rhythm (read time, length bands, occasional slow reply) instead of revealing them together, and show an honest elapsed clock plus a 1–2/3-minute estimate while Telaah runs
- feat(ketik): add the durable KETIK message API and its migration — `POST /ketik/sessions/:id/messages` persists one agent message without calling AI, `POST /ketik/sessions/:id/respond` answers the whole durable context, one stale reply is discarded and regenerated when newer context arrives, `/turns` keeps working for clients that have not updated yet, and the response ledger is service-role-only with owner-bound RLS reads
- fix(ketik): show agent messages instantly with sent/read ticks and guide the consumer to send relevant scenario attachments
- fix(telefun): allow local recording reads under production CSP

- feat(telefun): clarify review audio waveform and playback position

- fix(ketik): score Tata Tulis only from agent messages so the expressive consumer's lo/gue, dialect, caps, "!!", "hadeh" and emoji are never counted as agent typos or cited as typo evidence
- feat(ketik): make the AI chat consumer more expressive — written emphasis (caps on a word, !!, ..., hadeh/astaga, light emoji), lo/gue, light dialect from identity.city, calm types no longer told to avoid drama, and believing an answer no longer calms an angry consumer at once; typo ban and exact identity kept
- feat(telefun): make the AI consumer more expressive — voice-level emotion without spoken stage directions, everyday speech incl. lo/gue, light regional dialect from the caller's city, and angry callers may vent a few heated sentences instead of one line then silence
- test(profiler): update the global birthdays E2E spec to the inline "Ulang tahun terdekat" list from the phase 4 redesign (no card or popup), keeping the limit=5, empty-state and Coba lagi retry checks
- feat(profiler): show the KTP landing as one grouped team → folder list in the main area, hide the side panel there, and add a "Ringkasan tahun" link back from inside a folder

- fix(sidak): give every agent a unique rank using critical findings, QA score, then name as tie-breakers

- fix(sidak): drop the coaching suggestion from Parameter teratas; it already leads Kesimpulan

- fix(sidak): tighten the dashboard summary (stacked left column, collapsible agent toggle), drop the duplicate agent list from Parameter teratas, and label only the latest, highest and lowest trend points

- docs(audit): archive Supabase egress findings with evidence limits and redacted identities

- feat(sidak): rework the dashboard What / So what / Now what summary with short headlines, worded tone labels, the coaching recommendation and top agents inline, and share the findings sentence with the Beranda trend card

- fix(efek): compare participants with the monthly service average so the baseline no longer disappears once most agents have trained

- feat(home): add self-scoped agent QA summaries, practice quotas and Telefun history

- docs(plans): plan the EFEK baseline switch from non-participant agents to the monthly service average for KETIK, PDKT, Telefun and CERIWIS, so the dashed line no longer disappears once most agents have trained
- fix(db): make the access groups count view honor caller RLS and revoke it from signed-in users (Supabase security_definer_view advisor)
- feat(tna): add reversible EFEK agent exclusions with reasons and report comparisons

- docs(plans): draft the optional phase 4 agent home scope (current state, candidate blocks, decisions K1–K5, draft contract, sentences, and E2E) pending Fajar's decisions
- feat(home): add scoped lowest-score agents, audited-agent trend comparisons, latest-period service shares, and filtered SIDAK links to the staff home

## 2026-10-19

- feat(sidak): add deterministic dashboard conclusions, the fastest-rising focus parameter, and scoped coaching-agent disclosures with QA-target context and capability-gated TNA navigation
- fix(sidak): make the dashboard weekly pattern follow team and month filters without widening leader scope, and add QA-target and per-audited-agent comparison badges to its KPI strip
- fix(tna): score the EFEK report from raw SIDAK temuan the same way the SIDAK agent page does, instead of the dashboard cache table that holds score 0 from the SQL refresh and is never refreshed by imports, which showed impossible averages (a PDKT average of 35) and KETIK agents without data; QA, team leaders and trainers no longer count as comparison peers
- docs(plans): add the What / So what / Now what dashboard spec for coding agents (SIDAK weekly pattern follows team and month filters, score-vs-target pills, a deterministic dashboard summary with focus parameter and coaching agents, and Beranda comparisons with filtered links), in three phases with E2E checks
- feat(tna): add EFEK phase 3: an "Unduh laporan" button on the EFEK program page that saves a self-contained, printable HTML report (summary, method, charts, sessions, participants, monthly breakdown, all text escaped), and an "Ikut pelatihan" list on the SIDAK agent sidebar linking to the EFEK session, sent in the agent quickview only to roles with `tna.read`
- feat(tna): add the EFEK report: per program and per session, the change in participants' SIDAK QA score and findings per audit session between the closed months before and after training (window 1–6 months, training and running month excluded), naik/stabil/turun/menunggu status with a thin-data flag, a comparison with agents of the same service who did not attend, charts by month relative to training, and a sortable participant table with a monthly breakdown (`GET /api/v1/tna/efek/report`, `/report/:program`, page `/tna/efek/program/$code`); no schema change
- feat(tna): add EFEK (Evaluasi Efektivitas dan Kinerja) phase 1 under TNA: training programs KETIK/PDKT/Telefun/CERIWIS (CERIWIS measured on CSO), training sessions with participants from Profiler (create, edit, delete), and Excel/CSV participant import with name matching, behind `tna.read`/`tna.write` with RLS read-only tables and service-role write functions; production needs migration `20261019160000_efek_training_sessions.sql`
- fix(pdkt): keep the scenario editor visible after choosing an attachment and cover the file-picker focus flow on mobile and desktop
- docs(codex-cloud): add the Codex cloud environment guide and the setup/maintenance scripts that install the Supabase, Vercel and Railway CLIs, render `.env`, and republish the setup-phase tokens into `~/.codex-cloud-env.sh` so the agent phase still has them, with the network allowlist and the deliberate absence of `SUPABASE_SERVICE_ROLE_KEY`
- perf(db): add list indexes for the Telefun history (owner, newest first), the PDKT history (owner, newest first) and the PDKT mailbox (latest activity first), with a rollback; production applies them with `supabase db push`
- perf(telefun): prepare the Telefun connection (microphone, call server, voice AI setup) while the 2.5 s ringtone plays instead of after it, so the call is ready when the ring ends; recording, microphone audio and "Tersambung" still start only at pickup, and leaving during the ring opens no further connection or microphone
- perf(telefun): load the Telefun history list (landing and Riwayat) without transcripts, session metrics, prompts or coaching text (`GET /telefun/sessions?view=list`), and fetch the one full call only when its Telaah opens; never send the scoring worker's claim token hash or owner to the browser
- perf(pdkt): load the PDKT history list (Riwayat, workspace, landing) as short rows with only the score, scenario title and last subject (`GET /pdkt/history?view=list`), and fetch one full session (`GET /pdkt/history/:id`) only to replay it or its full Telaah only when Telaah opens, instead of downloading every email and evaluation up front
- perf(practice): store KETIK scenario images and PDKT attachments once in a Supabase Storage bucket and keep only their links in settings, sessions, mailbox and history, with a one-off backfill (`pnpm --filter @trainers/api backfill:scenario-attachments`) that moves existing base64 attachments; PDKT shows and opens image and PDF links
- perf(practice): open a finished KETIK Telaah with one read (the review status now carries the ready result), return the Telefun score without waiting for the coaching summary AI call, and upload both Telefun recordings at once after a call
- perf(practice): stop reloading the full PDKT history after saving settings, creating an email or re-saving a draft, and when someone else's finished review is first read; start a KETIK session without waiting for the monthly AI cost summary, wait 300 ms after typing before searching KETIK history, re-render the KETIK chat once at the deadline instead of every second, and record Telefun calls at 32 kbps instead of the browser's ~128 kbps
- feat(dev): refuse to start the API and Telefun against the production Supabase project outside Railway or Vercel, with `ALLOW_PROD_DB_IN_DEV=1` to start anyway with a warning, so local and cloud dev runs stop writing to production and using its egress quota
- fix(telefun): download a Telaah recording once per visit and play, seek, draw the waveform and save from that local copy, instead of pulling it from Supabase Storage again for the player and every seek; an expired link is replaced once

## 2026-10-18

- feat(users): give an account a last day (masa aktif) after which it cannot sign in and its open logins end, set it from the user page, the approve dialog or for many people at once, show "Masa aktif habis" with a Habis filter and a clear login message, and add checkboxes to the users list to approve, set a practice limit, set masa aktif or suspend up to 100 accounts with a per-person result
- feat(users): end every open login of an account the moment it is suspended, rejected, deleted or given a lower role, and let agents and leaders re-score a KETIK session with AI once (the Telaah ulang button hides when it is used and a refusal shows the reason); trainers and admins keep unlimited re-scores
- feat(users): add a Batas latihan page `/dashboard/batas-latihan` where admins and trainers set the daily KETIK, PDKT and Telefun limit for agents and leaders and see today's starts, give one person a different limit with an end date and a note from that page or the user page, approve a pending account with its role and a suggested KTP participant in one dialog, and show each account's limit plus a "Belum tertaut" filter in the users list
- feat(practice): open Telefun to every role from the menu (the Akses Terbatas window is gone; starting a call still follows the daily limit), show one line with today's remaining KETIK, PDKT and Telefun starts under each start button and turn the button off with the reason and the 00.00 WIB reset when it is used up, add `GET /me/practice-quota`, and keep Telefun re-scoring and AI annotation generation with trainers and admins because they have no daily limit
- feat(practice): limit practice starts per day on the server (agent and leader: KETIK 3, PDKT 3 new emails with free replies, Telefun not allowed; admin and trainer unlimited; per-user overrides with an end date; WIB day; failed starts refunded; retries counted once), show the limit message when KETIK or PDKT refuses a start, and close the bypasses: the Telefun call server only starts a fresh active session made by the API, owners can no longer write `telefun_history` directly, and a PDKT email that skipped the count is counted when answered
- feat(users): link each account to one KTP participant from a new user page `/dashboard/users/:id` (account, participant, KETIK assignment, leader access, change history), show the linked participant in the users list and an "Akun aplikasi" row on the KTP profile, read the agent SIDAK scope and Monitoring from the new `akun_id` link, stop the KTP editor from setting it, and make reset password actually email the address stored on the account
- feat(monitoring): rename the tabs to Riwayat / Biaya AI / Harga & kurs, rebuild Biaya AI at `/monitoring/biaya` with month, module and search kept in the address, one summary row, per-person and per-model tables with total rows and a compact phone list, add a per-person page `/monitoring/biaya/:pengguna` with input/output tokens and a link to that person's sessions in Riwayat, and limit leaders to the costs of accounts in their approved teams
- feat(monitoring): open each session on its own page `/monitoring/sesi/:modul/:id` with the transcript, emails or recording on the left and session data plus the AI assessment as aligned rows on the right, a copy-link button, delete from the page, a back link that keeps the Riwayat filters, and the same view in a SIDAK dialog; the review API now returns the scenario title, time, participant and session length
- feat(monitoring): load Riwayat one page at a time from the server (25 short rows, no transcripts) with module, status, WIB date and search filters kept in the address, a one-row-per-session table, a compact list on phones, a delete dialog that names the session, and leaders limited to sessions of their approved teams in the list and the session detail
- feat(monitoring): schedule AI prices from a chosen date (00.00 WIB) with cancel before it starts, cost every AI call at the price in effect at that moment, seed Gemini 3.8 Flash at $1.50/$7.50 from 1 Jan 2027, and move Harga & kurs to its own page `/monitoring/harga` with prices grouped by provider, the next price, the image output rate, an edit dialog and collapsed legacy models

## 2026-10-17

- fix(monitoring): show the real KETIK session length (first to last message) in Monitoring and SIDAK instead of the time limit, label the time limit as 'Batas waktu: N menit', count every AI call in a month (no 1000-row cap), add a Lainnya cost and an Analisis QA filter, show month and module names in the usage filters with a way back to Semua modul, categorise four uncounted PDKT/Telefun actions, hide raw database errors, and reject prices for unknown models
- feat(profiler): show up to five upcoming birthdays in the year summary, replace statistik pie charts with bars labelled with number and percent, add a name strip to jump between slides, show one compact row per participant on phones, and rename the remaining 'batch' UI text to 'folder'
- feat(profiler): open Tambah peserta and Impor inside the workspace and make Kelola daftar tim a dialog; Impor now checks every row with a reason (missing name, unknown jabatan, bad date, duplicate) before anything is saved, accepts the headers of the app's own template, and `/profiler/add`, `/profiler/import` and `/profiler/teams` redirect to the new views
- feat(profiler): merge the participant list into the workspace Peserta tab with Kartu/Tabel modes, search by NIK/email and a team filter, open the profile and edit form in the main area with previous/next, move Pilih banyak/Pindah folder/Atur urutan into the tab, and redirect /profiler/table to the Tabel mode
- feat(pdkt): make the AI consumer email feel written by a real person and harder to skim: per-type personality outside the data block, a layperson rule (no correct solution or legal basis), scattered facts, pasted chat/SMS "attachments", a request hidden mid-email, random distractors and self-corrections, 500-1000 words for every type including rushed; fix name checks so "Agus" no longer fails on "Agustus" and place fallback names after the greeting or in the signature
- feat(ketik): pace the AI consumer like a person: back-to-back agent messages are read and answered once, the reply waits for reading then typing time (shown as typing only after reading), speed varies by consumer type, and "is this clear?" check-ins get an honest, type-specific answer
- feat(ketik): make the AI chat consumer behave like a real person: it never helps, corrects or hints the agent, reveals details only when asked (with or without a script), follows per-type behavior with chat-style examples, and the angry type stays hard to calm with template empathy; default scenarios get a short backstory and the unused /ketik/simulation page file is removed
- fix(profiler): require a target folder in the add form instead of saving into "Batch 1", scale the participant slide to fit laptop and phone screens without clipping (exports stay full size), count system teams in Kelola tim, show jabatan labels in selects, and say that sensitive data appears on slides and exports
- refactor(telefun): remove the conversation challenges feature (settings section, prompt block and the session's disruption_config); saved challenge choices are ignored and dropped on the next save
- feat(telefun): make the AI consumer behave like a real caller: it never corrects or hints the agent, angry and rushed types may interrupt and stay hard to calm, holds are always accepted but in the type's tone (one refusal allowed from the second hold), and the app tells the AI each hold's number and whether it ran too long
- fix(ai-usage): cost PDKT attachment images at Google's image-output rate ($60 per 1M tokens for Nano Banana 2) instead of the $3 text rate, so Monitoring matches the bill
- fix(ai-usage): count Gemini thinking tokens (thoughtsTokenCount) as output tokens so Monitoring cost matches what Google bills
- feat(ai-models): run the SIDAK dashboard forecast narration on Gemini 3.8 Flash and remove the unused free-form POST /v1/ai/generate endpoint and its ai.generate capability
- feat(ai-models): limit KETIK and PDKT model choices to Gemini 3.8 Flash and Gemini 3.5 Flash Lite; older saved choices move to Flash Lite (if they were Flash-Lite) or Gemini 3.8 Flash, enforced on the server for new sessions
- perf(sidak): add a (tahun, id) index on qa_temuan for the dashboard's year-filtered keyset paging
- perf(sidak): load the dashboard with keyset paging, in-memory staff exclusion and one rule-version read per service, and make a month range narrow the agent table and Pareto too
- refactor(api): move the Telefun voice-scoring handler and its helpers out of the 1,054-line recordings route into recording-scoring.ts without changing responses
- refactor(monitoring): move the history table cell renderers and session-count cards out of the 1,121-line HistoryTab without changing its markup
- refactor(api): split the 1,054-line profiler service into folder, team and participant modules behind the same import path, without changing behavior
- refactor(telefun): split the 1,291-line usage logger into live Gemini, retired OpenAI and shared store modules behind the same `usage.js` entry, without changing behavior
- refactor(sidak): move the agent HTML report stylesheet and SVG chart builders into their own modules without changing the generated report
- refactor(pdkt): split the 1,361-line simulation workspace into review-polling and delete hooks, a replay mapper and workspace state views without changing behavior
- fix(telefun): count "panggilan bulan ini" on the server via GET /telefun/sessions/month-count (the list stops at 50 rows), show "–" when the count is unavailable, and stop logging the full call config to the browser console
- refactor(sidak): split the 1,564-line agent report PDF generator into theme, text, layout and chart modules without changing its output
- fix(telefun): keep a trainer note in the form when saving fails, list coaching recommendations most urgent first, show moment labels instead of raw keys, and keep at least one consumer character
- chore(telefun): delete the retired OpenAI Telefun code no production entrypoint imports (WebSocket adapter, tool coordinator, voice assessment, scoring-audio, rollout gate, browser WebRTC session/recording/interruption modules) and their unit tests; the owner-bound DELETE cleanup path is untouched
- fix(telefun): keep only unsynced calls in the local history copy so deleted sessions stop reappearing, refresh the Telaah recording link on every expiry with a visible retry when it keeps failing, and show hold times on the recording clock
- chore(workflow): exempt Dependabot-authored commits from the changelog gate so its update PRs can pass CI and be merged directly
- chore(deps): apply the pending Dependabot minor/patch updates (genai, hono node-server, supabase-js, zod, TanStack, base-ui, framer-motion, lucide, Playwright, Vite, Prettier, typescript-eslint and more) and supabase/setup-cli v3 in CI
- fix(api): key the per-IP rate limit on the rightmost X-Forwarded-For hop Railway appends, so a caller rotating a fake leftmost value can no longer bypass the 200/min limit
- test(ketik): type the worker-host activation cases as Record<string, string> so the e2e typecheck (and CI verify) passes again
- fix(telefun): match content-review quotes on whole words only, so a short quote no longer anchors inside another word on the wrong line
- fix(telefun): delete sessions the server no longer has, keep history working when localStorage is full, download recordings as real files, and resolve the assessment model from ai-models.ts
- fix(telefun): keep Telaah replay audible during mute — only the agent mic is off then, so muting playback dropped the consumer's voice; holds stay silent
- feat(tna): mark the current Asia/Jakarta month as "berjalan" — no trend percentage or candidates from it, a running-period banner, and /tna defaults to the latest completed period via GET /tna/periods
- docs(ketik): record the prod activation of the embedded KETIK review worker
- feat(ketik): run the review worker inside the API process behind KETIK_REVIEW_WORKER_ENABLED, and let the API exit after SIGTERM
- docs(db): record the prod rollout of 20261017150000 (settle_ketik_review no longer writes results)
- test(db): allowlist the 11 by-design service_role-only KETIK RPCs in the D5.1 exposed-function guard
- fix(db): stop settle_ketik_review writing the legacy results table, which failed every KETIK review publish
- test(e2e): mock the KETIK landing history summary in usage.spec so the hermetic guard passes
- fix(e2e): keep the browser E2E /api proxy off :3001 and guard remaining production paths
- chore(workflow): require a CHANGELOG.md entry in every commit, enforced by a pre-commit hook and CI
- docs(db): record prod migration-history repair and closed parity gaps (`abe9862b`)
- fix(db): capture prod-only profile guard, activity-log and updated_at triggers, and results (`d0f0b341`)
- feat(telefun): record mute intervals and mute replay during them (`cb45466a`)
- docs(telefun): correct hold-mute clock skew evidence (`442f4421`)
- fix(telefun): mute replay during hold intervals (`593f6e0a`)
- fix(sidak): capture prod-only trg_fill_tahun on qa_temuan (`87604dc4`)
- fix(sidak): write qa_temuan.tahun on batch insert and backfill NULLs (`9131e344`)
- test(sidak): self-seed SLIK fixtures in real-backend E2E specs (`a4c910fd`)
- fix(sidak): give new rule indicators a master id and reject invalid batches (`c62e4f85`)
- chore(sidak): split audit registry/matcher module and format SIDAK docs (`ddda8a27`)
- docs(sidak): record 8.58% fallback after komunikasi_layanan (`357795b2`)
- feat(sidak): add komunikasi_layanan root-cause cluster for Call findings (`de5b7513`)
- docs(sidak): record 17.70% fallback after scoping proses_ideb_slik to slik (`58de5ded`)
- fix(sidak): scope proses_ideb_slik root cause to SLIK findings (`cffd5d26`)
- docs(sidak): record 17.24% fallback after proses_ideb_slik (`d86a9b58`)
- feat(sidak): add proses_ideb_slik root-cause cluster (`24935f62`)
- chore(sidak): opt-in fallback sample texts and indicator names in coverage audit (`6fc879f5`)
- feat(sidak): add hold_waktu_tunggu root-cause cluster (`b3dc7110`)
- fix(pdkt): secure history and recover simulation failures (`f61906bd`)

## 2026-10-16

- chore(claude): standing authorization for commit/push/merge and local terminal (`dd49b2fa`)
- fix(pdkt): fit the landing demo pause button inside its 44px bar (`579efa4f`)
- test(pdkt): mock requireCapability in evaluate-route test (`18c87a6c`)
- docs: align PDKT and Telefun review guidance (`5818d4a8`)
- fix: clarify Telefun and PDKT review evidence and navigation (`ebdfeb89`)
- feat(sidak): Periode QA shows finding counts and blocks deleting used periods (`4cce9dd3`)
- fix(ketik): ground review feedback and restore historical attachments (`ba14be05`)
- feat(ketik): add durable asynchronous review worker (`3572fd60`)
- fix(ketik): count-up simulation timer and gender-true consumer portrait (`2dbeaab0`)
- feat(sidak): Input temuan ticket list, delete dialog and labels follow the mockup (`bec5199e`)
- feat(sidak): agent detail sidebar, tab count and filters follow the mockup (`5a1aeccb`)
- feat(sidak): close remaining mockup gaps and drop the Ringkasan page (`af5e50ec`)
- feat(sidak): redesign pages to follow the SIDAK mockup (`5451c676`)
- feat(ketik): secure server sessions and paginate history (`63785527`)

## 2026-10-15

- feat(landing): bottom-center Scroll link and a peeking Modul heading (`717ff0d9`)
- fix(telefun): line times per speaker turn, large caller data, plain spider (`a60b943c`)
- feat(telefun): spider profile, clickable markers, line onsets, waveform (`00822c2d`)
- feat(telefun): settings tabs follow the KETIK design (`8488ed75`)
- feat(telefun): replace the radar with a "Target vs hasil" list in Telaah and Monitoring (`e76cda05`)
- fix(telefun): faster Telaah ulang with a wait panel, required annotation fields, "Filler" label (`1b1ca453`)
- docs(telefun): neutral wording in the real-AI check note (`64fde181`)
- docs(telefun): record the post-deploy real-AI check owner (`88b14657`)
- test(telefun): cover content-review quote validation and Telaah ulang recovery (`14b5d8bf`)
- feat(telefun): Telaah content annotations and Telaah ulang (`323eeb18`)
- test(telefun): open the end-call confirmation before confirming in the cleanup retry test (`d2a8a42b`)
- feat(telefun): Telaah stage, softphone call screen, data landing, Riwayat page, and settings redesign (`c835851b`)
- feat(ketik): Telaah ulang for completed reviews (`309facd3`)
- feat(ketik): Telaah annotations for case core, consumer questions, and agent sentences (`10a97113`)
- feat(ketik): Telaah stage, quiet chat, data landing, Riwayat page, and settings redesign (`a233ac01`)

## 2026-10-14

- fix(pdkt): stop forwarding raw provider errors from template and email generation (`42e17412`)
- fix(pdkt): 44px controls, coded telaah errors, and plain backend copy (`751bbd59`)
- feat(pdkt): open replied emails as email, Telaah behind an explicit button (`d6c956f2`)
- fix(pdkt): keep Telaah jump links from scrolling the app shell (`f103f0d4`)
- fix(pdkt): drop technical codes from review text and plain-language prompt rules (`de631645`)
- fix(pdkt): retry empty consumer points, link fix steps to reply, humane review notes (`d7997726`)
- feat(pdkt): consumer points, transition notes, and deduplicated findings in Telaah (`26710ab9`)
- feat(pdkt): URL-backed workspace navigation and correct practice-again attribution (`d0d29cff`)
- test(monitoring): assert the current landing heading after session expiry (`38372c42`)
- fix(web): raise the text floor to 12px per docs/design.md (#70) (`ac150bf5`)
- fix(pdkt): Telaah audit fixes — linked reply marks, one comparison surface, 44px controls (#69) (`bf60b81d`)
- feat(pdkt): side-by-side Telaah and required reply marks (#68) (`0c166ae7`)
- chore: add landing page mockup and ignore local tool state (#67) (`94b7bbdc`)
- perf(tna): load evaluation period options with a light audit-presence query (#66) (`be739a1e`)
- feat(tna): phase 2 post-training evaluation (#65) (`dbf8bfe3`)
- feat(pdkt): tighten the landing page and explain the PDKT name (#64) (`0946caa3`)

## 2026-10-13

- feat(pdkt): history page, consistent copy, and AI-slop cleanup (#63) (`5efef24b`)
- feat(pdkt): show AI usage as a small popover from the landing menu (#62) (`5429428b`)
- PDKT: redesign the Pahami, Tanggapi, and Telaah stages from the mockup (#61) (`8272570f`)
- PDKT: edit scenarios on a single page (#60) (`a9905a09`)
- PDKT: redesign landing page and settings from the approved mockup (#59) (`85db80c7`)
- PDKT: close scenario data leak, grade hidden OJK requests, mark reply sentences (#58) (`12ce799a`)
- feat(sidak): count dashboard findings per parameter and per ticket (#57) (`95d163d1`)
- feat(web): YTD month range and smooth trend chart on Beranda (#56) (`4ba57ab2`)
- feat(web): match the Beranda mockup with a compact trend card (#55) (`c78d7bd6`)
- feat: role-aware Beranda with a home/attention endpoint (#54) (`3c1a3095`)
- feat(web): labeled sidebar shell with a single role-aware nav model (#53) (`4de2cb03`)

## 2026-10-12

- feat(web): redesign public landing with split-flap boards (#52) (`9f40096b`)
- test(tna): isolate metric fixtures from seeded audits (#51) (`842273e2`)

## 2026-10-10

- docs(db): record CI replay and production ledger entry for 20261010120000 (#50) (`ed1c2222`)
- fix(db): add coaching summary annotation columns on clean replay (#49) (`6eb4527b`)
- fix(ketik): make the session replay an accessible modal dialog (#48) (`23842cff`)
- ci: pin Supabase CLI version (#47) (`42075ff7`)
- chore(deps): bump the prod-minor-patch group across 1 directory with 2 updates (#7) (`d315c99f`)
- chore(deps-dev): bump the dev-minor-patch group across 1 directory with 3 updates (#13) (`df4d6804`)
- chore(deps): bump actions/setup-node from 4 to 7 (#6) (`0b23c34e`)
- chore(deps): bump pnpm/action-setup from 4 to 6 (#5) (`e3c42115`)
- chore(deps): bump actions/checkout from 4 to 7 (#4) (`2ba5e7c9`)
- docs(plan): record blocking CI replay pass (`bd370fda`)
- fix(db): let a clean migration replay pass and make the CI replay blocking (`56d32a18`)
- fix(e2e): load apps/api modules inside the env pin in SIDAK real-backend specs (`87f1cd74`)
- fix(web): ignore API specs in browser E2E config and fix landing contrast (`33dff102`)
- docs(sidak): record Jadwal Shifting trainer smoke test in production (`bcdc273d`)
- docs(sidak): record Jadwal Shifting production verification for admin (`11578172`)
- fix(sidak): use the QA target 95 for Agents directory score color (`1bcd4200`)
- fix(e2e): isolate browser E2E from production services (`1ccc40a7`)
- docs(db): drop stale T6 next steps after PR #38 merge (`97b5d119`)
- docs(db): record executed production rollout and post-rollout verification (T6 §3b) (`b72db4a3`)
- docs(db): T6 handoff report with production preflight evidence (`59f34a80`)
- fix(db): guard service-role RPCs instead of revoking EXECUTE (`78277ed5`)
- feat(sidak): finish minor polish on Agents, SIDAK home, and Jadwal Shifting (`766c404c`)
- feat(sidak): polish Ranking, Heatmap, and Reports Data filters (`d50a02d2`)

## 2026-10-09

- ci(migrations): make clean-replay step advisory (`c2cb37a8`)
- chore(claude): add guardrail hooks, migration CI job, and workflow skills (`7477f92b`)
- feat(sidak): redesign Forecast page (`e8c670db`)
- feat(sidak): redesign Periode QA page (`e42c256e`)
- feat(sidak): redesign Parameter QA settings and fix version bugs (`0c3c098e`)

## 2026-10-08

- feat(sidak): redesign Input Temuan as a single work screen (`0aecf458`)
- docs(tna): record production migration apply (`327a8529`)
- feat(tna): add Training Needs Analysis module phase 1 (`ef24e29c`)
- docs(plans): add SIDAK Input and Settings redesign plans (`fc6dccc4`)
- chore(sidak): remove unused Reports AI feature (`bf5bc6f9`)
- test(web): replace heatmap spec timers with response gates (`5ec827c8`)
- test(web): make jadwal-shifting loading state test deterministic (`03de77f4`)
- chore(web): drop stale ParetoChart mock from SIDAK filter test (`e3802396`)
- fix(web): raise Ketik and PDKT accent contrast (`d27a17f3`)
- fix(web): add on-accent text token for Telefun buttons (`9130d7d4`)
- fix(api): stop sending temperature to Gemini (`44505cfd`)
- fix(web): use Telefun module token for accent colors (`1eb97e59`)
- fix(web): remove nested main landmarks from shell pages (`182c2d87`)
- fix(web): remove nested main landmark on dashboard (`de803d53`)
- chore(web): remove unused SIDAK ServiceBarChart and FatalDonutChart (`f26ba776`)
- fix(web): raise chart legend text contrast to 4.5:1 (`c46e1a8d`)
- fix(web): raise chart axis label contrast to 4.5:1 (`9e0a2f10`)
- chore(web): remove dead layout code (`f64ea30f`)
- fix(web): apply 11px text floor to Dashboard trend panel (`c3ff8a9a`)
- fix(web): apply 11px text floor to layout and sidebar (`c30e53b5`)
- fix(web): finish 11px text floor in Profiler workspace and table (`a92f6889`)
- fix(web): apply 11px text floor to Profiler import (`50ecd4ce`)
- fix(web): apply 11px text floor to PDKT (`57685e4b`)

## 2026-10-07

- fix(web): apply 11px text floor to KETIK (`0be873a8`)
- chore(web): remove unused Monitoring HistoryCard (`5103d42c`)
- fix(web): apply 11px text floor to Monitoring (`35032ebe`)
- fix(web): apply 11px text floor to Telefun (`356a8b8c`)
- fix(web): enforce 11px text floor (text-xs + SIDAK) (`747b8006`)
- fix(web): raise contrast of fg3, Telefun and Profiler tokens (`737b6da9`)
- chore(ci): hold vitest 5.0.0-5.0.3 and @types/node 23+ in Dependabot (`02b664ba`)
- docs: add 2026-10-06 dependency and security audit log (`972c76aa`)
- test(web): add useSearch to router mock in sidak-filter-pairing (`0dcd7a36`)
- chore(web): remove unused ParetoImprovementInsight (`aa8db05f`)
- test(web): move dashboard trend forecast jsdom specs to E2E (`af3212d9`)
- fix(web): open SIDAK ranking with the linked service and year (`1621fa48`)
- test(web): move stale SIDAK jsdom specs to E2E; drop dead ParetoChart (`e8043e73`)
- ci: skip the non-E2E test step until approved (`cd163383`)
- ci: add verify workflow + dependabot (`edacbabf`)
- chore(tooling): declare engines.node >=22.12 in every workspace (`609a9cc6`)
- chore(tooling): pnpm 11.5.1 -> 12.9.1 + fix advisory pnpm 11 audit missed (`0d10b9ff`)
- test(api,web): repair stale tests broken by the data-scope refactor (`3506035c`)

## 2026-10-06

- chore(deps): cn 0.2.6 -> 0.4.0 (apps/web) (`25df48a8`)
- chore(deps): @testing-library/jest-dom 6.9.1 -> 7.0.1 (apps/web) (`ceccc6e4`)
- chore(deps): jsdom 29.1.1 -> 30.1.2 (apps/web devDependency) (`31f6ef46`)
- chore(deps): typescript 5.9.3 -> 7.0.2 (side-by-side TS6 API for lint) (`ed5fd219`)
- chore(deps): zod 3.25.76 -> 4.6.5 + @hono/zod-validator 0.9.1 (`1641a702`)
- chore(deps): lucide-react 0.475.0 -> 1.52.0 (apps/web) (`5b1d9919`)
- chore(deps): framer-motion 12.39.0 -> 14.0.0 (apps/web) (`ffdd7aa5`)
- chore(deps): drop unused ecc-universal devDependency (`d4d7b86b`)
- chore(deps): minor/patch bumps across workspaces (`0a441e4d`)
- fix(deps): patch prod security advisories (pnpm audit --prod 26 -> 0) (`191dc605`)
- feat(web): redesign management pages; make activity logs append-only (`19aec69a`)
- docs(db): record accepted Telefun RLS policy drift (`4556ddb6`)
- fix(db): drop Telefun policy rewrites from role migration (`ccbba7c8`)
- docs(access): document capability matrix and execution log (`681413e9`)
- test(e2e): cover role matrix, data scope and per-role navigation (`9f7dab74`)
- refactor(web): drive guards, navigation and controls from capabilities (`d087e50c`)
- refactor(api): gate routes by capability and centralize data scope (`2edf818c`)
- feat(db): restrict profile roles to the four application roles (`36cf4d61`)
- feat(types): add canonical role and capability catalog (`a04b608c`)
- feat(sidak): make agent report downloads human readable; replace CSV/MD with Excel (`9ad7eea9`)
- chore(agents): add project skill adapters for workflow tools (`75d90469`)
- fix(profiler): label solo teams and clear stale slide participant (`ea05fca8`)
- fix(profiler): raise row menu items to 44px touch targets (`39fb88e5`)
- feat(profiler): render stats, slides and export as workspace tabs (`34818c95`)
- feat(profiler): redesign workspace into library nav + batch roster (`17fbedc1`)
- feat(sidak): replace yearly monthly bars with weekday pattern (`aafbe38e`)

## 2026-10-05

- fix(sidak): clarify heatmap insight copy (`ddf75717`)
- feat(sidak): redesign agent detail with profile sidebar (`a1e8e0be`)
- feat(sidak): redesign dashboard into focused summary layout (`fbd4ffdd`)

## 2026-10-04

- fix(sidak): reset temuan accordion on context change (`87c012a5`)
- fix(sidak): improve heatmap insight copy (`3595149d`)

## 2026-10-02

- docs(plans): close plan 025 as partial, split 026/027, deliver monitoring spec (`2a3e3645`)
- test(e2e): migrate replaceable web unit tests to hermetic Playwright specs (`94f0384e`)
- feat(sidak): heatmap per-tiket, insight lengkap, dan heatmap per-agent (`1c921979`)
- feat(sidak): derive heatmap intensity legend from data (`498ffa67`)
- docs(plans): add PDKT cleanup guard role-claim plan (`7b2ab8b3`)
- fix(pdkt): read service-role claim from request.jwt.claims in subject intent cleanup (`0a783826`)
- feat(sidak): add business dates and heatmap calendar (`33f1d761`)

## 2026-10-01

- Improve SIDAK agent detail hierarchy (`e3084083`)
- docs: streamline Pi harness workflow and cache guidance (`a112fcd7`)

## 2026-09-30

- fix(sidak): lay out the schedule calendar with CSS instead of JS measurement (`8d5bfcc6`)
- fix(sidak): compute the calendar height from content coordinates (`b9e8795c`)
- fix(sidak): measure the calendar against the scroll area, not the window (`2b6cf322`)
- fix(sidak): measure the calendar room instead of reserving a fixed gap (`05793bb2`)
- test(sidak): assert the calendar scroller contract across nine viewports (`4a6b0427`)
- fix(sidak): shrink calendar height floor so the scroller stays reachable (`12f1041a`)
- fix(sidak): close thermo-nuclear gate findings on ordering and layout (`2220a2e8`)
- fix(sidak): lead ordering with service and make the calendar scroller usable (`66c8641d`)
- feat(web): self-host fonts and enable Content-Security-Policy (`510187bd`)
- docs(deployment): kembalikan formatting tabel lama, sisakan tambahan header hardening (`7b638b5d`)
- fix(web): activate security headers that Vercel was silently dropping (`f3e9be5c`)
- test(sidak): reject leftover Masuk/Libur panels in Hari ini (`6be0712e`)
- feat(sidak): make Hari ini table-only and order rows by shift (`582c931c`)
- fix(sidak): harden shifting order grouping after thermo-nuclear gate (`e8bf6b0a`)
- feat(sidak): group daily shifting list by service and team leader (`010e3611`)

## 2026-09-29

- feat(sidak): add WFM shifting schedule workspace (`721cc870`)
- feat(dashboard): refresh quality trend layout (`538335cf`)

## 2026-09-28

- feat(sidak): improve agent report exports (`3c01368c`)
- docs(sidak): clarify historical export plan status (`87b65ffe`)
- docs(sidak): document agent report export contracts and test curation (`8194587c`)
- feat(sidak): professional agent report exports and E2E (`db2d4964`)

## 2026-09-27

- fix(sidak): align reports data Excel cells with UI (`8866306e`)
- feat(sidak): clarify actionable reports data and E2E coverage (`6a8cb88a`)

## 2026-09-25

- chore(tests): audit and curate unit tests for relevance and coverage (`386305aa`)
- feat: Refactor Telefun identity and scenarios tabs for improved layout and consistency (`bdbbc192`)

## 2026-09-24

- refactor(telefun): improve layout and accessibility of Telefun system settings (`4f0ab899`)
- refactor(pdkt): enhance layout and structure of scenario wizard and email settings (`3f644221`)
- refactor: streamline PDKT scenario wizard and enhance expected-answer evaluation (`c2dca227`)
- test(web): tambahkan audit aksesibilitas axe-core (`c9f076d6`)

## 2026-09-23

- docs(pdkt): track scenario UX implementation plans (`adeb9fbf`)
- feat(pdkt): clarify AI and manual scenario email flows (`e60b5715`)
- docs: update product definition (`3eeee67c`)
- fix(telefun): simplify call history actions (`0977e2c6`)

## 2026-09-22

- fix(sidak): align ranking scope and movement status (`5dedbc47`)
- fix(telefun): silence recording during mute and hold (`29439902`)
- docs(sidak): document responsive comparison table (`039cf7f9`)
- fix(sidak): keep agent comparison table within viewport (`49e404cb`)

## 2026-09-21

- feat(telefun): expand Gemini Live voice catalog (`772ee0cc`)
- feat(telefun): add Gemini 3.8 Live default (`7435db07`)
- Refine SIDAK agent filters and typography (`df0455c9`)
- Improve SIDAK agent directory grid (`ab94183c`)

## 2026-09-17

- refactor(sidak): reduce forecast UI density (`57df012f`)
- fix(sidak): preserve mix phantom history by service (`c89e6336`)
- fix(monitoring): improve tab and history table usability (`edae5d37`)

## 2026-09-16

- feat: Update MonthRangePicker and DashboardTrendPanel for improved UI consistency and compact design (`2b74de24`)
- feat: Enhance PDKT mailbox and simulation features (`2bf14c59`)

## 2026-09-15

- chore(workflow): tegaskan gerbang lane Pi, rapikan plan & turbo (`294cfd16`)
- fix(profiler): seragamkan tinggi kartu grid & ukuran avatar peserta (`e7161e58`)
- test: add unit test for MoveFolderModal to verify footer visibility with long folder list (`1866a1c8`)
- feat: align UI components with shadcn design system across multiple routes (`6713105a`)

## 2026-09-13

- feat: add Telefun readability tests and align UsageModal with shadcn standards (`aab59fbe`)

## 2026-09-12

- feat: align KETIK UI with shadcn/ui components (`ca55ba36`)
- feat: align Profiler subroutes with shadcn/ui design system (`7105b324`)

## 2026-09-11

- feat: add Combobox component with various subcomponents for enhanced UI interaction (`c48faaa9`)
- feat(sidak): refine agent directory presentation (`f08217b9`)
- feat(sidak): refine agent detail presentation (`4d7d4a81`)
- feat(ketik): add global and personal quick templates (`b7205f95`)

## 2026-09-10

- feat: add SIDAK agent simulation history functionality (`76153cf1`)
- Refactor code structure for improved readability and maintainability (`220e2dcd`)
- test(profiler): add test for participant options retrieval through profiler route (`b379c748`)
- feat(migrations): add simulation_subject_attribution and cleanup function for mailbox subject intents (`ecf8970a`)

## 2026-09-08

- docs(telefun): record production worker retirement (`ad71b0a5`)
- docs(telefun): remove rollout log trailing whitespace (`e7157cf7`)
- Implement Phase 216: Telefun In-Process Scoring Worker Enhancements (`0af05084`)

## 2026-09-04

- fix(ketik): revert minute-aware pacing to 1-20s responses (`ae9f867a`)

## 2026-09-03

- docs(phase-213): record gemini-3.8-flash pricing apply to production (`7c320bca`)
- feat(ai): swap default text model to gemini-3.8-flash + pricing migration (`ebcdbcd0`)

## 2026-08-23

- refactor(billing): unify AI pricing constants into @trainers/types (`a634671f`)
- docs(plans): add 018 execution notes, mark 018 DONE and 019 blocked-upstream (`2ae678b4`)
- refactor(web): unify spreadsheet IO onto exceljs, drop frozen xlsx package (`03c605ab`)
- test(e2e): fix deleted email, add mockAuth helper and magic link flow (`a8d1f317`)
- fix(web): correct PdktEducationSections doc comment and unused key assignment (`2b9f2644`)
- fix(pdkt): harden buildPdktEdu against malformed scoreBreakdown (`9386e0d4`)
- chore(graphify): update code graph after education layer batch (`8582579d`)
- test(web): fix 8 stale Telefun tests + impeccable audit fixes for education UI (`0d30fbef`)
- feat(edukatif): add education layer to Ketik/PDKT/Telefun evaluations (`f1c9e026`)

## 2026-08-22

- feat: enhance AGENTS.md and AGENT_WORKFLOW.md to enforce TDD loading for behavior changes (`dcc53497`)
- feat: update KETIK and PDKT panels to prevent duplicate consumer card rendering (`89a6bf55`)
- fix(tsconfig): resolve apps folder red in vscode - fix vite moduleResolution and dedupe @types/node (`c35f3594`)
- feat: add image alt support for scenarios and update related components (`9d4a6baa`)

## 2026-08-21

- feat(pacing): implement minute-aware pacing with fast same-minute option and add tests (`6c11ccbd`)
- fix(telefun): mute benar-benar senyapkan track mic agar rekaman agent tidak bocor saat evaluasi AI (`17c5dcbb`)
- feat: expand consumer dummy database KETIK/Telefun/PDKT (variasi tidak itu-itu lagi) (`56d57846`)
- fix: correct AI pricing to official rate cards (Gemini 3.7/3.5 + OpenAI) (`1cd3b754`)
- fix: adjust alignment of message panel in ChatInterface component (`dcf4fdfc`)
- fix: correct alignment of message bubbles for agent and user in KetikMessageBubble component (`135f4dc9`)
- feat: enhance UI components and improve accessibility in Ketik and PDKT modules (`4631a2f2`)
- feat: integrate TelefunMotionFrame component and enhance UI for phone simulation training (`c5879a8d`)

## 2026-08-20

- feat: update motion frame component and adjust layout for improved UI clarity (`dd53357c`)
- feat: replace ModuleWorkspaceIntro with KetikMotionFrame component for enhanced UI experience (`04e5b948`)
- feat: enhance voice quality assessment feedback and scoring criteria in Telefun analysis (`5597a5e8`)
- feat: update default AI model references to Gemini 3.7 across various components and tests (`d75d0810`)
- feat: update Gemini model references from 3.6 to 3.7 across tests and documentation (`140ac63e`)
- feat: add temperature support handling for reasoning models in OpenAI and AI model registry (`56ae6ce0`)
- feat: implement historical OpenAI Realtime model handling and cleanup (`5e93decf`)
- feat(tests): add OpenAI playback tests for watchdog behavior and response handling (`6b49bdac`)

## 2026-08-19

- feat(vercel): add README and project.json for Vercel configuration (`5a50a1ea`)
- fix(telefun): raise instruction length limits to 48k to match prompt builder (`64c505df`)
- feat(telefun): production feedback, scoring worker, Mini WebRTC (Trains A+B) (`60bd0082`)

## 2026-08-15

- perf(tests): curate fast/core test tiers and parallelize web workers (`be544638`)

## 2026-08-14

- fix(telefun): harden WebRTC phase 7 merge (`a30b9bcf`)

## 2026-08-13

- chore(graphify): refresh WebRTC interruption graph (`eaa7e6e3`)
- fix(telefun): avoid WebRTC double truncation (`2d980aa8`)
- chore(graphify): refresh WebRTC response graph (`4ae22351`)
- fix(telefun): enforce single-owner WebRTC responses (`929a427c`)

## 2026-08-12

- fix(telefun): allow production exact-cohort WebRTC (`376b0ca2`)
- fix(telefun): serialize WebRTC response creation (`34c94697`)

## 2026-08-11

- fix(telefun): align WebRTC persona and identity parity (`86c3ab53`)
- docs(telefun): record Phase 7 staging evidence (`2f3c225f`)
- feat(telefun): add WebRTC Full parity controls (`7c72a4fd`)
- docs(telefun): record successful paid re-smoke (`b3fda062`)
- fix(telefun): coalesce overlapping call starts (`b7c5ed89`)
- fix(telefun): repair WebRTC lease renewal (`f8d9cec1`)
- docs(telefun): record provider-free staging deployment (`929d53a1`)
- chore(graphify): refresh WebRTC dependency graph (`2b2545ba`)
- docs(telefun): record Phase 6 and production evidence (`eaf0c794`)
- test(web): add provider-free Chromium SDP gate (`c0cd6b10`)

## 2026-08-10

- fix(telefun): preserve WebRTC SDP and redact diagnostics (`8e9fdc36`)
- fix(telefun): trace WebRTC termination owners (`66b1a958`)
- fix(web): CSP media-src izinkan Supabase Storage utk playback rekaman (`00ad9e35`)
- fix(db): mark_telefun_recording_uploaded scoring_status ambiguous — kualifikasi v_session (`411a974d`)
- fix(web): webrtc broker fetch Illegal invocation — receiver binding (`4dbad96c`)
- fix(web): webrtc client observability + error code kategori + prevent overwrite (`8a5a8663`)
- fix(web): serve.json CSP google fonts + cache immutable asset (`77f326d4`)
- fix(telefun): webrtc no-attempt finalization + observability + size guard (`93e2a38b`)
- fix(web): telefun error mapping akurat — mic literal hanya untuk error mic (`cca72bb1`)
- feat(telefun): webrtc prompt parity — kirim live_prompt_instructions dari web ke OpenAI Realtime (`735332ba`)

## 2026-08-08

- feat: humanize UI copy for SIDAK agent directory and detail (`992dd3e7`)

## 2026-08-02

- chore: remove obsolete files and update .gitignore for new project structure (`306dbcb6`)
- chore(workflow): plans 013-017 — agent instructions, workflow lanes, orchestrator cost, test feedback, conditional knowledge tools (`474dc836`)
- feat(telefun): OpenAI WebRTC migration Phase 1-5 — POC to production hardening (`e3a307b5`)

## 2026-08-01

- fix(ui): konsolidasi design system & migrasi legacy palette ke tokens (fase 211) (`e356c918`)
- test(quality): hygiene suite — fix 20 failure, bersihkan parity/legacy, konsolidasi fragmentasi (`f36b8a96`)
- fix(security): resolve pnpm audit advisories and centralize test:core lists (`416846ac`)

## 2026-07-30

- fix(monitoring): lengkapi penilaian AI dan data konsumen di Riwayat Simulasi (`2f7892a5`)

## 2026-07-29

- fix: harden ketik and pdkt scenario image saves (`bc68733d`)

## 2026-07-28

- fix(sidak): align agent HTML reports with live view (`ba26c7d9`)
- fix: implement retry logic for PDKT evaluation invalid output (`1123599f`)
- feat: normalize 'pasrah' consumer difficulty to Hard and update related prompt guidance (`4f709457`)
- docs: note PDKT scenario identity override (`32a81630`)
- feat: add optional identity schema to PDKT scenarios and update prompt scenario schema (`901ad1cb`)
- feat: enhance evaluation response normalization and update scoring logic (`078093d7`)

## 2026-07-27

- feat: Refactor AI model capabilities and integrate OpenAI support (`7ccabcdb`)
- feat: add tests for Telefun scenario description without character limit (`1856e0da`)
- Refactor code structure for improved readability and maintainability (`b5c3679a`)
- feat: refactor PDKT scenario editor into a three-step wizard (`fe8f1964`)
- Refactor code structure for improved readability and maintainability (`e0826ef2`)

## 2026-07-26

- feat: Implement Telefun persona prompt improvements with enhanced guidance and stability (`16a9510d`)

## 2026-07-22

- fix(pdkt): update prompt budget to 200,000 characters and adjust related tests and documentation (`33de9964`)
- feat(pdkt): Implement prompt contract and remediation based on audit findings (`a8e8fc06`)
- refactor(ReviewModal): remove voice dashboard metrics and related UI elements (`3534be61`)
- fix(telefun): align end-call runtime with audit (`5d8318de`)

## 2026-07-21

- docs(ketik): document send-while-loading guardrail (`c02671d2`)
- fix(ketik): allow sending while consumer is typing (`8e0bc93d`)
- feat: enhance communication profile metrics and improve filler handling (`4102e90f`)

## 2026-07-20

- Implement requested application updates (`46674f75`)
- feat: enhance KETIK prompt limits and implement chat message compaction logic (`f3dfa529`)
- feat: add resolution score to ketik review and history (`ca0bdb06`)
- fix(telefun): run production server with tsx (`d732a347`)
- Add audit report for Telefun system prompt (`45157866`)
- feat: implement Telefun OpenAI readiness service and dual-provider architecture (`4d135a36`)
- docs: specify Telefun OpenAI voice gender parity (`75b7e3a8`)

## 2026-07-17

- Implement code changes to enhance functionality and improve performance (`4b370cf1`)
- feat(sidak): show agents sharing ranking positions (`a854b02a`)
- feat: include fallback label for inactive indicators in agent detail (`537f8348`)

## 2026-07-16

- feat: add agent detail ranking and forecast quickview (`92c4b11d`)
- docs(sidak): clarify least-findings quickview rank (`f952082e`)
- docs(sidak): design agent ranking forecast quickview (`4582af98`)
- feat(sidak): add hierarchical SLIK QA parameters (`a5eb1427`)
- Add tests and utility functions for SIDAK report data processing (`7c7f8018`)
- feat: add feature request for agent detail export in CSV, MD, and HTML formats (`f6e29930`)
- docs(sidak): plan HTML report variants (`405477ff`)
- docs(sidak): design interactive and static HTML reports (`47666483`)

## 2026-07-15

- Prioritize stronger root-cause matches in SIDAK clustering (`2bd02b6f`)

## 2026-07-14

- feat(docs): update architecture, database, deployment, and module documentation (`8f99533f`)
- feat(profiler): add upcoming birthdays endpoint and service functionality (`50f1f6fa`)

## 2026-07-13

- feat(telefun): enhance local history validation and management with corruption guard (`dd2f4f25`)
- Harden Telefun auth flow and session finalization (`b7523dc2`)
- Refine Telefun prompt-first runtime and session cleanup (`728c31c2`)

## 2026-07-10

- feat(telefun): implement simulation challenge handling and improve API validation (`03c8c6c1`)
- refactor(telefun): move conversation challenges into prompt (`98d08149`)
- Refactor SIDAK root-cause ticket evidence display (`15e0a5fd`)

## 2026-07-09

- feat(sidak): enhance agent root cause analysis with new ticket reference handling and improve UI components for better clarity (`1d655115`)
- feat(sidak): enhance agent root cause analysis with ticket references and improve UI components for better visibility (`63cfccae`)
- feat: add agent comparison table to SIDAK agent detail view (`c4543eeb`)
- feat(sidak): redesign SIDAK agent detail with new AgentAuditDossier component, enhancing layout and functionality (`2d6e36f5`)
- feat(sidak): add audit-root-cause-coverage script for measuring SIDAK QA coverage (`2dc78f3f`)

## 2026-07-04

- feat(sidak): enhance agent classification with findings slope and update tests (`f8ef3886`)

## 2026-07-03

- fix: update label for stability indicators to "Stabil/Stagnan" (`ec67d59c`)

## 2026-07-02

- feat: add support for PDF attachments in PDKT scenarios (`b099da1c`)
- Refine SIDAK forecast controls and coverage (`ab39d8cc`)

## 2026-07-01

- feat(sidak): add forecast submodule with folder-aware filters and enhance access-groups (`a7efd332`)
- Normalize SIDAK service scope to allowed leader service (`7c54486d`)

## 2026-06-30

- feat(access-groups): enhance team rule selection with subfolder support (`76dfd2f9`)
- Add SIDAK forecast module card (`ddf3daae`)
- Add SIDAK forecast route and agent forecast types (`7d7f404f`)
- Prevent selected service reset during stale agent detail load (`cee36844`)
- Fix SIDAK agent directory latest period selection (`04ce4b7c`)
- feat: add forecast visibility toggle (`41d9684c`)
- feat(sidak): add folder-aware filters and navigation (`805bdeb8`)

## 2026-06-28

- chore: update docs, AGENTS.md, design artifacts & graphify (`15ffadda`)
- refactor(ketik): chat interface visual refinement (`7f953d73`)
- refactor(pdkt): email interface redesign + evaluation (`e75fcad7`)
- feat(pdkt): scenario editor wizard (`e589dba7`)
- feat(pdkt): multi-recipient email targets (`6e61a3df`)

## 2026-06-26

- fix(sidak): guard empty counts in automatedCoaching useMemo (`eb983f43`)
- fix: skip unresolved indicators instead of falling back to 'Unknown' (`fcc04336`)
- fix(sidak): ganti filter bulan UUID range (.gte/.lte) ke period ID membership (.in) (`59ad3c67`)
- feat: add 'Logout dari Semua Perangkat' (revoke all sessions) feature (`3e139a35`)
- fix(telefun): block agent & leader from Telefun, allow agent on PDKT (`5834e3a0`)
- fix(ketik): add leader to role allowlist on POST /generate (`f3019490`)

## 2026-06-25

- feat: add Cache-Control headers for root and assets (`34ea338c`)
- fix: use routes + filesystem handle for proper SPA static asset serving (`bdbd5c01`)
- fix: exclude /assets/ from Vercel SPA rewrite to prevent CSS preload failure (`5e35ceac`)
- Phase 207 — Security headers, auth RLS fix, CORS hardening, KETIK duration UX & dep bumps (`e8c4bd9c`)
- Refactor SIDAK input flow and scoring parity (`c89b87d0`)

## 2026-06-23

- Clarify Telefun fillers radar target guide (`94d70893`)
- fix(telefun): prevent early 15 minute self-close (`c81366c5`)
- Prevent Telefun AI audio overlap on turn transitions (`aca0bac4`)
- Refine Telefun fillers scoring and docs (`94e3288b`)
- Restrict Telefun recording playback to signed URLs (`095a46e5`)

## 2026-06-22

- fix(telefun): repair seek & scoring production lifecycle contract (`f590013e`)
- fix: hide mobile sidebar and ignore root env files (`da0411c3`)

## 2026-06-21

- Refine settings modal typography and contrast (`6204fbfd`)

## 2026-06-20

- docs: add Contrast & Readability Rules to design docs (`4997218c`)

## 2026-06-19

- fix(pdkt): add agent role to frontend route guards for PDKT (`67102f46`)
- fix(pdkt): add agent role to PDKT allowedRoles in app-config (`2cd2b6ba`)
- feat(telefun): add context-window per-turn billing and per-minute audio cost (`5bedb9e4`)
- fix(telefun): clean up storage files during bulk history delete (`f191bf79`)
- feat(telefun): add FFmpeg server-side remux for seekable audio recordings (`814bbe31`)
- feat(telefun): skip maintenance warning for admin/trainer roles (`7a4c9e9c`)
- feat(types): add gemini-3.1-flash-live-preview to model registry (`c20e6667`)

## 2026-06-18

- chore(types): remove deprecated gemini-2.0-flash-lite model (`f162285b`)
- feat(telefun): add per-modality billing tracking for Gemini Live API (`9dc70243`)
- fix(billing): singleton upsert pattern + legacy fallback + MiMo model migration (`66cc4b2e`)
- fix: show all available service types regardless of folder filter (`34fff978`)
- fix: restore getSoftDeletedPesertaIds to return empty array (`5be50b60`)
- fix: use trainer_id in getSoftDeletedPesertaIds agent-directory.ts (`314d3eb6`)
- fix: add CORS headers to onError handler as safety net (`a453fd37`)
- fix: use trainer_id instead of user_id in profiler_peserta queries (`017437c9`)
- docs: update AGENTS.md with pagination fix and RPC migration details; add .hermes to .gitignore (`e558bf04`)
- fix(final-audit): propagate SIDAK metadata query errors (`750f001f`)
- fix(final-audit): harden scoped pagination and DB error propagation (`7156a48e`)
- fix(review): propagate DB errors instead of silently swallowing in ranking and leader-access services (`77652c88`)
- test(api): cover access groups count view (`bd3799fa`)
- refactor(api): migrate access groups counting to view (`c1260ba7`)
- feat(db): add access groups count view (`7162ced3`)
- test(api): add leader scope snapshot rpc integration coverage — deviation: cannot run locally (no .env.integration / Supabase bootstrap unavailable) (`98a5344d`)
- refactor(api): migrate leader scope snapshot to rpc (`cfb8bf9a`)
- feat(db): add leader scope snapshot rpc (`dff1372f`)
- test(api): cover profiler folder counts rpc mapping (`53ba6f5f`)
- refactor(api): migrate profiler folder counts to rpc (`84c97f40`)
- feat(db): add profiler folder counts rpc (`0ffaec2d`)
- test(audit): add high-risk pagination regressions (`26e464c7`)
- fix(audit): harden pagination ordering and helper usage (`bbbecc95`)
- fix(multiple): paginate Wave 4 backlog risk queries to prevent 1000-row truncation (`4c6c5cab`)
- fix(profiler): paginate Wave 3 admin workflow queries to prevent 1000-row truncation (`da0a8ba2`)
- fix(sidak,admin,profiler): paginate Wave 2 list/filter/count queries to prevent 1000-row truncation (`edeab669`)
- fix(sidak): paginate getAgentDetail and apply startMonth/endMonth filter that was being ignored (`d3e4b850`)
- fix(sidak): paginate refreshDashboardSummary to aggregate all findings per period (`7e51c96b`)
- fix(sidak): paginate getDataReportRows to prevent 1000-row truncation in chart/AI report (`74ae4213`)
- feat(api): add fetchAllPages generic pagination helper (`27ac4411`)
- fix(sidak): paginate getDashboardData qa_temuan query to prevent 1000-row truncation (`45d79b55`)

## 2026-06-16

- dokumentasi: update AGENTS.md Phase 203 + rebuild log untuk DeepSeek Direct Provider (`3c14456f`)
- dokumentasi: update AGENTS.md Phase 97 follow-up — middle clause weaving refactor (`70c56b10`)
- dokumentasi: update AGENTS.md Phase 202 + rebuild log untuk OpenRouter Error Refactoring & DeepSeek Models (`d4282951`)

## 2026-06-15

- dokumentasi: update AGENTS.md Phase 201 + rebuild log untuk SIDAK Dashboard & Ranking Default Filter Pairing (`4627f2c8`)
- dokumentasi: update SIDAK_LOGIC_AND_SCORING.md, AGENTS.md Phase 200, dan rebuild log untuk parameter normalization & three-block layout (`2c0fbe4f`)
- dokumentasi: tambah aturan wajib referensi design.md di AGENTS.md + dokumentasi Phase 199 finding delta semantics (`901a8a9a`)

## 2026-06-14

- dokumentasi: update architecture.md, SIDAK_LOGIC_AND_SCORING.md, AGENTS.md untuk forecast snapshot & stale attention (`2b2f4ed4`)
- docs: record stale forecast attention behavior (`24f14cc8`)
- feat: highlight stale SIDAK forecasts (`3e747eb6`)
- feat: detect stale SIDAK forecast snapshots (`67938cab`)
- fix(web): decouple sidebar rail active state from flyout open state (`58b70fd8`)
- dokumentasi: update phase progress and add rebuild log untuk UI Radical Redesign Wave (phase 197) (`7bc50a36`)

## 2026-06-13

- feat: landing page hero stack animated states (Phase 196 enhancement) (`671c6104`)
- feat: landing page hero stack cards (Phase 196) (`3fd3fe38`)
- docs: add design.md guidelines based on landing page overhaul (`7b9a57f7`)
- style: remove AI slop badge from AuthModal (`f3b08658`)
- fix: auth modal dark mode selector (`bf76c28b`)
- chore: redesign auth modal to match landing page concept (`fab66f3d`)
- feat: KETIK/PDKT mobile responsive enhancement (Phase 195) (`52b51669`)
- docs: update phase progress and landing page redesign log (`a7e41428`)
- fix: add allowedHosts for dev tunnel and CORS fallback for dev mode (`dae22cce`)
- feat: add mobile bottom tab bar navigation (`85ff3ebe`)

## 2026-06-12

- fix(eslint): relax no-restricted-imports to only block deprecated wrapper functions instead of entire useApi hook (`d4025a6b`)
- chore: telefun UI fixes + MV QA security test (`73e5cc4d`)
- feat(db): add rollback for all 39 migrations + fix RLS recursion (`6d6325c4`)
- fix(profiler): await rpc responses and document CORS fix (`09f22d49`)
- chore: ignore tsconfig.tsbuildinfo (`3bba67a3`)
- chore: tambah P1 plans + integration test scripts (`df492964`)
- docs: update docs untuk RPC migration + integration tests + rebuild logs (`4096e7c8`)
- feat(db): tambah migration scoring lifecycle + retry queue + tighten RLS (`b9923c1c`)
- chore: update config files for Hono RPC migration (`e6ff8011`)
- test(web): tambah Telefun end-call + finalizer tests (`21ac6771`)
- test(api): tambah PDKT mailbox RPC integration tests (`e62a6600`)
- feat(api): Telefun scoring retry queue + end-call idempotency (`1ad5d690`)
- feat(api): simplifikasi PDKT evaluation + tambah KETIK/PDKT service tests (`37bee640`)
- feat(web): migrasi Dashboard & Monitoring ke Hono RPC (`d20b285a`)
- feat(web): migrasi SIDAK module ke Hono RPC (`f68aa25d`)
- feat(web): migrasi Telefun module ke Hono RPC (`9ea1795d`)
- feat(web): migrasi KETIK module ke Hono RPC (`d23b9257`)
- feat(web): migrasi PDKT module ke Hono RPC (`188282c2`)
- feat(web): migrasi hooks ke Hono RPC (`2db7b473`)
- feat(web): migrasi lib services ke Hono RPC (`9a77dc5f`)
- feat(web): add Hono RPC client foundation (rpc-client + unwrap-response) (`c3edc708`)
- docs: update AGENTS.md dengan migration status RPC (`6886459e`)
- chore: tambah ESLint gate no-restricted-imports untuk hooks/useApi (`fd1e72e6`)
- test(web): migrasi monitoring-unauthorized-parity ke mock lib/api (`3962070c`)
- test(web): bersihkan dead mock functions wrapper useApi — access/sidak (`a55ac0f0`)
- test(web): bersihkan dead mock functions dari wrapper useApi (`9060df30`)
- feat(web): hapus wrapper functions dari useApi.ts (`43954636`)

## 2026-06-11

- fix(telefun): update lifecycle schema test for retry queue compatibility (`cd2e620e`)
- docs: add P1.6 telefun scoring retry queue rebuild log (`ca9d2470`)
- feat(telefun): auto-enqueue scoring on recording save + status-aware UI (`69caacd2`)
- feat(telefun): add durable scoring retry service and worker (`5b819922`)
- feat(telefun): add scoring error classification and exponential backoff (`e3829262`)
- feat(telefun): add scoring retry queue migration with next_attempt_at column (`9202e5c0`)
- chore: move plan from .herpes/ to .hermes/plans/, add .herpes/ to gitignore (`930c4c3d`)
- fix(p0): telefun coaching summary rpc contract - remove p_user_id, sha256 checksum, drop legacy overload (`9896b235`)

## 2026-06-10

- docs: add Phase 192 rebuild log for KETIK/PDKT custom scenarios draft payload (`0c1cb367`)
- docs: add missing rebuild log references for Phases 188-191, fix range (`0f0f5bf0`)
- fix(ketik,pdkt): support custom scenarios & consumer types via draft payload (`11dcb8b9`)
- fix: resolve tab text overlap in ReviewModal — add shrink-0, gap-6, scrollbar-hide (`73c8eed9`)
- fix(telefun): handle Gemini serverContent.interrupted for turn boundary (`39c62af8`)

## 2026-06-09

- docs: update AGENTS.md with Phase 191, fix doc numbering (`32eb0f61`)
- fix(telefun): transcript ordering & graceful shutdown drain (`aaa6768c`)
- feat(telefun): speaker & timestamp transcript from Gemini Live events (`b8562278`)

## 2026-06-08

- docs(sidak): Phase 188 Agent Detail zero score cache remediation + dokumentasi (`60413baa`)
- feat(sidak): add Pareto improvement insight with RCA analysis (`9670778d`)
- feat(admin): consolidate leader access cards with grouped UI (`14ef10a3`)

## 2026-06-07

- feat: implement 4-tier test strategy (targeted/core/fast/full) (`e510f33f`)

## 2026-06-06

- docs: Phase 186 Telefun Metrics Trust Boundary — dokumentasi + key files (`b805df9e`)

## 2026-06-05

- fix(telefun): refine assessment robust validation and hold caching (`e4d9b4ff`)
- feat(telefun): enforce frontend assessment trust boundary (`9a63faec`)
- feat(telefun): enforce backend assessment trust boundary (`1ef94579`)
- refactor(telefun): add canonical assessment parser (`55190a66`)
- test(telefun): characterize assessment trust boundary (`196cccd4`)
- docs: Phase 185 Monitoring History Delete Atomicity (`9af89773`)
- Telefun Hold Overtime & Deterministic Assessment (`019c29ee`)
- feat(vercel): backup deploy plan — SPA rewrite, OAuth callback route, CORS docs (`15cffb99`)
- feat(telefun): live reconnect lifecycle, AudioWorklet, 4-phase timing cues — server reconnect with backoff/session resumption, AudioWorklet mic processing with ScriptProcessorNode fallback, 4-phase time cues (2min/1min/30s/20s), keepalive ping (30s), prompt builder removed AI time limit, stalled watchdog threshold increase, docs update (Phase 123) (`0df8fbec`)
- fix: set framework null for static SPA on Vercel (`311a0654`)
- fix: use -w flag for root script in monorepo (`7fde7bc8`)
- fix: use explicit pnpm run for Vercel build command (`9fbde24e`)
- Add Vercel deployment support (turbo.json env + vercel.json + docs) (`7de0eff7`)
- docs(graphify): update AGENTS.md, GEMINI.md, graphify knowledge graph, and rebuild logs for Phase 121-122 (`f644eb63`)
- feat(telefun): implement telefun ai assessment radar consistency and cache normalizers (`aa8e4520`)
- fix(waiting-approval): prevent excessive Supabase polling — 5 min interval + visibility check (Phase 119) (`7b3bfb47`)
- feat(telefun): realtime microphone waveform with useMicrophoneActivity hook (Phase 120) (`c2db7d20`)

## 2026-06-04

- fix(telefun): Ursa voice fallback & performance — canonical voice registry, lazy review/chart, throttled audio (Phase 118) (`0544c044`)
- fix(ktp): canonical profiler-foto storage bucket — fix trainer manual input photo upload (Phase 117) (`8fc2b29f`)
- Phase 116: Telefun disable silence & dead-air detectors (`d948fbfd`)
- fix(ketik): [NO_RESPONSE] tag leak — defense-in-depth strip (`8b33d2e0`)
- fix(telefun): gender-first identity, orchestrator removal, audio encoding, radar fix (Phase 114) (`e617d07e`)
- docs(rebuild-logs): add Phase 113 profiler slides label fix (`f50dc4ea`)
- feat(profiler): EditPesertaModal tab-based layout redesign — 4-tab segmented form with animated transitions (`32c8e4e2`)
- docs: update AGENTS.md with Phase 111 & 112; add Phase 112 rebuild log (`247f0b16`)
- refactor(telefun): replace scattered failure flags with FinalizerStatus object (`e6ea4e0b`)
- feat(sidak): dashboard summary consistency fix — real-time scoring engine replaces MV/cache chain (Phase 110) docs(rebuild-logs): add Phase 110 SIDAK dashboard summary consistency fix docs: update architecture, database, scoring, and audit docs for Phase 110 test(sidak): add multi-period range summary test; refactor MV fallback test graphify: update knowledge graph for Phase 110 changes (`3a381a7f`)
- docs: update AGENTS.md with Phase 108 & 109; add rebuild logs docs(rebuild-logs): add Phase 108 SIDAK dashboard trend toggle & total temuan filter docs(rebuild-logs): add Phase 109 SIDAK agent score caching & score card UI overhaul feat(sidak): agent detail MV score caching with fallback (Phase 109) feat(sidak): SidakInputScoreCard UI overhaul — SVG ring, glassmorphism, live badge (Phase 109) test(sidak): update input parity tests for new score card UI (Phase 109) (`deb0b199`)

## 2026-06-03

- feat(sidak): toggle parameter trend chart show/hide with rotation animation (`8ae2d01c`)
- feat(sidak): add total temuan filter button (`9db2c86a`)
- feat(pdkt): evaluation sharing access fix for shared mailbox (Phase 107) (`c34a1ac2`)
- fix(pdkt): post-Phase 106 refinements — history ownership, skeleton loading, mailbox limit (`50a74f03`)
- feat(pdkt): bulk delete & soft delete RPC COALESCE fix (Phase 106) (`59bc42b2`)
- feat(pdkt): shared mailbox ownership with role-based delete auth (Phase 105) (`f2e212e2`)
- docs: update AGENTS.md with Phase 105 entries docs: add rebuild log for Phase 105 SIDAK RCA BKO tooltip fix feat(sidak): ParetoChart tooltip upgrade with full parameter names, category colors, No Category legend test(sidak): add ParetoChart component tests and dashboard parity tests (`c0877d45`)
- chore: pnpm 11.5.0→11.5.1 packageManager bump (`e9c22d41`)
- chore: turbo v2.9.14→v2.9.16 upgrade & sidak input BKO parameter fix (`a83e18e0`)

## 2026-06-02

- feat(sidak): dashboard KPI delta & compliance sparkline fix (Phase 103) (`de38eaed`)
- feat(sidak): parameter period isolation & rule version resolver (Phase 102) (`8f64044a`)
- refactor(sidak): input selection grid & card extraction (Phase 101) (`8995bb3b`)
- chore(graphify): update knowledge graph for Phase 100 changes (`24bd5e23`)
- feat(profiler): reorder auth fix, grid view, and API transport cleanup (Phase 100) (`ac75c78c`)

## 2026-06-01

- docs: remove RTK section from GEMINI.md, add Logout Guest Lock to auth-rbac docs (`aa9acc53`)
- feat(extract): AI usage categories, summary service, and KETIK review state machine (`622cc910`)
- docs: update AGENTS.md and GEMINI.md for Phase 98 (`47099bfb`)
- feat(pdkt): natural name context clues, structured AI image diagnostics (`670e924b`)
- refactor(pdkt): full route + service + frontend decomposition (Phase 96) (`21462899`)
- docs: update AGENTS.md and rebuild log for Phase 95 remaining changes (`6b58f891`)
- refactor(ai): extract robust JSON parsing library and adopt across all AI services (`5f7dc90e`)
- feat(pdkt): AI image generation remediation with backend orchestration (`fb4f8e3f`)
- feat(pdkt): settings modal visual polish alignment (`340e4439`)
- Harden PDKT consumer name and realistic mode (`16bb87a0`)
- feat(fallback): broaden placeholder handling and unify retry path (`90d15e5d`)
- feat(fallback): implement identity and company context fallback for KETIK, PDKT, and Telefun (`b9fff713`)
- feat(ai-usage): post-session detail breakdown by category (`cf7f6123`)
- feat: refine ai usage reporting (`0420c922`)
- fix(pdkt,ai-usage): handle PGRST204 schema cache and verify mailbox batch contract (`8f81fafe`)

## 2026-05-31

- chore(graphify): update knowledge graph after code changes (`ad9a38b5`)
- docs: update phase-90 docs, remove temp_plan.md (`4fa3fb65`)
- docs: sync architecture.md and README with phase 90 - types barrel, rebuild-logs range, test counts (`d17c7ce4`)
- docs: record phase 90 mega maintainability refactor and sync AGENTS.md (`a81d401a`)
- chore: upgrade pnpm 9.0.0 → 11.5.0 (`29655512`)
- docs(settings): record phase 88 normalization hardening and sync graph (`ec68b713`)
- docs: update AGENTS.md with phase 87 canonical commit + scenario script stale guard fix (`deebcd20`)
- docs(settings): record phase 87 canonical save refactor and sync graph (`a1bcac4d`)
- refactor(telefun): coerce settings parser boundaries (`49ebeef3`)
- test(telefun): cover settings parser coercion (`e2abc596`)
- refactor(settings): remove duplicate collection draft helper (`5f901057`)
- refactor(settings): type ketik template draft saves (`a3787426`)
- refactor(settings): route tab saves through crud form (`4ac92220`)
- refactor(settings): centralize draft item defaults (`6b1c11f1`)
- refactor(settings): allow normalized crud draft saves (`9cf5cd29`)
- test(settings): cover canonical crud draft commit (`1f5c9be1`)
- Phase 86: Settings Draft Type Safety Hardening (`bcdb1ca8`)
- refactor(settings): clean up settings type assertions and refresh graph (`34a5d34e`)
- docs: record phase 85 quality gate hardening (`5d0a9bbc`)
- chore: clear decomposition quality gates (`bc4c0191`)
- refactor(sidak): centralize input rule model (`ff5e2077`)
- docs: update knowledge graph after refactoring settings tabs (`af3234c4`)
- refactor(settings): remove cast-heavy duplicate save logic using applyCollectionDraft helper (`d0b47a8a`)
- refactor(settings): make draft commits immutable (`3d253602`)
- feat(phase-84): SIDAK input hooks decomposition (`18fa82dd`)
- feat(phase-83): settings modal full decomposition into per-tab sub-modules (`e667a15f`)
- feat(phase-82): KETIK service decomposition into 5 sub-modules (`fcc9bf24`)

## 2026-05-30

- feat(phase-81): KETIK ChatInterface message utils & pacing extraction (`e2a12d1b`)
- feat(phase-79): SIDAK route full decomposition (`d139ebc8`)
- feat(phase-78): extract SIDAK AI report + folders/agents from route to sub-modules (`9e16fbb7`)
- refactor: simplify sidak service barrel file and deduplicate service trends aggregation (`d9816364`)
- docs: update AGENTS.md with complete SIDAK decomposition docs (13 sub-modules + math-utils + structural tests) (`4082347e`)
- fix(test): increase ketik-settings-modal template test timeout to 15s (`61e33470`)
- fix(packages/types): add type:module export (`371707cb`)
- fix(types): circular dependency between index.ts and ai-models.ts causing Railway deployment crash (`75683360`)
- chore: sync graphify graph after GEMINI.md update (3425 nodes, 5967 edges) (`e0a4e102`)
- docs: add graphify rules to GEMINI.md (parity with AGENTS.md) (`1728bf82`)
- feat: graphify knowledge graph integration - install, build, AGENTS.md rules, .gitignore (`743d4a1d`)
- feat(phase-75): maintainability refactor — SIDAK service decomposition, Telefun API adapter, shared AI registry, settings modal decomposition, Telefun recording fix (`836aba8a`)
- feat(sidak): display current month next to agent score percentage (`3dc0523f`)
- fix(sidak): restore Top 5 month sync and stabilize web tests (`df95abd8`)

## 2026-05-28

- feat(monitoring): remove redundant category filter buttons on token usage tab (`d033d365`)
- docs: add pre-push checklist rule (lint → build → test) to AGENTS.md (`97cf2fc7`)
- feat(monitoring): redesign history layout to spacious paginated table view and add dynamic growth KPI cards (`da151192`)
- docs & feat: phase 71 monitoring redesign and visual polish (`e7a289b8`)
- docs: monitoring telefun history schema fix — align queries to Vite columns (`8324d0f3`)
- feat: monitoring page redesign — chat-first detail panels, Telefun recording & score normalization (`419fd35e`)
- docs: replace ECC default with Superpower Skill, keep ECC for complex tasks (`da398b84`)
- feat: AI usage cost breakdown in module usage buttons & modals (`877622f0`)
- fix: AI usage delta timing — KETIK/PDKT/Telefun review cost capture (`bc29252c`)
- docs: update Phase 67 rebuild log with Hono Variables generic fix (`b14a6c96`)

## 2026-05-27

- fix: PDKT mailbox error handling, API env bootstrap, and docs update (`ddc085a8`)
- fix: KETIK review progress stuck at 5% and scores always 0 (`c3f192a3`)
- fix: replace upsert with select-then-insert in triggerKetikAIReview, add unique index migration (`40b7e354`)
- fix: extract fenced JSON from AI response, add errorMessage to status, fix env bootstrap path (`aaa6d5f1`)
- fix: reclaim stale queued/expired jobs, await processing, add polling timeout (KETIK review V2) (`70ff9a50`)
- fix: repair KETIK AI analysis failure - sanitizer opt-out, canMarkFailed, route job state, provider fallback, status reconciliation (`69b61cb4`)
- feat: add UI/UX Pro Max skill (install + docs) and gitignore .opencode/ (`49738f0d`)
- fix: wrap Mermaid edge label in quotes to fix GitHub parse error (`4869fd53`)
- fix: add simulation_duration column to ketik_history to fix session save failure (`df279832`)
- docs: update Phase 65 rebuild log with post-commit fixes (remove limit, subtitle context, index fix) (`f007b513`)
- fix: resolve index is not defined error in Sidak Ranking view (`b1bd0e6d`)
- feat: display previous rank context subtitle under rank change badges (`16336bdb`)
- feat: remove 20-agent limit from Sidak Ranking API (`0ab85264`)
- docs: add rebuild logs for Phase 64 & 65 (ranking filter fix + rank change indicator) (`3274d9e7`)
- docs & feat: enable monthly rank change indicators (Phase 65) (`aa11545a`)
- docs: sync GEMINI.md with AGENTS.md, add RTK rules section (`b31914db`)
- docs & feat: implement YTD Agent Ranking position change indicator (Phase 65) (`2d46d634`)
- docs & feat: fix monthly Agent Ranking month filter bug (Phase 64) (`9892c86e`)
- feat(sidak): Sesi Tanpa Temuan legacy parity (phantom padding) (`935baf02`)
- docs: rewrite README in Indonesian (`37794436`)
- fix(sidak): ranking service filter shows all available services, not just Call (Phase 62) (`3c217a12`)
- fix(phase-60): resolve Railway build errors and 2 pre-existing test failures (`a42b8a6e`)
- phase-61: SIDAK Input Period + Temuan Legacy Refresh (`b2995a8f`)
- feat(sidak): fix Top 5 Pengurang Skor Terbesar with full legacy parity (Phase 60) (`24d1578f`)

## 2026-05-26

- fix(sidak-input): add missing ArrowLeft import causing Railway build failure (Phase 58a) (`3f237447`)
- feat(sidak-input): restore visual & navigation parity with legacy (Phase 58) (`db6a4f2d`)
- fix(migration): add deduplication DELETE before creating unique index (`d61731f5`)
- feat(sidak-import): fix duplicate detection, no_tiket passthrough & reverse crash (Phase 57) (`95b7d15e`)
- fix: cast ServiceType[] to string[] in includes check for TS strictness (`2d06c30a`)
- feat(leader-scope): harden folder/service scope visibility with shared snapshot, KTP metadata scoping, SIDAK service_type enforcement, and frontend normalization (Phase 56) (`947a15d2`)
- feat(telefun): communication profile radar chart 2-series with AI insight and zoom modal (Phase 55) (`c5cc0a6c`)
- feat(mv-security): terminal re-harden mv_qa_period_summary after contract restore (Phase 54) (`29dd011e`)
- fix(leader-access): shared approval resolver, scope parity for module=all, route guard bypass fix (`ca25c506`)
- fix: LeaderAccessGate light mode readability - use CSS variable tokens (`7585947c`)
- fix: upgrade LeaderAccessGate UI, add leader to PDKT, remove QA from PDKT (`a9beba8e`)
- feat(approval): leader KTP backend scope filter, access-status API, and frontend gate (`bef2cfe4`)
- fix(auth): use VITE_APP_URL for reset password and OAuth redirectTo (`631baa9f`)
- fix(phase-51): guardResetPassword blocking active users + PASSWORD_RECOVERY race condition (`8eaeb041`)
- phase-51: auth login, reset redirect & approval guard hardening (`14f6433f`)
- docs: replace Superpowers with ECC plugin in AGENTS.md (`2db2e381`)
- feat(phase-50): Railway Login Non-Admin E2E Fix (`719f22df`)
- fix: TS build errors in synthetic mailbox replay item (`44ded142`)
- phase-49: PDKT legacy parity hardening (`e36e654c`)
- phase-48: KETIK Legacy Parity Upgrade -- 3-tier time instruction, strictScriptMode, allowSolutionAcknowledgement (`f6677c02`)
- docs(telefun): add dead-air double-fire hotfix to phase 47a rebuild log (`13e17b1e`)
- fix(telefun): disable manual dead-air detection when realistic mode orchestrator is active (`49c2ec01`)
- feat(telefun): call UI parity, legacy prompt builder, replay annotation generation & service hardening (phase 47a) (`d83bc38c`)

## 2026-05-25

- feat & fix(telefun): functional hardening, legacy parity V2, utility gaps closure, and test coverage (phase 47) (`8eef8f14`)
- docs & feat(telefun): stabilize end-call lifecycle & finalize hardening (phase 46) (`a09b98e7`)
- docs & feat(telefun): production voice save repair and session finalizer (Phase 45) (`b90c9f7e`)
- docs & feat: implement Telefun Railway force-close and legacy parity fix (`79675537`)
- chore: ignore supabase config.toml and .gitignore from CLI (`624fecf7`)
- feat(telefun): add consumer_phone and consumer_city columns migration (`4efd4724`)
- fix: add favicon.ico and link tag to prevent decode warning (`5dd1aa67`)
- docs & feat: phase 43 telefun schema fix and recharts dimension guard (`87c9381b`)
- docs & fix: implement logout redirect fix and route guards hardening (Phase 42) (`a284f173`)
- docs: comprehensive deployment guide — railway env vars, cors, rebuild logs phase 40-41 (`8d0c4f91`)
- feat(deploy): guard against vite dev server on railway — prevent OOM exit 137 (`a3915a7a`)
- feat(deploy): railway healthcheck hardening — lock root start to web-only, add smoke test, service-specific scripts (`1e0cc228`)
- chore: remove hardcoded credentials from apply-migration.js, add to .gitignore (`db7bb785`)
- fix(deploy): use serve for web production, move tsx to api dependencies (`7fe5b417`)
- chore: remove global railway.toml for service-specific dashboard config (`a8597112`)
- fix: vite preview healthcheck port — explicit preview.port block for railway (`5a0955c5`)
- fix: use direct web start command in railway deploy, skip turbo rebuild (`2c6711dd`)
- fix: pin node.js to v22 via .node-version for railway/nixpacks (`6ef87c7a`)
- fix: phase-39 railway deployment OOM fix — vite preview in production (`985485cb`)
- docs: update README with project overview (`6e00fb65`)
- docs: add phase-37 database legacy parity audit log (`fbb63855`)
- feat: phase-38 database legacy parity remediation (`6931fe93`)

## 2026-05-24

- docs: fix AGENTS.md phase numbering (35=monitoring visual, 36=dashboard post-login) (`5cea7024`)
- feat(monitoring): unauthorized & visual parity fix (`80d1c68e`)
- feat(phase-35): dashboard post-login legacy parity (`8c3029b2`)
- feat(phase-34): monitoring & activity logs legacy parity (`09815371`)
- feat(phase-33): access approval & access group legacy parity hardening (`038d3d8f`)
- fix: fail-closed sidak period delete + docs phase 32 (`e1ff69da`)
- phase 31: dashboard user management legacy parity (`6fb0264a`)
- phase 30: sidak input stability & qa baseline recovery (`6968bfad`)
- feat: sidak agents load-more copy parity (`ac93fd43`)
- feat: phase 28 sidak ranking fatal legacy parity (`f8bb3f16`)
- feat: phase 27 sidak agent detail temuan history parity (`a91007f1`)
- feat: phase 26 sidak parameter legacy parity (`223a34cd`)
- chore: reorder setPage declaration before useEffect in SidakAgentsPage (`01293494`)
- feat: add Telefun maintenance warning gate with legacy parity (`2f7bb241`)

## 2026-05-23

- chore: commit pending sidak phases + docs update (`de8c41c9`)
- feat: multi-service separation for agent detail page (`1a3033d4`)
- docs: update test count, add phase 23 progress, update relevant files (`cad6c92f`)
- feat: profiler parity fixes + ui bug fixes + docs update (`69b986b0`)

## 2026-05-22

- feat: Telefun settings CRUD + UI overhaul (`0b60eec2`)
- feat: phase 22 telefun parity + prettier formatting & code refactor (`2e95ce89`)
- feat: role hardening + AI logging enhancement + showArchived filter (`067d2d1d`)
- fix: harden telefun replay and profiler integrity (`9593d960`)
- docs: update documentation for AI failure logging, MV, soft-delete exclusion + new migrations (`353c7e65`)

## 2026-05-21

- feat: hardening P0 — migration idempotency + API role enforcement + RLS gaps (`a9dad903`)
- docs: perbaiki path plan ke subfolder html/ dan markdown/ (`6ae02602`)
- docs: pertegas plan wajib di folder plan/, bukan di folder lain (`50271415`)
- docs: wajibkan referensi Superpowers Skills di setiap task (selain context7) (`cbefcb1f`)
- feat: add ESLint 9 flat config with typescript-eslint + react-hooks + react-refresh (`161bb699`)
- refactor: centralize auth profile fetching with fetchAuthProfile utility (`e18156cd`)
- feat: complete 5 frontend checklist items (change reason, preview, upload validation, telefun CRUD, DOCX export) (`f6ac3823`)
- docs: add Spec-Driven Development & dual-format plan rules to AGENTS.md and GEMINI.md (`c11fd12e`)
- fix: namespace PDKT settings under settings.pdkt to prevent overwriting KETIK settings (`b354240e`)
- KETIK UI rewrite, alert→notify sweep, project docs (`723cbe50`)
- Phase 19: Frontend checklist fixes (P0-P2) (`0bfeae90`)

## 2026-05-20

- fix: align KETIK duration with legacy (5/10/15 + custom); complete PDKT carbon copy parity (`97a4dd12`)
- test: add pdkt mailbox evaluation ux tests (`9260c09d`)
- feat: align pdkt mailbox evaluation ux with legacy (`5ae477aa`)
- feat: full KETIK carbon copy parity with legacy module (`b4875f11`)
- feat: centralize pdkt settings and session config (`c4d9041b`)
- feat: align pdkt ai generation with legacy (`b3e69f0d`)
- fix: align pdkt mailbox rpc contract (`508fdc33`)
- docs: map pdkt carbon copy gaps (`ec2af1cc`)
- feat: sync auth profile schema and role handling (`9d91c27d`)

## 2026-05-19

- db: scaffold carbon copy parity schema and rpcs (`26af6496`)
- feat: replicate admin user and group management features, add docs (`9cda42e1`)
- docs: update AGENTS.md, GEMINI.md + add phase-14 testing log (`e8af2974`)
- feat: add frontend component + hook tests (vitest + testing-library + jsdom) (`e16e3782`)
- feat: add vitest + 62 unit tests for scoring, sidak-service, profiler-service (`3dcfe6a7`)
- docs: update AGENTS.md, GEMINI.md + add phase-12 (polish) and phase-13 (perf) logs (`c7097f48`)
- perf: code splitting + lazy loading — reduce main bundle 79% (`a1735a22`)
- fix: Polish & QA — loading states, empty states, error handling, remove fake drag handle (`40cc4af4`)
- docs: update AGENTS.md + add phase-11 log for SIDAK Reports (`71d963ff`)
- feat: add SIDAK Reports module (data + AI) (`ecb63806`)
- chore: env config fixes + migration reorder (`5e76b4ed`)
- feat: frontend matching + profiler module (`0863ace4`)
- chore: add .vscode/, *.log, .DS_Store to gitignore (`95fbba3a`)
- Complete full rebuild: SIDAK Core, KETIK, PDKT, AI Monitoring, Excel Upload, Telefun WS, Hardening, Deployment (`15c248ce`)
- feat(web): implement dashboard layout and routing (`e95dd747`)
- feat(web): add dashboard route (`4987de5c`)
- feat(web): add landing page route (`db229205`)
- feat(web): setup root route (`0602901d`)
- feat(web): add DashboardLayout component (`3854f88c`)
- docs: synchronize documentation and plans with context7 requirement (`54bd04fe`)
- feat(web): implement auth store and supabase client (`39f29282`)
- feat(api): implement auth middleware and supabase admin client (`d295160a`)
- docs: create project-specific AGENTS.md synchronized with GEMINI.md (`c1a074a4`)
- docs: add PRD, specs, and implementation plans (`fbabd007`)
- feat: scaffold vite web with hono rpc client (`e4ad56fa`)
- feat: scaffold hono api with rpc export (`827ad900`)
- feat: add shared types package (`1e7d6c2f`)
- chore: initialize monorepo foundation (`7e4cea0d`)
- Initial commit (`1f070d14`)
