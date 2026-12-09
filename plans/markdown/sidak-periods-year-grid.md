# SIDAK — Periode QA sebagai kalender tahunan (`/sidak/periods`)

Status: DONE (2026-12-09). Dibuat 2026-12-09. Lane D (redesain UI signifikan; tanpa API/skema/RLS).
Mockup yang disetujui Fajar: artifact Design "Redesign Periode QA"
(https://claude.ai/code/artifact/2be22087-c7d4-4439-b577-b206a07b651d).

## Requirement

Halaman Periode QA dibatasi `max-w-3xl` dan rata kiri: daftar satu kolom dengan ruang kosong
panjang di kanan. Form Bulan/Tahun terpisah dari daftar, sehingga pengguna harus mencocokkan
sendiri bulan mana yang belum ada.

### Acceptance criteria

1. Lebar konten mengikuti area konten (tanpa `max-w-3xl`); grid bulan mengisi lebar itu.
2. Satu bagian per tahun (terbaru dulu), `h2` tahun + ringkasan "{n} dari 12 bulan dibuat ·
   {total} temuan" (total dihilangkan bila data pemakaian gagal dimuat).
3. Tiap tahun: daftar 12 bulan berurutan Januari–Desember. Kolom mengikuti lebar kontainer
   (container query): 2 → 3 → 4 → 6 kolom.
4. Bulan yang belum dibuat: satu tombol `Tambah {Bulan Tahun}`; klik = tepat satu
   `POST /sidak/periods {month, year}`. Selama menyimpan, semua tombol tambah nonaktif dan tombol
   yang diklik bertuliskan "Menyimpan…". Bulan yang sudah ada tidak punya tombol tambah
   (pengganti pesan duplikat).
5. Bulan yang sudah ada: nama bulan, jumlah temuan ("{n} temuan" / "Tanpa temuan" /
   "Dipakai versi parameter"), bar relatif terhadap bulan terbanyak di tahun itu (dekoratif,
   `aria-hidden`). Tombol `Hapus {Bulan Tahun}` (≥44px) hanya untuk bulan yang boleh dihapus,
   atau semua bulan bila data pemakaian gagal dimuat (backend tetap memeriksa).
6. Bulan berjalan diberi penanda "Bulan ini".
7. Tahun berjalan selalu tampil. "Buka tahun" (Select) menampilkan bagian tahun lain di rentang
   lama (tahun terlama di data − 1, minimal tahun lalu, s.d. tahun berjalan + 1) yang belum tampil.
8. Kosong: teks "Belum ada periode" + grid tahun berjalan. Gagal muat, dialog hapus, toast,
   dan pesan error tetap seperti sebelumnya.
9. Tanpa overflow di 390/1440; kontrol ≥44px; fokus terlihat; `prefers-reduced-motion` dihormati.

### Kontrak yang dipertahankan

Endpoint/payload sama (`GET /sidak/periods`, `GET /sidak/periods/usage`, `POST`, `DELETE /:id`);
`ConfirmDialog` dan teksnya; pesan toast; tanpa `<main>` sendiri.

## Tasklist

- [x] 1. RED: perbarui `apps/web/e2e/sidak-periods.spec.ts` ke kontrak di atas.
- [x] 2. GREEN: `apps/web/src/routes/sidak/periods.tsx`.
- [x] 3. Docs: pola "Periode QA (SIDAK)" di `docs/design.md`.
- [x] 4. thermo-nuclear + impeccable detect; spec periods + main-landmark; web lint/typecheck;
      root typecheck/lint/build; `git diff --check`.

## Execution evidence

Lane D. Semua target lokal (dev server `localhost:3005`, `/api` dijawab harness hermetik).

- RED: `pnpm --dir apps/web exec playwright test e2e/sidak-periods.spec.ts --reporter=line --workers=1` -> 12 failed, 1 passed (c: halaman lama memang tanpa tombol "Tambah {bulan}"); semua gagal karena grid/tombol/Select baru belum ada.
- GREEN: spec yang sama -> 13 passed. Satu assertion baru di test e awalnya ambigu (2025 dan 2026 sama-sama "2 dari 12") -> bagian tahun diberi `aria-labelledby` dan assertion memakai region "2026".
- thermo-nuclear (review sendiri): NEEDS_FIX -> PASS. P2: fokus jatuh ke body setelah tambah/hapus karena kontrol yang diklik berganti wujud. Perbaikan: fokus dipindah ke kontrol bulan yang sama setelah refetch; assertion `toBeFocused` di test b dan d terbukti gagal tanpa perbaikan, lulus dengan perbaikan.
- `impeccable detect --json apps/web/src/routes/sidak/periods.tsx` -> `[]`.
- `sidak-periods.spec.ts` + `main-landmark.spec.ts` -> 27 passed; verify `E2E_SCREENSHOT=on` -> 13 passed, screenshot dicek.
- `pnpm typecheck --concurrency=1`, `pnpm lint --concurrency=1`, `pnpm build --concurrency=1`, `git diff --check` -> exit 0.
- Deviasi dari mockup: tombol hapus 44px (bukan 32px); tinggi kotak 88px di kontainer sempit; teks hapus di dialog tetap teks lama.
