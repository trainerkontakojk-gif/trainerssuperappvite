# SIDAK: riwayat tim per periode QA (Lane D, tahap 1 dari 3)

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
- [ ] Tahap 2: "Berlaku mulai" di Pindah folder, KTP per tahun, pilihan folder mengikuti rentang bulan, hapus folder yang masih dipakai riwayat
- [ ] Tahap 3: data rotasi Februari 2027
