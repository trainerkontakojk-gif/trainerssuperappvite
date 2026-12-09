# KTP / Profiler — pindah tim cepat + cari nama global (`/profiler`)

Status: DONE (tahap 1). Dibuat 2026-12-09. Lane D (redesain UI signifikan; tanpa perubahan API/skema/RLS).
Mockup yang disetujui Fajar: artifact Design "Redesign KTP Profiler"
(https://claude.ai/code/artifact/37812cab-29a3-4cd7-84a8-c0c784fc5baf).

## Requirement

Memilih folder sekarang butuh panel kiri (`w-72`) berisi pohon tahun → tim → folder: 2 klik di desktop,
3+ di ponsel, dan pindah tim berarti membuka ulang pohon. Tidak ada pencarian nama lintas folder;
kotak cari di tab Peserta hanya mencari di folder aktif.

### Tahap 1 (rencana ini): shell workspace

1. Saat sebuah folder terbuka, panel kiri dan tombol "Pilih folder" (ponsel) diganti satu strip di atas
   konten: tombol tim (`nav` "Pilih tim", `aria-current` pada tim aktif, jumlah peserta per tim) dan, di
   bawahnya, chip folder tim aktif (`aria-current`, bukan `aria-pressed`: keduanya navigasi URL). Satu klik ganti tim = buka folder pertama tim itu
   (atau tim itu sendiri bila tanpa subfolder); satu klik chip = ganti folder. Tab aktif (Peserta/Statistik/
   Slide/Ekspor) ikut terbawa seperti sekarang.
2. Kotak cari nama global (combobox) di atas strip, di beranda dan di folder: cari nama di semua folder
   tahun aktif lewat `GET /profiler/peserta?search=` (backend sudah memberi scope leader). Hasil tampil
   dengan tim › folder; memilih hasil membuka folder itu dengan `?participant=<id>`. Minimal 2 karakter,
   debounce, "Tidak ada peserta yang cocok", dan kegagalan jaringan ditulis sebagai kegagalan (bukan
   "tidak ada hasil").
3. Kelola folder (tambah/ubah nama/hapus/duplikat folder, tambah tahun) memakai `ProfilerLibraryNav`
   yang sama, dibuka dari tombol "Kelola folder" di sisi kanan strip (laci). Tombol hanya untuk penulis.
   Pemilih tahun tetap di laci itu dan beranda; strip hanya menampilkan tim tahun aktif.
4. Beranda (`ProfilerYearOverview`) tidak berubah selain kotak cari di atasnya.

### Di luar tahap 1 (tahap berikutnya, sesuai mockup)

Profil lengkap/edit satu halaman, tambah peserta tiga cara, langkah Periksa impor, statistik/slide/ekspor
baru, dialog pindah folder dan kelola folder sebagai laci, `/profiler/saya`. Keputusan perilaku yang masih
menunggu Fajar: data sensitif di slide, kelengkapan data di Statistik (hapus folder berisi peserta: diputuskan tidak bisa, 2026-12-09).

### Acceptance criteria

1. Folder terbuka: tidak ada `aside` "Panel folder" dan tidak ada tombol "Pilih folder"; ada `nav` "Pilih tim".
2. Klik tim lain → URL `?batch=` berubah ke folder pertama tim itu (satu klik). Tim tanpa subfolder → nama timnya.
3. Chip folder tampil hanya bila tim aktif punya subfolder; klik chip → `?batch=` folder itu.
4. Ketik ≥2 huruf di kotak cari → daftar hasil dengan "tim › folder"; Enter/klik membuka folder + peserta.
5. Hasil kosong dan gagal muat punya pesan berbeda. Leader hanya melihat hasil yang dikirim backend.
6. Hanya-baca: tidak ada "Kelola folder"; kotak cari tetap ada.
7. 390px tanpa overflow horizontal halaman; strip tim bisa digeser; target tim dan kotak cari ≥44px (chip folder 44px
   pada pointer kasar); cincin fokus di dalam strip yang bisa digeser; fokus terlihat; motion hormati
   `prefers-reduced-motion`.
8. Kontrak lama yang tidak berubah: batch di URL, back ke ringkasan, leader satu folder berizin auto-buka,
   batch tak dikenal kembali ke ringkasan.

## Design

- `ProfilerTeamSwitcher.tsx` (baru): strip tim + chip folder + tombol Kelola folder; murni presentasi dari
  `folders`, `counts`, `selectedYearId`, `activeBatch`.
- `ProfilerPersonSearch.tsx` (baru): `Combobox` (`@base-ui`, `components/ui/combobox.tsx`) dengan hasil dari API.
- `index.tsx`: hapus `aside` dan sheet mobile; render strip + kotak cari; laci Kelola folder memakai Dialog
  yang sudah ada.
- Tahap 1b (keputusan Fajar 2026-12-09): endpoint khusus `GET /profiler/peserta/search?q=&year_id=` (`searchPeserta` di `profiler-service.ts`, tipe `ProfilerPesertaSearchResult` di `packages/types`) menggantikan `/peserta?search=`; tanpa perubahan skema/RLS. Filter tab Peserta dinamai "Filter folder ini". Pencarian NIK/email tidak dibuat (nama saja); data sensitif di profil dibiarkan terbuka.

## Tasklist

- [x] 1. RED: `apps/web/e2e/profiler-team-switcher.spec.ts`.
- [x] 2. GREEN: komponen + `index.tsx`.
- [x] 3. Perbarui spec lama yang terikat panel kiri (sengaja, karena layout diganti).
- [x] 4. `docs/design.md`, `CHANGELOG.md`, wiki Profiler.
- [ ] 5. thermo-nuclear + impeccable detect; lint/typecheck/build; push-ready.

## Execution evidence

- RED: `pnpm --dir apps/web exec playwright test e2e/profiler-team-switcher.spec.ts --reporter=line --workers=1` -> 5 failed (nav "Pilih tim" belum ada).
- GREEN: spec yang sama -> 7 passed (ditambah Kelola folder dan keyboard ArrowDown+Enter). Dua bug ditemukan saat GREEN: `onOpenChange` memakai `term` basi sehingga popup tertutup saat teks ditempel; daftar kosong saat memuat menutup popup (dipakai `ComboboxEmpty` untuk semua pesan).
- Spec lama yang terikat panel kiri diperbarui (7 tes: workspace ×4, phase3 ×2, leader-access-race) karena layout memang diganti; assertion kontrak lain tidak diubah.
- Review Opus (medium) menemukan: tombol "Coba lagi" tidak mengulang, filter tahun di dalam fetch, query tanpa batas, hasil kosong palsu saat hasil terpotong, `aria-pressed` pada navigasi, ring fokus terpotong, badge jumlah tanpa label, target chip <44px, Enter belum diuji, cast `ScrollIntoViewOptions`, nama stale di `index.tsx`. Semua diperbaiki di klien.

## Tahap 1b: endpoint pencarian khusus

- RED: `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project profiler-people-search-stub` -> 4 failed, 1 passed sebelum endpoint ada (stub DB in-process, tanpa Docker).
- GREEN: spec yang sama + `gate-stub` -> 38 passed (matriks akses ikut, dengan baris baru `GET /v1/profiler/peserta/search`). Ekspektasi `in.(Tim Call,Batch Pagi)` mengikuti encoding supabase-js yang sebenarnya.
- Review Opus (medium) atas backend: tanpa celah scope/tahun/kolom; diperbaiki: nama folder ber-`"`/`\\` merusak filter `in` (kini dikutip sendiri), `*` wildcard PostgREST (dibuang), urutan tidak stabil (tambah `id`); spec ditambah untuk ketiganya dan untuk database gagal (status 500, bukan hasil kosong). Teks error ramah berasal dari `app.onError` dan tidak dibuktikan spec ini.
- Web: `profiler-team-switcher`, `profiler-phase2-participants`, `profiler-workspace` -> 37 passed.

## Tindak lanjut

- Pencarian NIK/email tidak dibuat (nama saja, keputusan Fajar).
- Data sensitif di profil tetap terbuka (keputusan Fajar); mockup tahap 2 yang menyamarkannya perlu disesuaikan.
