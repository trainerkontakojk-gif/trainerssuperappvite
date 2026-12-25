# Ruang nonton live (Lane D)

Rencana untuk Fajar dan mockup: dokumen "Rencana ruang nonton" dan artifact mockup di proyek. Berkas ini memuat bagian teknis tahap 1.

## Requirement

- Admin/trainer membuka ruang berisi 1–4 peserta resmi dengan skenario KETIK masing-masing (lihat "Skenario per peserta"). Pembuat ruang dan admin yang mengendalikannya.
- Cara masuk akun: `terbuka` (bawaan, tanpa kode), `kode` (6 karakter), `proyektor` (hanya pengendali). Login selalu wajib.
- Tautan tamu opsional untuk orang tanpa akun: mati saat ruang ditutup, bisa diganti, nama peserta disamarkan secara bawaan, dan hanya menampilkan peserta yang dipasang trainer di layar.
- Peserta tidak mendapat notifikasi atau tombol. Simulasi KETIK pertama yang ia mulai selama ruang terbuka otomatis memakai skenarionya di ruang itu dan masuk ke ruang.
- Penonton baru melihat isi setelah trainer menekan "Mulai siaran". Penonton hanya membaca, bisa menggulir sendiri, dan tidak bisa menulis.
- Balasan konsumen yang belum terkirim ke peserta tidak pernah dikirim ke penonton.
- Peserta di ruang itu tidak bisa menonton sebelum simulasinya selesai.
- Maksimal 50 penonton. Ruang tertutup sendiri setelah 3 jam. Tidak ada rekaman.

## Design

- Status ruang satu union: `persiapan → siaran → ditutup` (juga `persiapan → ditutup`). Transisi hanya lewat `nextLiveRoomStatus` (`packages/types/src/live-rooms.ts`), dan setiap UPDATE memakai `WHERE status = <status sebelumnya>`. Ruang yang lewat `closes_at` dibaca sebagai `ditutup`.
- Tabel `live_rooms` dan `live_room_participants`, service_role-only, RLS aktif tanpa policy. `create_live_room` membuat ruang dan pesertanya dalam satu transaksi dan menolak peserta yang masih ada di ruang lain.
- `start_ketik_session` (tanda tangan tetap) mengaitkan sesi ke ruang dalam transaksi yang sama bila snapshot membawa `liveRoomId`, sehingga ruang yang baru ditutup tidak bisa terisi.
- `GET /v1/live-rooms/:id/watch` dan `GET /public/live-rooms/watch` di-poll tiap 2 detik. Server memuat satu ruang paling sering sekali per detik untuk semua penonton, dan hanya mengirim isi bila `version` berubah.
- Kehadiran penonton disimpan di memori proses API (hilang dan terisi lagi dalam 2 detik saat deploy). Ini benar selama API satu proses; pindahkan ke database sebelum menambah instance.
- Tamu: token acak 192 bit di fragmen tautan (`/ruang-tamu#…`), jadi tidak masuk log server. Setelah token sah, permintaan dihitung per tamu, bukan per IP, supaya satu Wi-Fi tidak saling memblokir; token salah tetap dihitung per IP.

## Akses dan data

- `live.rooms.manage`: admin, trainer. `live.rooms.watch`: semua peran.
- `anon`/`authenticated` tidak mendapat hak apa pun di tabel dan fungsi baru.
- Rollback menghapus kedua tabel (daftar ruang saja; percakapan dan riwayat KETIK tetap).
- Urutan: migrasi dipasang di produksi **sebelum** merge. API baru membaca tabel ini setiap kali sesi KETIK dimulai.

## Tasklist

1. `live-rooms-api.spec.ts` (backend nyata) dan `ruang-nonton.spec.ts` (hermetic, `@hp`), RED lebih dulu.
2. Migrasi, rollback, tipe, kapabilitas.
3. Layanan dan rute API, pembatas tamu, kaitan ke sesi KETIK.
4. Halaman `/ruang-nonton`, `/ruang-nonton/$id`, `/ruang-nonton/$id/kendali`, `/ruang-tamu`.
5. Dokumen, changelog, gerbang akhir.

## Tahap 2: PDKT

- Ruang punya modul: `ketik` atau `pdkt`. Ruang PDKT tidak membawa skenario; trainer menyiapkan email untuk peserta lewat PDKT seperti biasa, dan email peserta resmi yang ia buka tampil di ruang. Selama belum dibalas, ruang mengikuti email yang sedang dibuka; setelah satu balasan terkirim, tempat peserta terkunci ke email itu.
- Kolom baru `live_room_participants.mailbox_item_id`. Email hanya bisa ditempatkan kalau ditujukan ke peserta itu dan belum dibalas.
- Layar peserta bertanya ke `POST /v1/live-rooms/activity` apakah ada ruang yang menonton email ini (tiap 15 detik). Isi draf baru dikirim setelah jawabannya ya, paling sering tiap 1,5 detik saat berubah dan 8 detik saat diam.
- Yang dikirim: langkah (`LIVE_PDKT_STEPS`), paragraf di layar, dan draf. Semuanya dari kejadian nyata, tidak ada animasi palsu. Draf hanya ada di memori proses API, tidak ditulis ke tabel mana pun.
- Diam lebih dari tiga kiriman berarti layar peserta tidak aktif, dan penonton melihatnya begitu.
- Saat peserta membaca atau berpikir, penonton melihat "Pertanyaan untuk penonton" yang sudah disiapkan (tanpa AI).
- Skenario, kunci jawaban, dan penerima email tidak pernah dikirim ke penonton.
- Migrasi `20261225140000_live_rooms_pdkt_and_scenarios` dipasang sebelum merge. `create_live_room` memakai bawaan `p_module = 'ketik'` supaya API lama tetap jalan selama deploy.

### Skenario per peserta (KETIK)

- `live_room_participants.configuration` menyimpan skenario tiap peserta: salinan Penugasannya (`scenarioId: null`) atau satu skenario pilihan trainer untuk ruang itu. Disalin saat ruang dibuat, jadi perubahan Penugasan atau Pengaturan sesudahnya tidak mengubah ruang yang terbuka.
- Penugasan tidak pernah ditulis dari ruang. Setelah tempat peserta di ruang terpakai, simulasi berikutnya kembali memakai Penugasan.
- Peserta tanpa Penugasan wajib dipilihkan skenario; server menolak dengan `LIVE_ROOM_ASSIGNMENT_MISSING`.
- Kolom `live_rooms.scenario_title` dan `live_rooms.configuration` tidak dipakai lagi, disimpan untuk API lama selama deploy. Boleh dihapus lewat migrasi terpisah setelah tahap ini berjalan di produksi.

Tahap berikutnya: 3 Bahas bersama (nilai AI dibuka oleh trainer).
