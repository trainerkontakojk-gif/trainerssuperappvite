# Muat ulang Log Aktivitas dan spec di CI

Lane C. Lanjutan PR #258.

## Requirement

1. Muat ulang di Log Aktivitas menunjukkan bahwa data sedang dimuat, seperti Perbarui data di Dashboard SIDAK.
2. Spec yang dirapikan di PR #256 dan #258 jalan di setiap PR, supaya tidak usang lagi.

## Design

- Satu hook `useManualRefresh` dipakai kedua halaman; `useApi` tidak berubah.
- Spec masuk ke bagian 2/3, bagian CI yang paling ringan.

## Tasklist

- [x] RED dan GREEN
- [x] typecheck, lint, build, screenshot
