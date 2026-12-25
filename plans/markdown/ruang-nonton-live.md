# Ruang nonton live (Lane D)

Rencana untuk Fajar dan mockup: dokumen "Rencana ruang nonton" dan artifact mockup di proyek. Berkas ini memuat bagian teknis tahap 1.

## Requirement

- Admin/trainer membuka ruang berisi 1–4 peserta resmi dan satu skenario KETIK. Pembuat ruang dan admin yang mengendalikannya.
- Cara masuk akun: `terbuka` (bawaan, tanpa kode), `kode` (6 karakter), `proyektor` (hanya pengendali). Login selalu wajib.
- Tautan tamu opsional untuk orang tanpa akun: mati saat ruang ditutup, bisa diganti, nama peserta disamarkan secara bawaan, dan hanya menampilkan peserta yang dipasang trainer di layar.
- Peserta tidak mendapat notifikasi atau tombol. Simulasi KETIK pertama yang ia mulai selama ruang terbuka otomatis memakai skenario ruang dan masuk ke ruang.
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

Tahap berikutnya: 2 PDKT live, 3 Bahas bersama (nilai AI dibuka oleh trainer).
