# Lint 44px, tes usang, dan format biaya

Lane C. Lanjutan PR #256.

## Requirement

1. Lint menolak kelas `-11` untuk tinggi, lebar, dan `size`, tanpa pengecualian berkas.
2. Tujuh tes usang dan satu tes heatmap yang tidak stabil lulus karena akarnya diperbaiki, bukan ambangnya dilonggarkan.
3. Biaya AI dalam juta memakai koma desimal.

## Design

- Aturan memakai `classPatternRule` yang sudah ada di `eslint.config.mjs`.
- Tes "Perbarui data" menangkap bug nyata: `reuseRecent` di `useApi` menyembunyikan status muat. Dashboard melacak pemuatan ulang yang diminta pengguna sendiri.

## Tasklist

- [x] RED dan GREEN
- [x] `thermo-nuclear`, typecheck, lint, build, screenshot
