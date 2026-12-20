# Ukur kecepatan API per modul (rencana percepatan, langkah 1)

Lane D (migrasi). Sumber: rencana percepatan 20 Des 2026; Fajar memilih "Mulai langkah 1 sampai 4" (20 Des 2026).

## Requirement

- Sebelum dan sesudah setiap langkah percepatan, kecepatan tiap modul (SIDAK, Beranda, TNA, dan lainnya) harus bisa dibandingkan dengan angka prod, bukan satu sampel dari satu browser. Hari ini lama permintaan hanya ada di log container (`requestLogger`), yang tidak tersimpan dan tidak bisa dibaca dari sesi agen.
- Tidak menambah permintaan ke database: angka ikut ringkasan pemakaian yang sudah dikirim tiap 5 menit (`record_api_usage`).

## Design

- Migration `20261220090000_api_usage_duration.sql`: `api_usage_daily` mendapat `duration_ms` (jumlah lama semua permintaan, milidetik) dan `slow_requests` (permintaan yang butuh 1 detik atau lebih), keduanya `bigint NOT NULL DEFAULT 0`. `record_api_usage` menjumlahkan keduanya dari `p_rows`; baris tanpa kedua kunci dihitung 0, jadi API lama dan baru sama-sama bisa menulis selama deploy. Rollback mengembalikan fungsi lama dan membuang kedua kolom.
- `apps/api/src/lib/usage-meter.ts`: `meterRequest` mencatat lama permintaan (dari masuk sampai jawaban selesai dibuat) ke bucket hari, akun, dan modul yang sama, lalu dikirim sebagai `duration_ms` dan `slow_requests`.
- Membaca rata-rata: `sum(duration_ms) / sum(requests)` per modul dari `api_usage_daily`. Tampilan di Monitoring belum dibuat.

## Urutan pasang

Kode boleh di-merge sebelum atau sesudah migration: fungsi lama mengabaikan kunci baru. Migration dipasang ke prod hanya dengan OK Fajar.

## Tasklist

- [x] RED: `monitoring-account-usage-api.spec.ts` (project `monitoring-account-usage-stub`, sudah di CI): permintaan menambah `duration_ms`, permintaan 1 detik atau lebih dihitung `slow_requests`, dan keduanya ikut dikirim dan tidak hilang saat kirim gagal.
- [ ] GREEN: meter + migration + rollback.
- [ ] API typecheck, lint; migration replay di CI.
- [ ] Pasang migration di prod setelah OK Fajar.
