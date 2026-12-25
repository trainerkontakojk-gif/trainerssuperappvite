# Penugasan skenario ke peserta resmi (Lane D)

Permintaan Fajar (24 Des 2026): skenario melekat ke peserta resmi yang dipilih agen, jadi KETIK dan Telefun tidak perlu diatur di tiap perangkat; di PDKT peserta tidak bisa membuka email yang bukan untuk mereka. Mockup disetujui dengan pilihan "Setuju, tanpa PIN": https://claude.ai/artifact/Cgv6uNXUrrViyQaDbdYMmo

## Kontrak

- Satu penugasan per peserta per modul (`ketik`, `telefun`) di tabel `simulation_assignments`. Bisa berisi beberapa skenario; tiap sesi mengambil satu secara acak. Karakter, durasi, model, dan tempo disalin dari Pengaturan trainer saat menugaskan. Identitas konsumen tetap dari akun yang memulai.
- Menugaskan lagi mengganti yang lama. Sesi yang sudah berjalan tidak berubah.
- Urutan sumber skenario KETIK: penugasan peserta (yang dipilih, atau yang tertaut ke akun agen/leader), lalu penugasan akun yang lama, lalu pengaturan akun (hanya admin/trainer). "Diri sendiri" di akun admin/trainer selalu memakai pengaturan akun.
- Pemilih peserta memberi tahu bahwa skenario sudah disiapkan, tanpa menyebut judulnya.
- PDKT: email itu sendiri penugasannya (`simulation_subject_peserta_id`). Trainer membuat satu email untuk beberapa peserta (maksimal 50); AI dipanggil sekali, tiap peserta mendapat salinannya.
- Email orang lain: di akun admin/trainer yang sedang memakai nama peserta, API hanya mengirim baris terkunci berisi nama penerima, tanpa pengirim, subjek, atau isi. Email lama tanpa peserta ikut terkunci. "Diri sendiri" di akun admin/trainer melihat semuanya.
- Akun agen/leader sendiri dibatasi RLS: email buatannya, email untuk peserta yang tertaut, dan (hanya bila akun belum tertaut) email tanpa peserta.

## Menu Penugasan di PDKT (disetujui Fajar, 25 Des 2026; Lane C, web saja)

- Tombol Penugasan di halaman PDKT, admin/trainer saja, disamakan dengan KETIK dan Telefun. Membuat email tanpa membuka ruang latihan.
- Satu skenario aktif sekali buat, maksimal 50 peserta, lewat `POST /pdkt/session/create` yang sudah ada. Karakter, gambar, dan model mengikuti Pengaturan akun.
- Kolom peserta menampilkan jumlah email yang belum dibalas dari `/pdkt/mailbox`. Tidak ada "Lepas"; email yang salah dihapus dari kotak masuk.
- Email yang sudah dibuat tetapi gagal tersimpan ditawarkan "Simpan lagi", tanpa memanggil AI lagi.

## Izin pantau (pilihan Fajar "Izin pantau khusus", 24 Des 2026)

- Tim QA memantau PDKT lewat satu akun berperan agen. Admin/trainer menyalakan atau mencabut izin per akun di halaman Pengguna, panel "Pantau email PDKT" (`PUT /admin/users/:id/pdkt-monitor`, tercatat di riwayat akun).
- Akun berizin membaca semua email PDKT, balasan, dan telaahnya. Trigger balasan tidak mengenal izin ini, jadi email milik peserta tetap tidak bisa dibalas; API mengirim `permissions.can_reply` supaya tombolnya tidak muncul. Hapus tetap hanya untuk pembuat, admin, dan trainer.
- Batas latihan PDKT `0` tetap menutup kotak masuk, juga untuk akun pemantau.
- Izin disimpan di tabel `pdkt_mailbox_monitors` (service_role saja), bukan di `profiles`, karena pengguna bisa mengubah baris profilnya sendiri. Migrasi `20261224170000_pdkt_mailbox_monitors`; rollback menghapus semua izin (DATA LOSS).

## Batas yang diterima

Aplikasi tidak tahu siapa yang duduk di depan perangkat trainer, jadi memilih nama orang lain tetap mungkin. Fajar memilih tanpa PIN. Skenario Telefun diterapkan oleh browser, sama seperti pengaturan Telefun sekarang.

## Data dan hak akses

- `simulation_assignments`: RLS aktif, tanpa grant untuk `anon`/`authenticated`, hanya `service_role`. Tidak ada data lama yang diubah.
- `start_ketik_session` didefinisikan ulang dengan signature dan grant yang sama.
- Policy baca `pdkt_mailbox_items` dan trigger balasan diganti. Tidak ada fungsi baru di schema `public`.
- Rollback menghapus semua penugasan peserta (DATA LOSS) dan membuka lagi email bersama.
- Urutan rilis: migrasi ke produksi dulu (izin Fajar), lalu merge.

## Tes

- `simulation-assignments-api.spec.ts` (backend nyata): penugasan, hak akses, sumber skenario KETIK, kunci email lewat API, PostgREST, dan RPC balasan.
- `penugasan-peserta.spec.ts` (browser hermetic, sebagian `@hp`): dialog Penugasan, pemilih peserta, kotak masuk PDKT, email untuk beberapa peserta.
