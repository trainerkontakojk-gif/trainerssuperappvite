# Beranda KTP: Varian B (daftar ringkas, satu kotak cari)

Lane D (redesign UI yang signifikan). Mockup yang disetujui: artifact Design "Redesign KTP Folder Tahun", artboard Varian B.

## Requirement

Fajar memilih Varian B untuk `/profiler` tanpa `?batch=`:

- Kepala halaman: deret tahun (tombol, tahun aktif `aria-current`, "+" Tambah tahun bila bisa menulis), judul "Peserta {tahun}", ringkasan "{n} peserta · {n} tim · {n} folder", tombol "Tim baru" bila bisa menulis.
- Satu kotak cari "Cari nama, tim, atau layanan" menggantikan kotak cari nama di atas halaman dan saringan "Cari tim atau folder". Kotak ini:
  - menyaring daftar tim berdasarkan nama tim atau folder (di browser; "layanan" = nama tim, mis. Tim Call);
  - mulai 2 huruf, juga mencari nama peserta lewat backend (`GET /profiler/peserta/search`) dan menampilkan bagian "Peserta cocok (n)" yang membuka peserta;
  - menyembunyikan ulang tahun selama ada kata kunci.
- Ulang tahun terdekat: strip 5 sel, tiap sel "{Hari ini|Besok|N hari lagi} · {tanggal bulan}", nama, "Genap {umur} tahun", "Tim › Folder". "Hari ini" hanya diberi warna, tanpa titik.
- Daftar tim: satu baris per tim (Tim | folder | peserta + batang relatif ke tim terbesar | menu aksi). Tim tanpa subfolder dibuka langsung, dengan keterangan "Tanpa subfolder". Di bawah 760px kolom folder turun ke bawah nama tim.
- Di dalam folder, kotak cari nama di atas halaman dan strip tim tetap seperti sekarang.

## Design

- `ProfilerYearOverview`: kepala baru, kotak cari, bagian peserta cocok, ulang tahun, `ProfilerTeamTable`.
- `ProfilerTeamTable` (baru): tabel tim di beranda; `RowMenu` diekspor dari `ProfilerLibraryNav` (laci "Kelola folder" tetap memakai `ProfilerLibraryNav`).
- `useProfilerPersonSearch` (baru): status pencarian nama (debounce, idle/loading/error/done) dipakai bersama `ProfilerPersonSearch` dan beranda.
- `GlobalBirthdaysWidget`: tampilan strip, terima `folders` untuk jalur Tim › Folder dan `onOpenPeserta`.
- `routes/profiler/index.tsx`: kotak cari atas hanya tampil saat folder terbuka.

## Tasklist

- [x] RED: `apps/web/e2e/profiler-year-landing.spec.ts`; perbarui judul di spec Profiler yang ada.
- [x] GREEN: komponen di atas.
- [x] Gate: spec Profiler terkait, `pnpm typecheck`, `pnpm lint`, `pnpm build`, thermo-nuclear, impeccable.
- [x] `docs/design.md` bagian KTP / Profiler.
