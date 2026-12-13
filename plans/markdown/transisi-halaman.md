# Transisi antar halaman

Lane C (perubahan perilaku tampilan di shell aplikasi). Fajar memilih "Transisi antar halaman" sebagai motion berikutnya (13 Des 2026), melihat papan "Transisi" di mockup "Usulan animasi Beranda dan Ranking", lalu meminta "Buat PR".

## Requirement

- Isi halaman baru memudar masuk saat path berganti (opacity 0 ke 1 dan naik 6px, 0.18s, `cubic-bezier(0.22, 1, 0.36, 1)`), di HP dan desktop. Pergantian query saja (filter) tidak memicu animasi.
- Halaman tidak di-mount ulang untuk animasi ini: state halaman dan layout bersarang (mis. SIDAK) tetap utuh. Animasi memakai Web Animations API (`Element.animate`) pada elemen teratas halaman di `#konten-halaman` saat halaman baru benar-benar tampil. Tidak ada pembungkus tambahan, karena halaman seperti `/profiler` dan elemen `h-full` atau `sticky` bergantung pada `#konten-halaman` sebagai induk langsung.
- Tab bawah HP: satu penanda (pil di belakang ikon) yang bergeser ke tab aktif (0.28s, `--ease-sheet`). Ikon tab tidak lagi punya latar sendiri. Bila tidak ada tab aktif (mis. halaman dari Menu), penanda tidak tampil.
- Menu samping desktop: satu penanda (kotak latar item aktif) yang bergeser ke item aktif (0.28s, `--ease-sheet`), juga saat grup dibuka atau sidebar diciutkan. Fajar meminta ini 13 Des ("Buatkan") setelah ditanya apakah penanda menu samping desktop ikut bergeser.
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
- `SidebarActiveIndicator.tsx` (baru) di `Sidebar.tsx`: mengukur item aktif (`aria-current`/`data-current`) dan memindahkan satu kotak lewat `transform`, diukur ulang oleh `MutationObserver` dan `ResizeObserver`. Selama penanda tampil (`data-indicator` di `nav`), latar item aktif sendiri dimatikan.
- `index.css`: kelas `.page-load-bar`, `.page-skeleton`, `.mobile-tab-indicator`, semua gerak di dalam `@media (prefers-reduced-motion: no-preference)`.
- `docs/design.md` §6: catat aturan transisi halaman.

## Tasklist

- [x] RED: `transisi-halaman.spec.ts` (hermetic): animasi masuk tercatat 180 ms setelah pindah tab di HP dan lewat sidebar di desktop, penanda sejajar ikon tab aktif dengan transisi 0.28s, garis tipis saat modul halaman ditahan (jeda 0.15s) lalu hilang, kerangka (bukan ikon berputar) saat halaman pertama ditahan, versi reduced motion.
- [x] CI: spec ditambahkan ke job `web-e2e-hermetic`, bersama `main-landmark.spec.ts` yang menyentuh shell yang sama. `mobile-shell.spec.ts` sempat ditambahkan, tetapi satu tesnya (`review desain: ... umpan balik tekan`) sudah gagal di kode main (RED run PR #197: tombol Menu tidak terbaca `aria-expanded="true"` saat dialog Menu modal terbuka, karena isi di luar dialog jadi inert), jadi dikeluarkan dari job ini dan dilaporkan ke Fajar sebagai temuan terpisah.
- [x] GREEN: `PageTransition.tsx`, `pageSignal.ts`, `Layout.tsx`, `MobileTabBar.tsx`, `SidebarActiveIndicator.tsx`, `Sidebar.tsx`, `index.css`.
- [x] Spec diperluas untuk penanda menu samping desktop (sejajar item aktif, bergeser ke Beranda, transisi 0.28s, 0s dengan reduced motion).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
- RED di CI (623aa2c): 5 tes transisi gagal sesuai harapan (penanda, animasi masuk, garis tipis, kerangka belum ada), 53 lulus termasuk `main-landmark.spec.ts`; 1 gagal di `mobile-shell.spec.ts` yang tidak terkait (lihat Tasklist).
- Unit test `layout-scroll-contract.test.tsx` (tidak dijalankan di CI) sudah gagal di main sebelum perubahan ini: `ResizeObserver is not defined` dari `SidakMobileTabs` di jsdom. Tidak diubah di PR ini.
