# Pulihkan pembacaan peserta dan temuan oleh leader (Lane D)

## Requirement
Di produksi kedua SELECT untuk leader gagal dengan 42883. Tiga fungsi SQL masih memanggil helper lama yang dipindahkan ke app_internal oleh 20261008150000. Pertahankan persetujuan, modul, batas peserta dan layanan. Jangan mengubah kebijakan, tabel, data, tanda tangan, pemilik, search_path atau hak akses anon, authenticated dan service_role.

## Design
Perbaiki hanya kualifikasi enam panggilan dalam tiga definisi produksi yang sudah ada dengan CREATE OR REPLACE dari katalog. Periksa target dan jumlah panggilan. Jika fungsi tidak ada pada replay bersih, jangan membuat RPC baru. Helper internal tetap tertutup bagi klien. Tidak ada risiko kehilangan data. Risiko rollback adalah mengembalikan galat baca 42883.

## Tasklist
- Reproduksi dengan role authenticated dan JWT simulasi baca saja, tanpa mencetak data.
- Buat ulang fungsi dan cabang policy leader di transaksi lokal, buktikan RED, GREEN dan rollback. Periksa pembatasan akses di kedua tabel dan integritas atribut fungsi.
- Jalankan replay bersih, guard fungsi, typecheck, lint dan build. Minta review sebelum merge.
- Terapkan hanya migrasi ini setelah persetujuan dan periksa ulang akses, atribut, policy dan advisor.
