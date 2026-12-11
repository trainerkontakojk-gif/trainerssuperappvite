# Monitoring: Pemakaian akun (egress Supabase per akun)

Lane D (schema, migrasi, izin).

## Requirement

- Fajar (11 Des 2026): trainer dan admin perlu melihat akun mana yang paling sering membuka aplikasi dan membuat egress Supabase naik.
- Egress Supabase dihitung per project, bukan per akun. Sebagian besar baca data lewat server API dengan kunci service, jadi log Supabase hanya menyebut "server". Yang tahu akun pemanggil hanya API.
- Penerimaan: tab baru Monitoring > Pemakaian akun, hanya admin dan trainer; per akun: jumlah permintaan, data yang dibaca (MB), menu terbanyak, terakhir aktif, terbesar dulu; pekerjaan tanpa akun tampil terpisah per server; data disimpan sebagai ringkasan harian (bukan per klik) selama 90 hari.

## Design

- `apps/api/src/lib/usage-meter.ts`: AsyncLocalStorage per permintaan. `meteredFetch` dipasang di semua klien Supabase dan menghitung `content-length` atau byte isi respons saat dibaca. `requestLogger` memanggil `meterRequest`, sehingga akun dibaca setelah auth selesai. Baca di luar permintaan dicatat sebagai `latar_belakang` tanpa akun.
- Angka dijumlah di memori per (hari WIB, akun, menu) dan dikirim tiap 5 menit ke RPC `record_api_usage` (plus flush terakhir saat server berhenti, lewat `api-runtime`). Gagal kirim mengembalikan angka ke antrean; antrean dibatasi 5.000 kunci. Panggilan flush sendiri tidak dihitung.
- Migrasi `20261211150000_api_usage_daily`: tabel `api_usage_daily` (unik `NULLS NOT DISTINCT` per hari, akun, menu, server), RLS aktif tanpa policy, hanya `service_role`. RPC `record_api_usage(text, jsonb)` dan `get_api_usage_summary(integer)`: `SECURITY INVOKER`, `search_path = ''`, EXECUTE hanya `service_role` (masuk `SERVICE_ROLE_ONLY_BY_DESIGN` di guard). Baris lebih dari 90 hari dihapus setiap kali `record_api_usage` jalan. Rollback: `rollback_20261211150000_api_usage_daily.sql` (DATA LOSS).
- API: `GET /v1/ai/monitoring/account-usage?days=1..90` (default 7), capability `monitoring.accountUsage.read` (admin, trainer).
- Web: `PemakaianAkunTab` di `/monitoring/pemakaian`, pola tabel Biaya AI dan design system v2, pilihan 7/30/90 hari.
- Batas: foto/file yang dibuka langsung dari browser, server Telefun, dan skrip di luar API tidak terhitung; disebut di halaman.

## Tasklist

- [x] RED: `apps/web/e2e/monitoring-account-usage-api.spec.ts` (project `monitoring-account-usage-stub`, masuk daftar CI) gagal tanpa meteran dan rute.
- [x] GREEN: meteran, klien Supabase, `requestLogger`, flusher, rute, capability, matriks akses, tab web.
- [x] Spec terkait: `gate-stub` (matriks akses), `rate-limit-per-user-stub`, `rate-limit-stub`, `service-stop-signal`.
- [ ] Migrasi diuji di job CI `migrations` (replay + guard `db-guard-real-backend`); stack Supabase lokal tidak bisa jalan di lingkungan agen.
- [ ] Setelah Fajar setuju merge: terapkan migrasi di prod sebelum deploy API, lalu cek baris pertama muncul di `api_usage_daily` dalam 5 menit.
