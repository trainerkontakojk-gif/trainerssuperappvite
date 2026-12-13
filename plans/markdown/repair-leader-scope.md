# Pulihkan pembacaan peserta dan temuan oleh leader (Lane D)

## Requirement
Di produksi kedua SELECT untuk leader gagal dengan 42883. Tiga fungsi SQL masih memanggil helper lama yang dipindahkan ke app_internal oleh 20261008150000. Pertahankan persetujuan, modul, batas peserta dan layanan. Jangan mengubah kebijakan, tabel, data, argumen, pemilik, search_path atau grant EXECUTE untuk anon, authenticated dan service_role.

## Design
Perbaiki kualifikasi enam panggilan dalam tiga definisi produksi yang sudah ada dengan CREATE OR REPLACE dari katalog. Periksa target dan jumlah panggilan. Jika fungsi tidak ada pada replay bersih, jangan membuat RPC baru. Migrasi lanjutan 20261213161500 memeriksa peran leader aktif di ketiga fungsi dan memindahkannya ke app_internal. Pertahankan OID yang dipakai kedua policy. Perbarui juga panggilan dari SIDAK ke pemeriksaan peserta. Tidak ada pemanggil RPC di aplikasi. Uji juga persetujuan yang tertinggal setelah penonaktifan atau pergantian peran. Terapkan kedua migrasi dalam satu transaksi agar fungsi yang sudah pulih tidak sempat terbuka. Jika perlu membatalkan, jalankan kedua rollback dalam satu transaksi, versi terbaru lebih dulu. Tidak ada risiko kehilangan data. Risiko rollback adalah mengembalikan galat baca 42883.

## Tasklist
- Reproduksi dengan role authenticated dan JWT simulasi baca saja, tanpa mencetak data.
- Buat ulang fungsi dan cabang policy leader di transaksi lokal, buktikan RED, GREEN dan rollback. Periksa pembatasan akses di kedua tabel dan integritas atribut fungsi.
- Jalankan replay bersih, guard fungsi, typecheck, lint dan build. Minta review sebelum merge.
- Terapkan hanya migrasi ini setelah persetujuan dan periksa ulang akses, atribut, policy dan advisor.
