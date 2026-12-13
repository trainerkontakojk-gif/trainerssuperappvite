# Tanda simpan berhasil di Input temuan SIDAK

Lane C (perubahan perilaku tampilan). Fajar memilih "Tanda simpan berhasil" sebagai motion berikutnya (13 Des 2026), melihat papan "Tanda simpan berhasil" di mockup "Usulan animasi Beranda dan Ranking", lalu menjawab "oke" saat ditanya apakah dibuatkan PR.

## Requirement

- Pesan berhasil (`StatePanel` type `success`) memakai centang hijau di dalam lingkaran sebagai ganti titik status. Panel masuk pelan (memudar dan turun 4px, 0.2s), lingkaran membesar sedikit, dan garis centang tergambar dalam 0.3s. Ini berlaku untuk semua pesan berhasil di aplikasi supaya polanya tetap satu.
- Saat halaman menutup pesan berhasil lewat timer, panel memudar keluar 0.2s (`data-leaving="true"`) sebelum dilepas.
- Di Input temuan, blok tiket yang baru disimpan (form manual) atau diubah (edit per baris) diberi sorot hijau lembut yang memudar dalam 1.8s, lalu kembali biasa. Simpan atau ubah berikutnya memulai ulang sorot.
- `prefers-reduced-motion: reduce`: centang tampil utuh tanpa gerak, panel dan blok tiket tanpa animasi, pesan dilepas langsung tanpa memudar.
- Tanpa library baru. Teks pesan dan lama tampilnya (6 dtk simpan, 3 dtk ubah dan hapus) tidak berubah.

## Design

- `components/ui/state-panel.tsx`: ikon `SuccessCheck` (`data-slot="success-check"`) untuk type success; prop baru `leaving` menjadi `data-leaving`.
- `routes/sidak/input.tsx`: `setSuccessMsg` yang diteruskan ke hook dibungkus. Pesan baru langsung tampil; `null` menandai panel keluar dulu 200 ms (langsung bila reduced motion). Menyimpan `justSaved` (id temuan dan putaran a/b) yang dibersihkan setelah 1.8s.
- `hooks/useTemuanForm.ts`: setelah simpan, id temuan yang belum ada sebelumnya dilaporkan lewat `markSaved`. `hooks/useTemuanEdit.ts`: id yang diubah dilaporkan lewat `markSaved`.
- `components/sidak/TemuanGroupGrid.tsx` dan `TemuanGroupCard.tsx`: blok tiket yang memuat id itu mendapat `data-just-saved="a|b"`.
- `index.css`: keyframes `state-panel-in`, `state-panel-out`, `success-check-pop`, `success-check-draw`, `temuan-saved-a`, `temuan-saved-b`, semua di dalam `@media (prefers-reduced-motion: no-preference)`.
- `docs/design.md` §6: catat aturan tanda simpan berhasil.

## Tasklist

- [x] RED: `tanda-simpan.spec.ts` (hermetic, harness `sidakTemuanDatesHarness`): centang dan sorot setelah simpan di HP, sorot setelah ubah dan pesan memudar keluar di desktop, versi reduced motion.
- [x] CI: step baru di job `web-e2e-hermetic` menjalankan spec ini bersama `sidak-input-layout.spec.ts` dan `sidak-temuan-dates.spec.ts` (halaman yang sama).
- [x] GREEN: `state-panel.tsx`, `input.tsx`, `useTemuanForm.ts`, `useTemuanEdit.ts`, `TemuanGroupGrid.tsx`, `TemuanGroupCard.tsx`, `index.css`.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `docs/design.md` §6, CHANGELOG.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi RED dan GREEN dibuktikan di CI.
- RED, CI run 49102824475 pada f63ef83 (job `web-e2e-hermetic`): step tanda simpan 3 gagal, 32 lulus. Ketiga tes `tanda-simpan.spec.ts` gagal di `expect(locator).toBeVisible()` karena centang `[data-slot="success-check"]` belum ada; `sidak-input-layout.spec.ts` dan `sidak-temuan-dates.spec.ts` lulus di kode main.
- Di run yang sama step Beranda gagal 1 tes `home-staff.spec.ts:772` (tinggi baris 63.99997, batas 64). Commit RED hanya menambah spec dan CI, tidak menyentuh Beranda; di main (run 49101564010) tes ini lulus.
- Lokal setelah GREEN: `pnpm typecheck` lulus, `pnpm lint` 0 error, `pnpm build` lulus, `git diff --check` bersih, `vitest run src/__tests__/temuan-group-grid.test.tsx` 1 lulus, `vitest run src/__tests__` 821 lulus dan 6 gagal (`layout-scroll-contract`, `sidak-filter-pairing`, sama dengan di main).
