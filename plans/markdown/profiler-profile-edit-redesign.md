# KTP / Profiler — profil dan edit peserta (tahap 2a)

Status: DONE (profil e0270afe, edit). Dibuat 2026-12-09. Lane D (redesain UI; tanpa perubahan API/skema/RLS).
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
- [x] Edit satu halaman (navigasi bagian, bilah simpan, zona hapus + dialog) dan peringatan NIK OJK ganda
      (`GET /profiler/peserta/nik-check`, keputusan Fajar 2026-12-09 "buat sekarang"; peringatan, bukan blokir).

## Execution evidence

- RED: `pnpm --dir apps/web exec playwright test e2e/profiler-profile-page.spec.ts --reporter=line --workers=1` -> 2 failed.
- GREEN: spec yang sama -> 2 passed. Pertama gagal karena `Button render={<Link>}` tetap ber-role button;
  diganti `Link` + `buttonVariants`.
- Regresi: profile-page, phase2-participants, phase1-fixes, team-switcher, workspace, agent-self-browser,
  user-detail -> 57 passed + 1 failed (yang diperbaiki di atas), lalu spec profil 2 passed.

### Edit + cek NIK

- RED API: `pnpm --dir apps/web exec playwright test --config=playwright.api.config.ts --project profiler-nik-check-stub` -> 5 failed.
- GREEN API: + `gate-stub` + `profiler-people-search-stub` -> 43 passed (matriks akses dengan baris baru).
- RED web: `pnpm --dir apps/web exec playwright test e2e/profiler-edit-page.spec.ts` -> 5 failed; GREEN -> 5 passed.
- Regresi: edit-page, profile-page, phase2, phase1-fixes, phase3-add-import-teams, team-switcher, workspace,
  agent-self-browser -> 67 passed + 1 failed: spec tahap 2 belum memock `nik-check` (guard hermetic). Mock
  ditambahkan -> phase2 8 passed.
- Keputusan desain: NIK ganda hanya peringatan karena folder leader dan folder tim di tahun yang sama bisa memuat
  orang yang sama; minta Fajar bila harus memblokir.

## Hapus folder berisi peserta (keputusan Fajar 2026-12-09: tidak bisa)

- Temuan: `profiler_peserta.batch_name` `ON DELETE CASCADE` ke folder; `qa_temuan`, `qa_dashboard_agent_period_summary`,
  `efek_participants` `ON DELETE CASCADE` ke peserta; folder cascade ke tahun dan ke induk. `deleteFolder` lama juga
  menghapus peserta secara eksplisit.
- API: `deleteFolder`/`deleteYear` menghitung peserta di folder + semua turunan (atau semua folder tahun) dan menolak 409.
- RED API `--project profiler-folder-delete-stub` -> 5 failed; GREEN + nik-check + people-search + gate-stub -> 48 passed.
- Web: `DeleteFolderDialog` (reducer). UI ditulis sebelum spec; RED dibuktikan dengan menjalankan spec terhadap UI lama
  (stash) -> 3 failed; GREEN -> 3 passed; regresi folder-delete, team-switcher, workspace, phase3, leader-access-race -> 42 passed.
- Pengaman database (OK Fajar 2026-12-09): migrasi `20261209120000_profiler_peserta_batch_name_restrict`.
  RED lokal (`--project profiler-folder-restrict-real-backend`, stack dari `scripts/integration/supabase-bootstrap.sh`)
  -> 2 failed; GREEN setelah `supabase db reset --local` -> 4 passed; rollback diterapkan -> 2 failed ("cc");
  migrasi diterapkan ulang -> 4 passed. 16 spec real-backend yang membuat/menghapus folder: 89 passed + 2 failed
  (ketik-integrity: egress Gemini diblokir guard; sidak-period-usage: butuh `E2E_SUPABASE_WORKDIR`), keduanya gagal
  sama persis dengan rollback terpasang. `monitoring-numbers-api.spec.ts` membersihkan peserta sebelum folder.
- Produksi: diterapkan Fajar 2026-12-09. Readback: `profiler_peserta_batch_name_fkey` = `FOREIGN KEY (batch_name)
  REFERENCES profiler_folders(name) ON UPDATE CASCADE ON DELETE RESTRICT`, `convalidated = true`, versi `20261209120000`
  tercatat di `supabase_migrations.schema_migrations`.

## Tambah peserta satu halaman (tahap 2b, 2026-12-09)

- Mockup artboard "Tambah": `?view=tambah` dengan "Cara menambah"; `&cara=salin` = salin dari folder lain di halaman
  (menggantikan dialog `AddMemberPicker`). Tanpa perubahan API: `GET /peserta/global-pool` + `POST /peserta/copy`;
  saring tahun dan tanda "Sudah ada" dihitung di browser dari folder dan peserta folder tujuan.
- RED `pnpm --dir apps/web exec playwright test e2e/profiler-add-page.spec.ts` -> 3 failed; GREEN -> 3 passed
  (dua perbaikan spec sendiri: "4 peserta" dibatasi ke region folder, mock `teams` untuk form manual).
- Regresi phase3, phase1-fixes, workspace, ime-enter-submit, profile-page, edit-page, phase2, folder-delete:
  run 1 -> 59 passed + 2 failed (phase3 "rute lama … dialihkan" dan "leader: tanpa form tambah/impor"; pesan galat
  tidak tersimpan); kedua tes itu sendiri -> 2 passed; seluruh phase3 -> 9 passed; batch yang sama diulang -> 61 passed.
  Cache dependensi Vite tidak dibangun ulang (hipotesis reload ditolak). Belum terulang; dicatat sebagai temuan terbuka.

## Langkah Periksa impor (tahap 2c, 2026-12-09)

- Mockup artboard "Impor": lokasi, judul, kartu ringkasan, saringan Semua/Bermasalah (mulai di Semua agar baris siap
  tetap terlihat), "Impor N peserta"; duplikat NIK OJK (folder + file), tanggal harus ada di kalender. Tanpa perubahan API.
- RED `profiler-import-review.spec.ts` -> 2 failed; GREEN -> 2 passed.
- Spec phase3 diperbarui untuk teks yang memang diganti (judul, alasan, ringkasan, tombol); phase3 + import-review +
  add-page + profile-page -> 16 passed.

## Statistik (tahap 2d, 2026-12-09)

- Keputusan Fajar 2026-12-09: Statistik + "Kelengkapan data"; slide tetap menampilkan data sensitif; ekspor default
  menyertakan data sensitif.
- RED `profiler-stats-panel.spec.ts` -> 1 failed; GREEN -> 1 passed. `profiler-workspace.spec.ts`: dua judul kartu
  lama ("Distribusi jabatan", "Tingkat pendidikan") diganti "Jabatan"/"Pendidikan" -> 22 passed.

## Slide (tahap 2e, 2026-12-09)

- RED `profiler-slide-panel.spec.ts` -> 2 failed; GREEN -> 2 passed. Regresi slide-panel + phase4 + workspace +
  phase1-fixes + agent-self-browser -> 43 passed. Label lama diganti: "Peserta sebelumnya/berikutnya" -> "Slide
  sebelumnya/berikutnya", "Simpan Gambar" -> "Simpan gambar", landmark "Daftar slide" -> aside "Pilih peserta".

## Ekspor (tahap 2f, 2026-12-09)

- RED `profiler-export-panel.spec.ts` -> 3 failed; GREEN -> 3 passed. Regresi semua spec Profiler hermetic (15 file) +
  `agent-self-browser` -> 89 passed. `profiler-workspace.spec.ts`: tombol "Unduh Excel (.xlsx)" -> "Unduh .xlsx", nama
  file `Batch Pagi_peserta.xlsx` -> `KTP_2026_Tim-Call_Batch-Pagi.xlsx`.
- Pilihan kolom hanya berlaku untuk Excel/CSV; PPTX/PDF tetap tata letak slide lengkap (termasuk data sensitif).

## KTP saya (tahap 2g, 2026-12-09)

- RED `profiler-saya-page.spec.ts` -> 1 failed; GREEN bersama `agent-self-browser` + `profiler-slide-panel` -> 12 passed;
  regresi semua spec Profiler hermetic + `agent-self-browser` -> 90 passed.
- Tidak diikuti dari mockup: penyamaran data sensitif dan nomor telepon (keputusan: tetap terbuka). Terbuka: "Tim › Folder"
  di kepala dan baris "Leader" butuh field baru di `GET /profiler/me` (perubahan kontrak API), belum dibuat.

## Tes phase3 yang sesekali gagal (diselidiki 2026-12-09)

- Gejala: "rute lama … dialihkan" dan "leader: tanpa form tambah/impor" gagal sekali dalam batch 61 tes, lalu lulus 30/30
  saat diulang sendiri. Keduanya satu-satunya tes di spec itu yang memuat ulang aplikasi di tengah tes (`page.goto`).
- Ukuran: "rute lama" 13,3 detik saat santai; dengan 16 proses `yes` (CPU 4×) 27,7–29,1 detik, di ambang batas 30 detik.
  Saat run yang gagal, sesi lain sedang menjalankan typecheck, prettier, dan Supabase CLI.
- Perbaikan: dipecah menjadi lima tes yang masing-masing memuat aplikasi sekali -> phase3 12 passed (santai); pada CPU 4×
  semua <= 9,2 detik.
- Temuan terbuka: menutup context menunggu ±5 detik bila route handler mock masih berjalan (di "rute lama tim":
  `upcoming-birthdays` belum selesai saat tes usai). `page.unrouteAll({ behavior: "ignoreErrors" })` di akhir tes
  menurunkannya 7,9 -> 3,2 detik.
- Penyelidikan lanjut: tidak ada handler yang masih berjalan saat halaman ditutup, dan trace bukan penyebab (`--trace off`
  tetap 8,2 detik). Yang menentukan adalah cegatan `page.route` yang masih aktif saat context ditutup: `page.unrouteAll()`
  biasa (37 ms) cukup, dan mendaftarkan penjaga lewat `page.context().route` juga memangkasnya (8,2 -> 4,3 detik).
- Keputusan Fajar 2026-12-09: ditunda. `context.route` mengubah urutan prioritas: `page.route` milik ±40 spec yang dipasang
  sebelum penjaga akan mengalahkannya, dan `route.continue()` di handler itu bisa lolos dari penjaga hermetic. Bila
  dikerjakan nanti, periksa urutan pemasangan di file-file itu, lalu jalankan seluruh suite hermetic.
