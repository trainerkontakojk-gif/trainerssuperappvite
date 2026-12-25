# Sisa audit UI 25 Desember 2026

Lane C. Lanjutan PR #255.

## Requirement

1. Kontrol `min-h-11`, `h-11`, `min-w-11`, dan `size-11` (38,5px) menjadi 44px. Hiasan dan rangka avatar tidak ikut.
2. Dropdown dan tab dengan tinggi bawaan yang mengalahkan `h-[44px]` memakai `min-h-[44px]`.
3. Dashboard SIDAK, ringkasan kondisi, dan selisih KPI memakai koma desimal.
4. Tabel TNA dan peserta EFEK bertumpuk di bawah 1024px, sesuai "Satu batas HP" di `docs/design.md`.

## Design

- Satu pemformat `formatOneDecimal` (`lib/format-number.ts`), dipakai juga oleh Ranking.
- Tanpa perubahan API, skema, atau hak akses.

## Tasklist

- [x] RED di spec Manajemen, Profiler, dan TNA (`@hp`)
- [x] GREEN dan `thermo-nuclear`
- [x] typecheck, lint, build, spec terdampak, screenshot
