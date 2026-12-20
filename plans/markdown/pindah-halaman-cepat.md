# Pindah halaman lebih cepat (rencana percepatan, langkah 3 dan 4)

Lane C (perilaku web lintas file, tanpa skema, tanpa perubahan API). Sumber: rencana percepatan 20 Des 2026; Fajar memilih "Mulai langkah 1 sampai 4" (20 Des 2026). Langkah 1 (ukur waktu per modul) punya PR sendiri karena butuh migrasi. Langkah 2 (kompres) tidak diubah di kode: label Caddy bawaan Coolify biasanya sudah memuat `encode zstd gzip`, jadi Fajar cukup mengecek label itu di Coolify.

## Requirement

- Halaman yang datanya dimuat lewat `useApi` dan sudah pernah dibuka di sesi ini langsung tampil dengan data terakhir saat dibuka lagi, lalu diperbarui di belakang. Hari ini setiap kunjungan mengambil ulang semua data dan menampilkan kerangka loading.
- Kode halaman mulai diunduh saat pengguna mengarahkan kursor, menyentuh, atau fokus ke tautan menu, sebelum diklik. Hari ini kode baru diunduh setelah klik.
- Setiap perpindahan halaman menjalankan penjaga route yang membaca `profiles` dari Supabase sebelum halaman tampil. Profil yang dibaca kurang dari 60 detik lalu untuk akun yang sama dipakai ulang, sama dengan aturan 60 detik di API (`auth-check-cache.md`, keputusan Fajar 9 Des 2026). API tetap memeriksa setiap permintaan.
- Keamanan: data simpanan hanya di memori tab (tidak di localStorage), dikelompokkan per akun, dan dibuang saat logout atau ganti akun.

## Design

1. `apps/web/src/hooks/useApi.ts`: opsi `{ reuseRecent: true }`. Simpanan di memori berisi data per (id akun, path), paling lama 10 menit, maksimal 60 entri (yang tertua dibuang). Saat halaman dibuka dan ada simpanan, data langsung tampil tanpa `loading`, lalu permintaan baru berjalan dan menimpa simpanan. Tanpa opsi, perilaku sama dengan hari ini. Opsi hanya dipakai di halaman yang menampilkan data, bukan di form yang menyalin data ke isian (supaya isian tidak terisi data lama).
2. `clearApiCache()` dipanggil di `clearAuthLocalState` (logout, sesi habis, ganti akun).
3. `apps/web/src/lib/lazyPage.ts`: pengganti `React.lazy` yang menyimpan fungsi impor sebagai `preload`. File di `apps/web/src/router/*` cukup mengganti baris impor `lazy`.
4. `apps/web/src/lib/preloadOnIntent.ts`: satu pendengar `pointerover`, `focusin`, dan `touchstart` di dokumen. Untuk tautan internal, `router.getMatchedRoutes(pathname)` dicari lalu `component.preload()` dipanggil. Tidak menjalankan `beforeLoad` atau mengambil data, jadi tidak ada permintaan ke Supabase atau API saat hover.
5. `apps/web/src/lib/fetchAuthProfile.ts`: `fetchRecentAuthProfile(userId)` memakai profil yang dibaca kurang dari 60 detik lalu untuk akun yang sama, dipakai penjaga route di `router/guards.ts`. Dibuang di `clearAuthLocalState`.

## Tasklist

- [x] RED: spec hermetik `pindah-halaman-cepat.spec.ts` (langkah CI hermetik baru): data Periode QA tampil saat dibuka lagi walau permintaan barunya ditahan (@hp); hover tautan menu mengunduh kode halaman tanpa membaca profil; pindah halaman dua kali tidak membaca profil lagi.
- [x] GREEN: implementasi 1 sampai 5. Opsi `reuseRecent` dipasang di SIDAK (Periode QA, Dashboard, Ranking, Forecast, Agen, detail agen, Laporan data, daftar tim), TNA (beranda, katalog, hasil, parameter, EFEK) dan admin (Pengguna, Aktivitas, Grup Akses, Persetujuan Akses). Tidak dipasang di form dan halaman yang menyalin data ke isian. Monitoring tetap memakai `React.lazy` biasa karena komponennya pembungkus, jadi belum ikut diunduh saat hover.
- [x] `pnpm --filter @trainers/web lint` (0 error, 40 peringatan sama dengan main), `typecheck`, `build`. Spec dijalankan CI (Chrome tidak bisa diunduh di sesi cloud).
