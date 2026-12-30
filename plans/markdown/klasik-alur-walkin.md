# KLASIK: Walk-in berlanjut ke Verifikasi, dan data Walk-in tersimpan

Lane D (tabel dan bucket baru, data pribadi). Mockup v4 dan aturan simpannya disetujui Fajar 2026-12-30. Penugasan paket per peserta dikerjakan di PR terpisah.

## Requirement

- Dialog mulai punya tiga jenis latihan: `Walk-in lalu verifikasi` (bawaan), `Verifikasi saja`, `Walk-in saja`. Hanya `Verifikasi saja` yang membutuhkan paket.
- `Ajukan Permohonan` menyimpan isian dan tiga foto ke server; nomor pendaftaran dibuat server. Bila gagal, isian tetap ada dan bisa dikirim ulang tanpa membuat data ganda.
- Pada alur lengkap, `Lanjut ke verifikasi` membuka permohonan itu di antrean `Layanan Walk In`. Paket tetap di `Layanan Online`. Keputusan disimpan sekali dan tidak dinilai otomatis.
- Riwayat latihan menampilkan data Walk-in, tiga foto, dan hasil verifikasinya. Alur yang belum selesai bisa dilanjutkan.
- Data disimpan lengkap tanpa batas waktu. Yang bisa melihat: akun pembuatnya dan pemegang `klasik.settings.manage`. Hanya pemegang `klasik.settings.manage` yang bisa menghapus; baris dan fotonya hilang bersama.

## Design

- Tabel `klasik_walkins`: `mode` (`alur`/`walk-in`), `status` (`registered` → `verified`), `data` jsonb, `verification` jsonb. Transisi satu arah, dijaga `WHERE status = 'registered'` dan CHECK.
- Bucket privat `klasik-walkins`, path tetap `<id>/<slot>.jpg`, jadi tidak perlu kolom daftar berkas. Dipisah dari `klasik-documents` karena bucket itu punya pembersih otomatis yang hanya mengenal kasus.
- Tambah: unggah foto dulu, lalu baris; bila baris gagal, foto dihapus. Hapus: foto dulu, lalu baris; bila foto gagal dihapus, barisnya tetap ada sehingga bisa dicoba lagi.
- `owner_id` ON DELETE SET NULL: bila akun hilang, pengelola masih bisa membuka dan menghapus datanya.
- Klien memberi `id`, jadi kirim ulang tidak menggandakan data. Foto diperkecil di browser (sisi terpanjang 2000 px) sebelum dikirim dan disandikan ulang di server tanpa EXIF.
- Hasil Dukcapil Walk-in selalu "Sesuai" karena KTP talent tidak ada di Dukcapil latihan; ketelitian dinilai dari mencocokkan isian dengan foto.

## Risiko

- Role: hanya `service_role` yang mendapat akses tabel; `anon` dan `authenticated` tidak. Bucket tanpa policy `storage.objects`.
- Migrasi hanya menambah tabel dan bucket. Terapkan sebelum API dirilis. Rollback menghapus semua data Walk-in; fotonya harus dikosongkan lewat dashboard.

## Tasklist

1. RED: `klasik-walkin-api.spec.ts` (Supabase nyata, Storage tiruan di memori supaya jalan di CI) dan kasus Storage nyata di `klasik-documents-api.spec.ts`.
2. Migrasi, rollback, kontrak `packages/types/src/klasik-walkin.ts`, layanan `services/klasik/walkins.ts`, rute `/klasik/walkins`.
3. RED lalu GREEN: `klasik-walkin.spec.ts` untuk alur, kirim ulang, riwayat, hapus, dan `@hp`.
4. Dokumen, gate Lane D, PR. Migrasi prod menunggu izin Fajar.

## Review (thermo-nuclear, 30 Desember 2026)

Verdict: PASS. Tidak ada P0–P2. P3 yang diterima: bila server sudah menyimpan tetapi jawabannya hilang di jaringan, lalu peserta memilih kembali mengubah isian, kiriman berikutnya menjadi data kedua; pengelola bisa menghapus salah satunya.
