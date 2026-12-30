# Perbandingan sesi KLASIK

## Requirement
Admin membandingkan dua latihan selesai miliknya dari paket dan versi kasus yang sama. Nama peserta hanya label. Tidak ada publikasi nilai saat submit.

## Design
Lane B. Gunakan dua rekap privat yang ada setelah tindakan eksplisit. Padankan berdasarkan ID dan versi kasus meski urutan pengerjaan berbeda. Tampilkan kelulusan seluruh kriteria dan rincian kasus. Batalkan tampilan hasil jika ada kegagalan atau versi berbeda.

## Tasklist
- Uji RED, implementasikan di dialog Riwayat, uji desktop dan HP, tinjau screenshot dan jalankan pemeriksaan web.

## Verifikasi
- RED pada pemilihan sesi sebelum ada kotak centang.
- `pnpm --dir apps/web exec playwright test klasik-verifikasi.spec.ts klasik-pengaturan.spec.ts klasik-landing.spec.ts --workers=1 --reporter=line` lulus 28 tes hermetik.
- `pnpm --filter @trainers/web typecheck` dan `pnpm --filter @trainers/web test` lulus, termasuk 812 tes unit.
- Setelah area sentuh diperbesar menjadi 44px, `pnpm --filter @trainers/web lint` selesai tanpa error dengan 43 peringatan. `pnpm --dir apps/web exec playwright test klasik-verifikasi.spec.ts -g 'bandingkan sesi' --workers=1 --reporter=line` lulus 4 tes dan tangkapan layar HP diperiksa.
