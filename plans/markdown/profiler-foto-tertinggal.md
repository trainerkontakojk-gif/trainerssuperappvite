# Hapus file foto Profiler yang tidak dipakai lagi

Lane C. Fajar menyetujui perbaikannya pada 30 Des 2026.

## Requirement

- Menghapus peserta, mengganti atau mengosongkan fotonya, dan simpan yang gagal setelah unggah tidak meninggalkan file di bucket `profiler-foto`.
- File yang masih dirujuk peserta lain (peserta dan folder bisa disalin, `foto_url` ikut tersalin) tetap ada, dengan alamat proyek Supabase lama maupun sekarang.
- Kegagalan menghapus file tidak membatalkan perubahan data, tetapi tercatat.

## Design

- `removeUnusedProfilerPhoto` di `profiler-photo-storage.ts`: ambil path dari `foto_url`, cari baris `profiler_peserta` lain yang memuat path itu, hapus file hanya bila tidak ada. Pencarian gagal berarti file dipertahankan.
- `deletePeserta`, `updatePeserta`, dan `createPeserta` memanggilnya setelah database selesai. Rute hapus menulis "(file foto belum terhapus)" di log aktivitas bila gagal.
- Tidak ada migrasi. File lama yang sudah tertinggal di prod dibersihkan terpisah, hanya dengan OK Fajar.

## Tasklist

- [x] RED lalu GREEN: `profiler-photo-cleanup-api.spec.ts` (project `profiler-photo-cleanup-stub`, masuk CI).
- [x] Service, rute, unit test yang usang.
- [ ] Bersihkan file lama di prod setelah OK Fajar.
