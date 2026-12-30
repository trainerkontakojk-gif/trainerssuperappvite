# KLASIK: Penugasan paket ke peserta resmi

Lane D (tabel baru). Mockup v4 disetujui Fajar 2026-12-30. Lanjutan dari `klasik-alur-walkin.md`.

## Requirement

- Menu `Penugasan` di KLASIK (pemegang `klasik.settings.manage`): pilih satu atau banyak peserta, lalu satu paket. Menugaskan lagi mengganti paketnya; `Lepas penugasan` menghapusnya.
- Penugasan hanya untuk verifikasi. Ketiga jenis latihan selalu bisa dipilih; hanya `Verifikasi saja` yang menunggu paket.
- Peserta tidak melihat nama paketnya sebelum mulai, hanya apakah sudah siap.
- `Diri sendiri` di akun admin/trainer tetap memakai paket pertama yang punya kasus aktif, untuk mencoba.

## Design

- Tabel `klasik_assignments` (satu baris per peserta) menunjuk ke `klasik_packages`. Tidak memakai `simulation_assignments`, karena tabel itu menyimpan salinan konfigurasi; di sini rujukannya dijaga foreign key, jadi paket yang dihapus otomatis melepas penugasannya.
- `GET /klasik/practice-package?participantId=` menentukan paket latihan di server, memakai aturan peserta yang sama dengan KETIK (`resolveAssignedParticipantId`).
- `GET|PUT /klasik/assignments`, `POST /klasik/assignments/remove`.
- Jendela Penugasan KETIK/Telefun dipakai bersama lewat `AssignmentDialog`.

## Risiko

- Hanya `service_role` yang mendapat akses tabel. Migrasi hanya menambah tabel; terapkan sebelum API dirilis. Rollback menghapus semua penugasan KLASIK.

## Tasklist

1. RED: `klasik-assignments-api.spec.ts` dan `klasik-penugasan.spec.ts`.
2. Migrasi, rollback, layanan, rute, layar.
3. Dokumen, gate Lane D, PR. Migrasi prod menunggu izin Fajar.

## Review (thermo-nuclear, 30 Desember 2026)

Verdict: PASS. Tidak ada P0–P2. P3 yang diterima: server belum menolak paket lain yang ditulis langsung di alamat halaman. Selama uji coba hanya Admin yang bisa membuka KLASIK; tambahkan pemeriksaan itu sebelum dibuka untuk agent.
