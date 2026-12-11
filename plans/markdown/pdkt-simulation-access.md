# Rencana akses simulasi PDKT berdasarkan batas latihan

## Requirement

- **Batas PDKT 0** berarti akses latihan belum dibuka. Tombol **Mulai simulasi** dinonaktifkan, dengan keterangan bahwa trainer dapat membuka akses dari halaman Pengguna. Ruang dan data email bersama juga tertutup melalui daftar **Belum dibalas** dan tautan langsung.
- **Batas positif yang sudah habis** (misalnya 3 dari 3) tetap mengizinkan pengguna masuk, membaca, dan membalas email yang tertunda. Pembuatan email baru tetap mengikuti batas harian.
- **Batas positif yang masih tersisa atau tanpa batas** mempertahankan alur yang berlaku. Kegagalan memuat konfigurasi latihan tetap memengaruhi pembuatan email saja.
- Selama status batas belum diketahui, ruang dan data email bersama belum ditampilkan. Jika pemeriksaan gagal, tampilkan pesan dan aksi coba lagi.

## Temuan audit

- Landing PDKT belum membaca batas latihan. Ruang simulasi sudah memakai `usePracticeQuota("pdkt")` untuk membatasi pembuatan email. Telefun dan KETIK memberi contoh penggunaan tombol native `disabled` dan `QuotaLine`. PDKT akan memakai pola tampilannya dengan pembeda opsi A, yaitu `limit === 0` untuk akses ruang dan `quota.blocked` untuk pembuatan email.
- Izin RBAC PDKT dan batas latihan per pengguna adalah pemeriksaan yang berbeda. Temuan audit awal tentang akun `pending` yang masih lolos guard web merupakan pekerjaan terpisah. Dokumen RBAC menyebut redirect ke `/waiting-approval`, sementara kode melakukannya di jalur pasca-login.
- API mailbox sudah memakai capability untuk daftar dan detail. Pemeriksaan kuota pada pembuatan email belum membatasi pembacaan. Migrasi mailbox juga memberi `authenticated` akses baca kolom seperti subjek dan cuplikan di bawah kebijakan baca bersama. Karena opsi A melindungi email bersama, pembatasan batas 0 perlu berlaku pada sumber data juga.

## Design

- Pada landing PDKT, gunakan `usePracticeQuota("pdkt")` dan `QuotaLine` yang sudah ada. Gunakan batas efektif dari server, termasuk nilai tanpa batas yang sah. Bedakan status belum tersedia dari status tanpa batas. Hubungkan keterangan kuota ke tombol dengan `aria-describedby`. Jika perlu mengekspos status pemuatan dan error dari hook, pertahankan perilaku pemanggil Telefun dan KETIK.
- Terapkan pemeriksaan yang sama pada CTA, saat konfirmasi picker, tautan dari **Belum dibalas**, dan sebelum merender ruang lewat parameter `ruang`, `email`, atau `sesi`. Untuk batas 0, kembalikan tautan ruang ke landing dengan keterangan akses. Jangan jalankan fetch data bersama saat batas 0 atau masih belum diketahui. Saat akun berganti atau akses dicabut, hentikan tampilan data bersama yang sudah dimuat.
- Di API, pertahankan guard capability dan tambahkan pemeriksaan batas efektif sebelum membaca atau membalas email bersama. Gunakan resolusi batas latihan yang sudah ada, tanpa menambah pemakaian kuota pada pembacaan atau balasan. Cakup daftar, detail, dan cabang evaluasi/percobaan ulang di `apps/api/src/routes/pdkt/history.ts` yang menggunakan mailbox bersama. Pertahankan aturan riwayat milik sendiri sesuai kontrak yang berlaku.
- Selaraskan kebijakan baca RLS mailbox dengan batas efektif PDKT dan tinjau RPC mailbox yang berjalan dengan hak pemilik fungsi. Gunakan migrasi baru beserta rollback untuk perubahan database, pertahankan grant kolom yang ada, dan pertahankan visibilitas bersama untuk akun berizin dengan batas positif atau tanpa batas. Gunakan pesan penolakan yang ramah dari API.

## Tasklist

- [x] Baca `trainers-superapp-tdd` sebelum edit implementasi. Gunakan workflow Lane D karena perubahan mencakup otorisasi baca dan RLS. Ikuti workflow migrasi repo untuk perubahan SQL.
- [x] Tulis dan jalankan Playwright RED di target lokal/test-only. Cakup batas 0 untuk tombol native, keterangan akses, daftar **Belum dibalas**, deep link ruang/email/sesi, serta penolakan data bersama pada API dan lapisan database. Gunakan fixture email bersama dan pembaca pembanding yang berizin.
- [ ] Cakup regresi opsi A. Batas positif yang habis tetap bisa membuka, membaca, dan membalas, sementara buat email dinonaktifkan. Batas positif yang tersisa dan akun tanpa batas tetap berfungsi. Cakup kuota yang sedang dimuat, kegagalan memuat kuota, dan perubahan akun agar data bersama tidak tampil sebelum akses terkonfirmasi.
- [ ] Implementasikan guard dan jalankan E2E sampai GREEN. Perbarui dokumentasi kontrak akses dan CHANGELOG. Verifikasi replay dan rollback migrasi secara lokal.
- [ ] Selesaikan review spesialis dan `thermo-nuclear`, jalankan `graphify update .` setelah batch kode terakhir, lalu `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan `git diff --check`. Penerapan migrasi produksi memerlukan izin eksplisit Fajar.

## Catatan implementasi

- RLS memakai `app_internal.pdkt_practice_open()` (limit dari `resolve_practice_limit`, fail closed tanpa `auth.uid()`). RPC balasan SECURITY DEFINER dijaga trigger `BEFORE UPDATE OF status` saat email berubah menjadi `replied`, sehingga tiga varian RPC balasan tertutup tanpa menyalin isi fungsinya.
- API memakai middleware `requirePracticeOpen("pdkt")`. Fallback mailbox di `history.ts` membaca lewat JWT pengguna, jadi tertutup oleh RLS.
- Landing dipasang ulang per akun (`key` = ID akun) sehingga status batas dan mailbox akun sebelumnya tidak terbawa. Perpindahan akun belum punya E2E tersendiri.
- Akun batas 0 yang membuka sesi lama dari halaman Riwayat (`ruang=1&sesi=…`) juga kembali ke landing, karena ruang memuat mailbox bersama.
- `submit_pdkt_mailbox_batch` tetap bisa dipanggil langsung oleh akun batas 0. Itu hanya membuat email milik sendiri yang tidak bisa dibacanya, jadi tidak membuka data bersama; dibiarkan di luar lingkup.
