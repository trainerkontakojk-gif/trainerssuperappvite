# Design system v2 tahap 3: token tipografi

## Requirement

Tahap 3 dari mockup "Design system v2 dan foto" yang disetujui Fajar (11 Des 2026). `docs/design.md` bagian 3 menetapkan tangga ukuran 28 · 22 · 16 · 14 · 13 · 12 px dan mencatat bahwa token bernama menyusul. Saat ini halaman menulis `text-[13px]` (262 kali), `text-[12px]` (63), dan `text-[14px]` (6).

Acceptance:
- Token `text-h1`, `text-h2`, `text-h3`, `text-body`, `text-label`, `text-caption` tersedia sebagai utility Tailwind.
- Tampilan tidak berubah: token hanya mengatur `font-size`, sama seperti kelas arbitrer yang digantikan (Tailwind 4.3 tidak menulis `line-height` untuk token `--text-*` tanpa `--line-height`).
- `cn(...)` memperlakukan token sebagai ukuran huruf, sehingga `cn("text-muted-foreground", "text-label")` tetap menyimpan warna, dan `cn("text-sm", "text-label")` menyisakan `text-label`.

## Design

- `apps/web/src/index.css` `@theme`: `--text-h1` … `--text-caption` dalam px (root 14px).
- `apps/web/src/lib/utils.ts`: `cn = createCn({ extend: { theme: { text: [...] } } })` dari `cn/config`. Semua komponen web mengimpor `cn` dari `@/lib/utils`.
- Penggantian mekanis `text-[13px]` → `text-label`, `text-[12px]` → `text-caption`, `text-[14px]` → `text-body`; h1 Beranda `text-[28px]` → `text-h1`.
- Tidak diubah: ukuran di luar tangga (15/11/10px), input 16px Jadwal Shifting (mencegah zoom iOS, bukan judul kartu), `text-[28px]` angka popover dan layar telepon Telefun, kelas lama `.text-page-title` dkk.

## Tasklist

- [x] Token di `@theme`
- [x] `cn` dengan token terdaftar, impor dipindah ke `@/lib/utils`
- [x] Ganti kelas arbitrer
- [x] `docs/design.md` bagian 3 dan CHANGELOG
- [ ] CI: lint, typecheck, build
- [ ] E2E lokal (butuh dependensi terpasang; menunggu izin Fajar)
