# Guard status saat supersede versi aturan SIDAK

Lane C (perbaikan race pada transisi lifecycle, service + route, tanpa skema/izin baru).

## Requirement

- `POST /v1/sidak/rule-versions/:id/supersede` hanya mengubah versi yang
  statusnya `published` saat UPDATE dijalankan, bukan saat dibaca sebelumnya.
- Dua permintaan bersamaan pada versi yang sama: tepat satu berhasil (200),
  yang lain 409 `CONFLICT` "Hanya versi published yang bisa di-supersede";
  `superseded_by`/`superseded_at` tidak ditimpa permintaan kedua.
- Versi yang bukan `published` (draft/superseded): 409 dengan pesan yang sama,
  baris tidak berubah.
- Versi tidak ada: 404 `NOT_FOUND` "Versi aturan tidak ditemukan".
- Kegagalan database tak terduga: 500 `INTERNAL_ERROR` dengan pesan umum,
  tidak pernah teks asli database.

## Design

- Service `supersedeRuleVersion`: satu UPDATE dengan `.eq("id", id)` dan
  `.eq("status", "published")` (transisi published → superseded di satu
  tempat). Bila tidak ada baris yang berubah, baca status untuk membedakan
  404 dan 409. Error dilempar sebagai `RulePublishError` yang sudah ada.
- Route supersede memetakan `RulePublishError` ke kode/status-nya dan error
  lain ke pesan umum, sama seperti route publish.

## Tasklist

- [x] RED: `apps/web/e2e/sidak-supersede-guard-api.spec.ts` (real backend
      lokal, pola `sidak-publish-atomic-api.spec.ts`), project
      `sidak-supersede-guard-real-backend`.
- [x] GREEN: service + route (`70df699c`).
- [x] thermo-nuclear review; `pnpm typecheck`, `pnpm lint`, `pnpm build`.
