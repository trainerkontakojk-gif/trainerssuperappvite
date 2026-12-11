# Design Guidelines

> **Pointer file.** Aturan desain Trainers SuperApp ada di **[`docs/design.md`](design.md)**. Isi lama file ini (Profiler ungu, blob latar, `rounded-3xl`, label kapital renggang) bertentangan dengan aplikasi dan sudah dihapus.

Catatan teknis yang masih berlaku dipindah ke sini agar tidak hilang:

## Z-Index & Stacking Context

`position: relative` atau `absolute` hanya membuat stacking context baru bila disertai `z-index` (bukan `auto`). Dropdown `position: fixed` di dalam tabel yang dibungkus `overflow-x-auto` akan tertutup backdrop bila wrapper tabel diberi `z-index`:

```tsx
// ❌ SALAH — z-10 menciptakan stacking context baru
<div className="overflow-x-auto relative z-10">…</div>

// ✅ BENAR
<div className="overflow-x-auto relative">…</div>
```

Bila dropdown harus keluar dari ancestor `overflow` atau stacking context: fixed tanpa z-index pada wrapper, `createPortal` ke `document.body`, atau backdrop dengan z-index lebih rendah di stacking context yang sama.

## Performa

- `React.lazy()` dan `Suspense` untuk komponen berat yang tidak selalu tampil.
- Library besar (Recharts, ExcelJS) di-import dinamis (`import()`).
- Chunk non-vendor di atas 200 kB dipecah lagi.
