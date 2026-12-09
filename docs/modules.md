# Panduan Modul Aplikasi

## 7. Atribusi Subjek Simulasi (KETIK/PDKT/Telefun/Monitoring)

- `user_id` tetap akun pelaksana/pemilik sesi; `simulation_subject_*` adalah atribusi peserta, bukan identitas konsumen.
- Request memakai satu properti `simulationSubject` (`self` | `participant` + UUID). Klien lama tanpa field dinormalisasi ke `self` pada write ingress; read null/absent selalu `unknown` (legacy: "Peserta tidak tercatat — sesi lama").
- PDKT `self` mailbox relatif kepada pembalas (snapshot diambil saat reply; chip "Untuk diri sendiri saat membalas"). Reply `participant` hanya admin/trainer, target immutable, history menyalin snapshot mailbox.
- Snapshot immutable setelah persist; `ON DELETE SET NULL` boleh men-null-kan FK tanpa mengubah snapshot. Rename/move batch tidak mengubah snapshot.
- Pilihan peserta via `GET /api/v1/profiler/peserta/options?search=` (admin/trainer, 2–100 chars, max 20, 4 fields, literal ilike escape).
- Kotak cari nama workspace via `GET /api/v1/profiler/peserta/search?q=&year_id=` (`profiler.read`, termasuk leader sesuai scope; q 2–100 karakter, `year_id` UUID, folder tahun itu saja, max 20 baris dengan `total`, 4 kolom `id,nama,jabatan,batch_name`, literal ilike escape, `*` dibuang karena wildcard PostgREST, nama folder di-kutip di filter `in`, urut nama lalu id; tahun tanpa folder atau scope leader kosong tidak membaca tabel peserta).
