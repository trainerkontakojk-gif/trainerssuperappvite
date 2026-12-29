# Pengaturan KLASIK: kasus dan paket latihan

Lane D (skema baru, kontrak API baru). Rancangan layar disetujui Fajar 2026-12-29. Lanjutan `klasik-landing.md` (PR #292).

## Requirement

- Satu daftar kasus dan satu daftar paket dipakai bersama. Selama uji coba hanya admin yang punya akses (Fajar 2026-12-29); setelah itu admin dan semua trainer.
- Kasus: judul (hanya di Pengaturan), jalur OL/WI, jenis PS/MD/BU, data, kejanggalan, penjelasan. Nomor pendaftaran dibuat otomatis.
- Kabupaten/kota mengikuti provinsi: 38 provinsi, 514 kabupaten/kota (Kepmendagri 300.2.2-2138/2025).
- Kunci jawaban diturunkan dari kejanggalan dan memakai lima alasan resmi iDebKu. Kunci tidak dikirim bersama antrean; pembahasan diminta terpisah. Sejak perubahan di `klasik-progress.md`, server juga menyimpan penilaian ketika keputusan dikirim.
- Admin memilih satu paket selama uji coba saat Mulai simulasi; antrean mengikuti urutan paket. Kasus nonaktif dan Walk-in tidak muncul.
- Nilai Dukcapil mengikuti data yang diketik di formulir (Fajar 2026-12-29). Biasanya hanya alamat yang di bawah 100: KTP menulis RT/RW, kelurahan, dan kecamatan di kolom terpisah, jadi alamat yang ditulis selengkapnya di formulir bernilai 60-80. Itu bukan kejanggalan.
- Nama atau tanggal lahir di formulir yang berbeda dengan KTP juga tidak cocok di Dukcapil, jadi "Data Tidak Tervalidasi Dukcapil" diterima sebagai alasan tambahan.
- Semua data fiktif. Server hanya menerima NIK/NPWP berawalan 99, telepon berawalan 0800, dan email `@example.com`, supaya data konsumen asli tidak bisa tersimpan.
- Berkas (Fajar 2026-12-29): admin bisa mengunggah KTP, foto diri dengan KTP, foto diri, dan dokumen lain per kasus. Slot kosong memakai ilustrasi. Berkas privat dan hanya terbuka lewat tautan sementara.
- Angka yang diminta di foto diri (4 atau 5) dipilih admin, supaya cocok dengan foto yang diunggah.
- Walk-in dan akses leader/agen belum tersedia. Penyimpanan hasil latihan dilanjutkan di `klasik-progress.md`.

## Design

- Tabel `klasik_cases` dan `klasik_packages`: RLS aktif tanpa policy, hanya `service_role`. `anon` dan `authenticated` tidak punya hak apa pun. Migrasi hanya menambah; tidak ada data lama yang tersentuh. Rollback menghapus kedua tabel (kasus dan paket hilang); bucket tetap ada karena Supabase tidak mengizinkan menghapus berkas lewat SQL.
- Paket menyimpan `case_ids uuid[]` berurutan. Kasus yang dihapus disaring saat dibaca, jadi tidak perlu tabel penghubung atau RPC.
- `version` pada kedua tabel: simpan ditolak (409) bila orang lain sudah mengubahnya. Penilaian juga menolak bila kasus berubah sejak latihan dibuka.
- Migrasi mengisi enam kasus contoh dan dua paket, supaya latihan langsung bisa dipakai.
- Berkas: kolom `documents` (slot ke nama file) dan bucket privat `klasik-documents` tanpa policy `storage.objects`. Unggah lewat `POST /klasik/documents`: foto ditulis ulang sebagai JPEG paling besar 2000px, jadi EXIF (lokasi) hilang; PDF hanya untuk slot dokumen; paling besar 5 MB. Nama file acak, tautan berlaku satu jam.
- Kasus hanya boleh menunjuk berkas yang ada. Berkas yang diganti atau kasusnya dihapus ikut dihapus; unggahan yang tidak jadi disimpan dihapus setelah sehari, saat ada unggahan berikutnya.
- Slot yang ditandai "tidak ada" tetapi berkasnya diunggah ditolak, supaya admin memilih salah satu. Berkas tampil apa adanya; ilustrasi buram atau salah jari tidak dipakai untuk slot itu.
- `packages/types/src/klasik.ts`: skema zod, kejanggalan, dan aturan kunci. `apps/api/src/services/klasik/`: penyimpanan, tampilan permohonan, dan penilaian.
- Capability baru `klasik.settings.manage` (admin selama uji coba). Latihan memakai `klasik.landing`.
- Urutan rilis: migrasi dulu, lalu API dan web. Rollback: API dan web dulu, lalu database.

## Tasklist

- [x] RED: `klasik-api.spec.ts` dan `klasik-pengaturan.spec.ts`. `klasik-documents-api.spec.ts` (Supabase lokal, butuh storage-api) ditulis setelah kodenya
- [x] Migrasi, rollback, kontrak, API
- [x] Layar Pengaturan, unggah berkas, pratinjau, pilihan paket, antrean dari server
- [x] thermo-nuclear, gate Lane D
- [x] Migrasi kasus dan paket ke produksi (2026-12-29)
