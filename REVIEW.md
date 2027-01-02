# Instruksi review: Trainers SuperApp

Dipakai AI saat menilai perubahan kode. Aturan kerja umum ada di `AGENTS.md` dan tidak diulang di sini. Nomor PR menunjukkan kejadian nyata yang melahirkan aturannya.

## Cara menulis temuan <!-- tinjau ulang: 2027-07-02 -->

- Tulis dalam bahasa Indonesia sederhana. Kalimat pertama: apa yang dialami pengguna dan kapan. Sebab teknis dan `file:baris` menyusul.
- Setiap temuan Important menyebut satu skenario konkret (masukan atau keadaan, lalu hasil yang salah) dan `file:baris` yang benar-benar dibaca, bukan tebakan dari nama fungsi.
- Repo ini publik. Jangan menyalin data orang, nomor laporan, atau token ke temuan. Untuk celah keamanan yang sudah ada di `main`, tulis lokasi dan dampak umumnya saja, tanpa cara memanfaatkannya.

## Yang dihitung Important <!-- tinjau ulang: 2027-07-02 -->

- Data terlihat atau bisa diubah oleh orang yang tidak berhak.
- Angka QA, skor, periode, atau biaya yang salah.
- Data hilang, tertimpa, atau tidak ikut tersimpan.
- Kegagalan yang tampil sebagai berhasil, kosong, atau "tidak ditemukan".
- Panggilan, sesi latihan, atau penilaian AI yang macet atau terputus.
- Migrasi yang merusak versi lama yang masih berjalan, atau rollback yang membuka akses.
- Beban yang tumbuh seiring jumlah data, misalnya membaca seluruh tabel untuk satu angka.

Gaya, penamaan, dan saran merapikan kode paling tinggi Nit. Laporkan paling banyak lima Nit per review.

## Jangan dilaporkan <!-- tinjau ulang: 2027-07-02 -->

- Hal yang sudah ditolak CI: lint, tipe, format, CHANGELOG, urutan dan kelengkapan berkas rollback, model id, akses Supabase langsung dari web.
- `pnpm-lock.yaml`, `docs/archive/`, `plans/`, `mockups/`, `.hermes/`.
- Saran `REVOKE EXECUTE` untuk fungsi database. Di versi Postgres kita itu bisa membuat database crash; penolakan ada di dalam fungsi (`docs/architecture.md`).

## Selalu periksa

### Akses dan data pribadi <!-- tinjau ulang: 2027-07-02 -->

- Route baru atau yang diubah membatasi leader sampai agen, tim, dan layanan yang disetujui. Batas yang sama berlaku untuk isi menu pilihan, angka ringkasan, dan file unduhan, bukan hanya daftar utama.
- Pemeriksaan akses melihat status akun (aktif, belum disetujui, berakhir), bukan hanya perannya, juga di fungsi database dan RLS (#193, #264).
- Kuota, batas permintaan, dan kepemilikan memakai identitas yang sudah diverifikasi server, bukan nilai dari body atau header yang bisa ditulis pemanggil (#79, #148).
- Foto dan berkas privat dikirim lewat tautan sementara (`withProfilerPhotoUrls` untuk foto peserta), dan responsnya memakai `Cache-Control: private, no-store` (#270). Berkasnya ikut dihapus saat datanya dihapus atau diganti (#305).
- NIK, nomor telepon, nomor laporan, dan isi percakapan tidak masuk log, pesan error, log aktivitas, atau URL. Data contoh dan tes jelas fiktif.
- Kunci jawaban latihan dan data rahasia skenario tidak ikut dalam respons ke peserta.

### Kegagalan dan data yang tersimpan <!-- tinjau ulang: 2027-07-02 -->

- Hasil Supabase `{ data, error }`: `error` diperiksa sebelum `data` dipakai. supabase-js tidak melempar error, jadi `error` yang diabaikan berubah menjadi daftar kosong, "tidak ditemukan", atau pemeriksaan yang lolos.
- Layar membedakan gagal memuat dari kosong, dan menyediakan Coba lagi (#260). Hapus data meminta konfirmasi dan memberi tahu bila gagal (#289).
- Setelah filter, bulan, atau orang diganti, data lama tidak tampil di bawah judul baru. Dengan `useApi`, cocokkan `dataPath`.
- Pola baca, ubah, lalu simpan berhenti bila bacaannya gagal. `user_settings` dipakai bersama oleh KETIK, PDKT, dan Telefun, jadi tulis lewat `guardedUserSettingsWrite`.
- Field baru diikuti dari formulir, skema zod, service, sampai kolom database, di semua jalur: tambah, ubah, impor, dan ekspor. Zod membuang field yang tidak dikenal tanpa pesan.
- Jawaban AI yang tidak lengkap atau tidak valid menjadi gagal, bukan skor 0, dan telaah ulang yang gagal tidak menghapus hasil lama (#319). Bila koneksi putus, statusnya ditanyakan ke server, bukan dianggap gagal (#318).
- Cache tidak menyimpan hasil yang gagal (`shouldCache` di `createTtlCache`) dan dikosongkan setelah data diubah.

### Angka QA dan tanggal <!-- tinjau ulang: 2027-07-02 -->

- "Periode berjalan" dan periode dari sebuah tanggal selalu lewat `getSidakOpenPeriod` dan `getSidakPeriodOfDate`, bukan bulan kalender (#213, #271). Uji batas 15 ke 16 Desember dan pergantian tahun.
- Skor dihitung dari `qa_temuan` dengan versi aturan periodenya, bukan dari tabel ringkasan `qa_dashboard_*` (#129). Hitungan temuan memakai `isCountableFinding`, dan pengecualian staf memakai `isAgentExcluded`. Salinan rumus baru dilaporkan.
- Filter tahun, bulan, tim, dan layanan berlaku untuk semua panel di halaman dan file unduhannya (#90, #289).
- Tanggal untuk label, batas hari, dan nama file dihitung dalam WIB. `toISOString()` memberi tanggal kemarin sebelum pukul 07.00.

### Kecepatan dan biaya <!-- tinjau ulang: 2027-07-02 -->

- Supabase memotong hasil di 1.000 baris. Pembacaan penuh memakai `fetchAllPages` atau `fetchAllByIdPartitions` dengan urutan yang unik.
- Daftar pilihan, hitungan, dan pengecekan "ada atau tidak" tidak mengunduh semua baris (#66, #276).
- Daftar hanya mengambil kolom yang tampil. Percakapan, hasil AI, dan lampiran baru diambil saat dibuka (#120, #121). Berkas tidak disimpan sebagai base64 di JSON (#119).
- Bacaan yang tidak saling bergantung berjalan bersamaan, tanpa query di dalam loop (#272). Filter atau urutan baru pada tabel yang terus tumbuh punya indeks (#91, #123).
- Halaman dan pustaka berat dimuat saat dibutuhkan, tidak ikut muatan pertama web (#232, #316).
- Setiap panggilan AI tercatat biayanya, termasuk yang gagal, token berpikir, dan gambar (#93, #94, #159).

### Migrasi, deploy, dan tes <!-- tinjau ulang: 2027-07-02 -->

- Selama deploy, versi lama dan baru memakai database yang sama. Migrasi menambah dulu; menghapus atau mengganti nama menyusul di deploy berikutnya. Bila migrasi harus dipasang sebelum merge, PR menyebutnya.
- Rollback mengembalikan keadaan sebelumnya, tidak memberi akses lebih luas, dan data yang hilang disebut di `supabase/rollbacks/README.md`.
- Panggilan dan pekerjaan latar tetap selesai dengan rapi saat server dihentikan untuk deploy (#160).
- Spec browser baru terdaftar di `apps/web/e2e/hermetic-specs.txt` atau bertanda `@hp`; kalau tidak, CI tidak pernah menjalankannya (#259, #322).
