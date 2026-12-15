# Pemilihan 5 tiket terburuk SIDAK: aturan QA atau nilai terburuk riil

Lane D (skema baru dan perubahan lintas modul skor SIDAK). Perbandingan control monitoring (CM) QA Desember 2026 dengan SIDAK (15 Des 2026) menunjukkan QA hanya memilih tiket dengan tanggal layanan mulai 1 Desember, walaupun sheet periode Desember memuat sesi bertanggal 30 November. Fajar meminta "Siapkan PR tapi ada toggle. Mengikuti aturan QA dan real nilai terburuk dari sheet". PR ini tidak digabung sampai QA mengonfirmasi aturannya.

## Requirement

- Satu pengaturan global (semua layanan, semua periode) dengan dua pilihan:
  - "Nilai terburuk riil" (`nilai_terburuk`, bawaan): semua sesi di sheet periode bisa terpilih sebagai 5 sesi terburuk. Perilaku sekarang, angka tidak berubah.
  - "Ikuti aturan QA" (`aturan_qa`): sesi dengan tanggal layanan sebelum awal periode (tanggal 1 bulan periode; Januari mulai 16 Desember tahun sebelumnya, dicek Fajar 15 Des) tetap tersimpan dan tampil, tetapi tidak ikut dipilih untuk skor agen.
- Satu sesi (tiket) dilewati hanya bila tanggal layanannya diketahui dan sebelum batas. Bila baris satu tiket punya tanggal berbeda, tanggal paling akhir yang dipakai. Sesi tanpa tanggal layanan tetap dipilih.
- Skor kategori (kritis dan non-kritis) memakai sesi yang sama dengan skor akhir. Rincian per parameter tetap memuat semua temuan, karena temuannya tetap ada.
- Semua tempat API yang menghitung skor agen memakai pengaturan ini: ranking dan tren dashboard, daftar dan detail agen (termasuk slide agen), forecast, ringkasan dashboard tulis-saja, dan laporan EFEK.
- Halaman Parameter QA (admin dan trainer) punya bagian "Pemilihan 5 tiket terburuk" dengan dua pilihan dan penjelasannya, serta siapa dan kapan terakhir mengubah.
- `GET /sidak/scoring-policy` untuk `sidak.config.read`, `PUT` untuk `sidak.config.manage`. Pilihan lain ditolak 400.
- Penyimpanan: tabel singleton `sidak_scoring_policy` dan audit `sidak_scoring_policy_audit`, hanya `service_role`, diubah lewat RPC `sidak_scoring_policy_set` (pola `telefun_live_policy`).
- API tetap jalan sebelum migrasi diterapkan: tabel yang belum ada dibaca sebagai bawaan. Migrasi produksi hanya dengan izin Fajar.

## Design

- `packages/types/src/sidak-scoring-policy.ts`: daftar pilihan, skema zod, label, bawaan, `SidakScoringPolicy`.
- `apps/api/src/lib/scoring.ts`: `calculateQAScoreFromTemuan(..., { excludeServiceBefore })` dan `excludedSessionCount` di `QAScore`.
- `apps/api/src/services/sidak/scoring-policy.ts`: baca (cache 1 menit per proses), simpan lewat RPC, `sessionCutoffForPeriod`, `loadSessionCutoffResolver`.
- `tanggal_layanan` ikut dibaca di cache baris temuan, konteks skor periode, forecast, dan EFEK.
- Cache direktori agen memakai pilihan aktif sebagai bagian kunci.
- Rute `apps/api/src/routes/sidak/scoring-policy.ts`, komponen `SessionSelectionSection.tsx` di halaman Parameter QA.

## Di luar cakupan

- Daftar "tiket terburuk" di halaman detail agen (web) tetap memakai semua tiket. Bisa disamakan nanti bila aturan QA dipakai.
- Pratinjau skor saat input temuan (web) tidak berubah.

## Tasklist

- [x] RED: `sidak-session-selection-api.spec.ts` (stub loopback): dengan scoring lama, skor agen di "Ikuti aturan QA" sama dengan "Nilai terburuk riil" (80 vs 80), jadi tes gagal.
- [x] GREEN: skor naik saat tiket 30 November dilewati, kembali saat pilihan dikembalikan; GET bawaan saat tabel belum ada; PUT 400 untuk pilihan asing; leader tidak bisa mengubah (403).
- [x] Fixture stub SIDAK lain melayani `sidak_scoring_policy` (kosong = bawaan).
- [x] Migrasi, rollback, baris README rollback, guard fungsi dan tabel di `exposed-function-guard-api.spec.ts`, catatan di `docs/architecture.md`.
- [ ] Migrasi diterapkan ke produksi (perlu izin Fajar), lalu pilihan diubah dari halaman Parameter QA setelah QA mengonfirmasi aturannya.
