# Transisi antar halaman

Lane C (perubahan perilaku tampilan di shell aplikasi). Fajar memilih "Transisi antar halaman" sebagai motion berikutnya (13 Des 2026), melihat papan "Transisi" di mockup "Usulan animasi Beranda dan Ranking", lalu meminta "Buat PR".

## Requirement

- Isi halaman baru memudar masuk saat path berganti (opacity 0 ke 1 dan naik 6px, 0.18s, `cubic-bezier(0.22, 1, 0.36, 1)`), di HP dan desktop. Pergantian query saja (filter) tidak memicu animasi.
- Halaman tidak di-mount ulang untuk animasi ini: state halaman dan layout bersarang (mis. SIDAK) tetap utuh. Animasi memakai Web Animations API (`Element.animate`) pada elemen teratas halaman di `#konten-halaman` saat halaman baru benar-benar tampil. Tidak ada pembungkus tambahan, karena halaman seperti `/profiler` dan elemen `h-full` atau `sticky` bergantung pada `#konten-halaman` sebagai induk langsung.
- Tab bawah HP: satu penanda (pil di belakang ikon) yang bergeser ke tab aktif (0.28s, `--ease-sheet`). Ikon tab tidak lagi punya latar sendiri. Bila tidak ada tab aktif (mis. halaman dari Menu), penanda tidak tampil.
- Saat halaman baru masih dimuat (kode halaman belum turun), garis tipis tampil di atas area konten, di bawah header, setelah jeda 0.15s, lalu hilang begitu halaman tampil. Pindah halaman yang cepat tidak menampilkan apa pun.
- Halaman yang dibuka pertama kali menampilkan kerangka abu-abu (`role="status"`, label "Memuat halaman") yang muncul setelah 0.15s, menggantikan ikon berputar. Fallback halaman publik ("Memuat halaman...") tidak berubah.
- `prefers-reduced-motion: reduce`: tidak ada animasi masuk, penanda tab pindah tanpa transisi, garis tipis dan kerangka tampil diam tanpa gerak.
- Tanpa library baru. `PageTransition` (framer-motion) tidak dipakai karena `AnimatePresence mode="wait"` menunggu halaman lama keluar dulu.

## Design

- `apps/web/src/components/layout/PageTransition.tsx` (baru):
  - `PageEnter`: komponen kecil di dalam Suspense yang sama dengan `<Outlet />`. `useLayoutEffect` pada `pathname` menjalankan animasi masuk pada elemen teratas halaman dan memberi tahu garis tipis bahwa halaman sudah tampil. Karena berada di dalam boundary yang sama, efeknya ikut commit bersama halaman baru, bukan saat navigasi dimulai.
  - `PageLoadBar`: berlangganan `router.subscribe("onBeforeNavigate")` (hanya bila path berganti) untuk tampil, dan disembunyikan oleh `PageEnter` atau oleh `onResolved` (navigasi selesai, batal, atau dialihkan kembali). State-nya lokal, jadi tidak me-render ulang `Layout`.
  - `PageSkeleton`: fallback Suspense shell.
- `Layout.tsx`: `PageLoadBar` (di antara header dan area konten), `PageEnter`, `PageSkeleton`.
- `MobileTabBar.tsx`: penanda absolut selebar satu tab, `translateX(indeks * 100%)`.
- `index.css`: kelas `.page-load-bar`, `.page-skeleton`, `.mobile-tab-indicator`, semua gerak di dalam `@media (prefers-reduced-motion: no-preference)`.
- `docs/design.md` §6: catat aturan transisi halaman.

## Tasklist

- [x] RED: `transisi-halaman.spec.ts` (hermetic): animasi masuk tercatat 180 ms setelah pindah tab di HP dan lewat sidebar di desktop, penanda sejajar ikon tab aktif dengan transisi 0.28s, garis tipis saat modul halaman ditahan (jeda 0.15s) lalu hilang, kerangka (bukan ikon berputar) saat halaman pertama ditahan, versi reduced motion.
- [x] CI: spec ditambahkan ke job `web-e2e-hermetic`, bersama `mobile-shell.spec.ts` dan `main-landmark.spec.ts` yang menyentuh shell yang sama.
- [ ] GREEN: `PageTransition.tsx`, `Layout.tsx`, `MobileTabBar.tsx`, `index.css`.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
