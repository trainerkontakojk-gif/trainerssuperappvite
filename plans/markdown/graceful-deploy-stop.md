# API dan Telefun berhenti rapi saat deploy

Lane D (deploy). Asal: audit skalabilitas API 2026-12-10, langkah 1.

## Requirement

- `docker stop` (dipakai Coolify tiap deploy) mengirim SIGTERM ke proses utama container. Sinyal itu harus sampai ke Node, sehingga shutdown rapi API (worker melepas klaim, HTTP ditutup) dan Telefun (WebSocket ditutup, sesi diakhiri) berjalan, lalu proses keluar dengan kode 0.
- Sebelumnya CMD `sh -c "pnpm --filter ... start"` membuat rantai sh → pnpm → tsx → node; uji lokal menunjukkan SIGTERM ke sh atau pnpm tidak pernah sampai ke node, sehingga container dimatikan paksa setelah batas waktu.

## Design

- `Dockerfile.render` CMD memakai `exec node --import tsx <entry>` dari folder service, dipilih oleh `SERVICE` (`api` | `telefun`); nilai lain gagal dengan kode 64. `node --import tsx` sama dengan cara harness E2E menjalankan kedua service.
- Tidak ada perubahan kode aplikasi: handler SIGTERM sudah ada di `apps/api/src/api-runtime.ts` dan `apps/telefun/src/server.ts`.

## Tasklist

1. RED: `apps/web/e2e/service-stop-signal-api.spec.ts` menjalankan CMD dari `Dockerfile.render` apa adanya dan mengirim SIGTERM ke proses teratas saja.
2. GREEN: ubah CMD.
3. Daftarkan project `service-stop-signal` di `playwright.api.config.ts` dan CI.
4. Setelah deploy: Fajar memastikan batas waktu stop container di Coolify cukup (≥ 30 detik) dan log deploy berikutnya memuat pesan shutdown.
