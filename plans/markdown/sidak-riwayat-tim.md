# SIDAK: riwayat tim per periode QA (Lane D, tahap 1 dan 2 dari 3)

Keputusan Fajar 2026-12-16 dan 2027-01-01. Rotasi leader berlaku mulai periode Februari 2027.

## Requirement

- Temuan dihitung untuk tim agen **pada periode QA temuan itu**. Memindahkan agen tidak mengubah angka periode sebelumnya.
- Filter tetap layanan → tim → folder leader. Rentang Jan–Des menjumlahkan temuan per periode ke folder leader saat itu.
- Tanpa riwayat, semua angka sama seperti sebelumnya.
- Hak akses leader tidak berubah: agen yang sekarang ada di timnya, termasuk riwayat mereka.

## Design

- `profiler_peserta.batch_name`/`tim` tetap tim terbaru. `profiler_team_history` hanya menyimpan tim lama beserta periode terakhirnya. Tidak perlu mengisi data awal.
- Tim untuk periode P = baris riwayat dengan periode terakhir terkecil yang >= P; bila tidak ada, tim terbaru.
- Satu resolver: `apps/api/src/services/sidak/period-teams.ts`.

| Tempat | Aturan |
| --- | --- |
| Dashboard, ranking, prediksi tren tim, heatmap | Baris temuan disaring menurut tim pada periodenya |
| Laporan Manajemen, Laporan data | Baris tim, subtotal, dan total per tim menurut periode; label agen = tim terakhir di rentang |
| Baris leader di Laporan Manajemen | Agen yang punya riwayat dihitung untuk leader yang grup aksesnya memuat folder/tim saat itu |
| Forecast per agen | Anggota tim pada periode yang diproyeksikan, dengan seluruh riwayat skornya |
| Perbandingan agen, slide, quickview | Rekan setim pada akhir rentang yang dilihat |
| Daftar agen, pengecualian staf | Profil saat ini |

## Data dan akses

- Migrasi aditif, tanpa kehilangan data. `anon` dan `authenticated` tanpa akses; `service_role` hanya SELECT.
- **Migrasi harus diterapkan ke prod sebelum PR di-merge**: API membaca tabel ini di semua halaman SIDAK.

## Tasklist

- [x] E2E RED `sidak-team-history-api.spec.ts`
- [x] Migrasi dan rollback
- [x] Resolver dan pemakaiannya
- [x] Tahap 2 (lihat di bawah)
- [ ] Tahap 3: data rotasi Februari 2027

# Tahap 2: "Berlaku mulai" dan KTP per tahun

## Requirement

- Pindah folder menyebut periode QA mulai berlakunya. Periode sebelumnya tetap milik tim lama. Pilihan "betulkan semua periode" untuk salah folder, tanpa riwayat.
- Tahun KTP adalah tampilan: satu orang tetap satu baris `profiler_peserta`. Tahun baru melanjutkan tahun sebelumnya, kecuali yang hari kerja terakhirnya sebelum 1 Januari tahun itu.
- Tahun sebelum tahun berjalan adalah arsip: susunan dan status per 31 Desember, data pribadi versi terbaru, hanya dibaca.
- Pilihan tim di SIDAK mengikuti rentang bulan. Daftar agen di Input mengikuti periode yang dipilih.
- Folder yang masih dirujuk riwayat tidak bisa dihapus, dengan pesan yang jelas.

## Design

- RPC `move_profiler_peserta` (service_role): kunci baris peserta, tulis riwayat, pindahkan; semua atau tidak sama sekali. Menulis ulang periode yang sama = koreksi, bukan baris kedua. Perpindahan sebelum perpindahan yang sudah tercatat ditolak.
- Periode mulai harus di tahun KTP yang sudah ada, dan tidak sebelum tahun folder tujuan dibuat.
- `tim` ikut dipindah bila tim induknya berbeda; isinya disarankan dari tim terbanyak di tim tujuan.
- Satu modul tampilan tahun: `apps/api/src/services/profiler-year-view.ts`. Anggota tahun Y = tim pada periode Desember Y, folder yang dibuat paling lambat Y.
- Web: folder membawa `year_ids`; halaman hanya memakai folder tahun terpilih. Tahun ada di URL (`?tahun_ktp=`), hanya bila bukan tahun berjalan.

## Data dan akses

- Migrasi hanya menambah satu fungsi. `anon`/`authenticated` tanpa akses; `service_role` tetap tanpa INSERT langsung ke riwayat.
- Migrasi diterapkan ke prod sebelum merge; tanpa itu hanya Pindah folder yang gagal.
