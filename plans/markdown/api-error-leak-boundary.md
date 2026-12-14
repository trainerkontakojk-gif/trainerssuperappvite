# API tidak meneruskan teks error database ke klien

Lane D (keamanan: kebocoran informasi lewat respons error API di banyak modul).

## Requirement

- Tidak ada respons API (admin, ai, ketik, pdkt, profiler, sidak, telefun,
  tna) yang memuat teks error database/provider (pesan, details, hint).
  AGENTS.md: "Return human-friendly errors, never raw database or provider
  errors."
- Pesan yang memang ditulis untuk pengguna (validasi, konflik, tidak
  ditemukan) tetap sampai ke klien dengan teks yang sama.
- Teks asli tetap tersedia di log server.

## Design

- `apps/api/src/lib/user-facing-error.ts`: `UserFacingError extends Error`
  menandai pesan yang aman ditampilkan; `publicErrorMessage(err, fallback)`
  mengembalikan pesan `UserFacingError` (atau `HTTPException`), selain itu
  `fallback`.
- Service tetap boleh menyimpan teks database di `Error` biasa (untuk log).
  Pesan berbahasa Indonesia yang memang untuk pengguna dilempar sebagai
  `UserFacingError`; kelas error domain yang pesannya ditulis sendiri menjadi
  turunan `UserFacingError`.
- Route: setiap `message: x.message` di respons diganti
  `publicErrorMessage(x, "<pesan ramah>")`; error hasil query Supabase yang
  dikembalikan langsung diganti pesan tetap.
- Cek deterministik: aturan ESLint di `apps/api/src/routes/**` dan
  `apps/telefun/src/**` yang menolak properti `message`/`error` bernilai
  `<x>.message`, dengan pesan yang menunjuk ke `publicErrorMessage`.

## Tasklist

- [x] RED: `apps/web/e2e/api-error-leak-api.spec.ts` (project
      `error-leak-stub`, juga di CI): stub Supabase lokal yang selalu gagal
      dengan teks penanda; semua baris matriks akses untuk 4 peran; RED
      menemukan ±30 endpoint bocor.
- [x] GREEN: helper, service, route, telefun.
- [x] Aturan ESLint + daftar kemunculan yang ditangkap (109).
- [x] Regresi: CI no-backend 144/144; 32 project real-backend 375 lulus;
      `sidak-period-usage` + `leader-access-atomic` 10/10 di stack
      disposable (`e74d690d`).
- [x] thermo-nuclear; `pnpm typecheck`, `pnpm lint`, `pnpm build`.
