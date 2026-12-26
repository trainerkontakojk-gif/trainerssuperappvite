# Batas durasi dan jumlah panggilan Telefun

Lane D (biaya AI, deploy, kode tutup baru antara server dan web). Asal: audit skalabilitas Telefun 2026-12-10, langkah 1c, 3, 4, dan 5.

## Requirement

- Server sendiri mengakhiri panggilan yang terlalu lama; hasilnya tetap tersimpan sebagai panggilan selesai.
- Jumlah panggilan bersamaan dibatasi, bisa diubah tanpa ubah kode. Orang yang ditolak melihat pesan yang jelas dan jatah latihannya kembali.
- Satu sesi tidak bisa dipakai dua sambungan.
- Rilis baru tidak memutus panggilan yang sudah berjalan, termasuk yang 15 menit.

## Design

- `TELEFUN_MAX_CALL_MINUTES` (15) di `packages/types` dipakai web (pilihan durasi) dan server (bawaan `TELEFUN_MAX_CALL_SECONDS`, ditambah 1 menit).
- `apps/telefun/src/call-lines.ts` mencatat jalur per sesi di memori. Cukup karena Telefun berjalan di satu container; tanpa migrasi.
- Kode tutup baru 4004 (penuh) dan 4005 (sesi sudah tersambung). Web versi lama tetap menampilkan pesan gagal umum.
- Rolling drain sudah ada (`rolling-drain.ts`); hanya nilainya yang naik dari 10 ke 16 menit, dipasang Fajar di Coolify.

## Tasklist

1. RED: `telefun-call-limits-api.spec.ts`, lalu tes layar di `telefun-call.spec.ts` dan `pengaturan-latihan-seragam.spec.ts`.
2. GREEN: server, web, dokumen.
3. Setelah merge: Fajar mengisi `TELEFUN_DRAIN_TIMEOUT_MS=960000` dan Stop Grace Period 1020 di telefun-image.
