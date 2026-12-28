# Muat halaman TNA lebih cepat

Lane C. Permintaan Fajar 28 Des 2026: halaman TNA agak lama dibuka.

## Requirement

- Halaman TNA tidak menunggu bacaan database yang sebenarnya bisa berjalan bersamaan. Angka, urutan, dan hak akses tidak berubah.

## Ukuran (log Supabase prod, 28 Des 2026, 07.38 sampai 09.32 WIB)

Dari permintaan pertama ke Supabase sampai yang terakhir, tanpa jaringan browser ke API:

| Halaman             | Setelah deploy | Setelah jeda lebih dari 1 menit | Dibuka lagi |
| ------------------- | -------------- | ------------------------------- | ----------- |
| Prioritas agen      | 4,6 s          | 2,0 sampai 3,2 s                | 0,4 sampai 0,7 s |
| EFEK                | belum terukur  | 3,0 s                           | 1,2 s       |
| Kebutuhan pelatihan | belum terukur  | 2,1 s                           | 0,4 sampai 0,7 s |

- Prioritas agen: 22 bacaan versi aturan dan snapshot berurutan, 1,2 sampai 1,5 s, terulang setiap cache 60 detik habis. Tiap bacaan hanya 10 sampai 50 ms.
- EFEK: temuan dan aturan dibaca per layanan, satu per satu.
- Kebutuhan pelatihan: periode pembanding dan periode terpilih dibaca satu per satu.
- Indeks `qa_temuan` sudah dipakai (`idx_qa_temuan_tahun_id`, 1,5 ms per 1.000 baris saat database hangat). Tidak perlu indeks baru.

## Design

- `agent-months.ts`: semua konteks skor dimuat dengan `Promise.all` sebelum menghitung.
- `efek/report.ts`: layanan dimuat bersamaan, lalu konteks per periode bersamaan. Tetap memakai JWT pemanggil (RLS).
- `tna/parameters.ts`: periode terpilih dan pembanding dimuat bersamaan; periode tanpa audit tetap dilewati.

## Tasklist

- [x] RED: `tna-load-parallel-api.spec.ts` (project `tna-load-parallel-stub`, masuk CI).
- [x] GREEN.
- [x] Ukur ulang dari log prod setelah deploy (kunjungan Fajar 12.41 WIB, bukaan pertama setelah deploy): EFEK 1 s, Prioritas agen 3,8 s, Kebutuhan pelatihan 2 s; dibuka lagi 0,6 sampai 0,75 s.

## Tahap 2

Kebutuhan pelatihan belum membaik, dan Prioritas agen masih menunggu semua temuan dimuat (1,4 s) tepat setelah deploy.

- `tna/parameters.ts`: daftar periode memakai cache 60 detik milik SIDAK, karena `/tna/periods` lalu `/tna/parameters` membacanya dua kali berurutan. Periode bukan data rahasia (semua akun yang masuk boleh membacanya) dan rute tetap memeriksa `tna.read`; temuan tetap dibaca dengan JWT pemanggil. Nama parameter dari dua tabel dibaca bersamaan.
- `index.ts`: server produksi memuat temuan sekali saat menyala, di belakang layar. Gagal memuat hanya dicatat; halaman pertama memuatnya seperti biasa. Tidak jalan di lokal, supaya restart `tsx watch` tidak menarik semua temuan.
- [x] RED lalu GREEN: `tna-load-parallel-api.spec.ts`, `api-warm-start-api.spec.ts` (project `api-warm-start-stub`, masuk CI).
- [ ] Ukur ulang dari log prod setelah deploy.
