# KTP / Profiler — profil dan edit peserta (tahap 2a)

Status: profil DONE; edit menyusul. Dibuat 2026-12-09. Lane D (redesain UI; tanpa perubahan API/skema/RLS).
Mockup: artifact Design "Redesign KTP Profiler", artboard Profil dan Edit
(https://claude.ai/code/artifact/37812cab-29a3-4cd7-84a8-c0c784fc5baf).

## Requirement

Profil peserta (`/profiler?batch=&participant=`) mengikuti mockup, kecuali data sensitif tetap terbuka
(keputusan Fajar 2026-12-09, tanpa tombol "Tampilkan").

1. Lokasi (`nav` "Lokasi"): `KTP / Profiler {tahun}` (ke ringkasan) › tim (teks; tim bersubfolder tidak
   punya satu halaman sendiri) › folder (ke daftar peserta) › nama (`aria-current="page"`). Menggantikan
   tautan "Kembali ke {folder}".
2. Kepala: foto bulat, nama `h1`, "Jabatan · Tim · NIK OJK {nik}", lalu "Bergabung di 157 sejak {bulan tahun}
   · masa dinas · usia (· ulang tahun)". Aksi: grup sebelumnya/"n dari m"/berikutnya, Slide, Pindah folder,
   "Edit profil" (penulis saja). Semua target ≥44px.
3. Satu kartu bagian: Data pekerjaan (termasuk Folder "Tim › Folder" dan kontak darurat "nama · hubungan"),
   Data pribadi (tanggal lahir · usia), Latar belakang, Data sensitif (rekening "bank · nomor"). Grid 1/2/3
   kolom; kosong ditulis "—".
4. Kolom samping `aside` "Ringkasan": Akun aplikasi (tautan ke pengguna untuk admin), Kualitas (SIDAK) dengan
   tautan "Buka Analisis QA", Catatan (catatan tambahan + keterangan admin).
5. KTP saya memakai `ProfileFields` yang sama (dengan baris Akun aplikasi dan bagian Catatan, karena tanpa
   kolom samping).
6. 390px tanpa overflow horizontal.

## Tasklist

- [x] RED `apps/web/e2e/profiler-profile-page.spec.ts`.
- [x] GREEN `ProfilerParticipantDetail.tsx`; spec lama: "Edit" → "Edit profil", "Kembali ke Batch Pagi" →
      tautan folder di "Lokasi" (sengaja, layout diganti).
- [ ] Edit satu halaman (navigasi bagian, bilah simpan, zona hapus) — commit berikutnya.

## Execution evidence

- RED: `pnpm --dir apps/web exec playwright test e2e/profiler-profile-page.spec.ts --reporter=line --workers=1` -> 2 failed.
- GREEN: spec yang sama -> 2 passed. Pertama gagal karena `Button render={<Link>}` tetap ber-role button;
  diganti `Link` + `buttonVariants`.
- Regresi: profile-page, phase2-participants, phase1-fixes, team-switcher, workspace, agent-self-browser,
  user-detail -> 57 passed + 1 failed (yang diperbaiki di atas), lalu spec profil 2 passed.
