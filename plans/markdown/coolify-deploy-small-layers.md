# Deploy Coolify kecil dan cepat

## Requirement

Deploy Trainers SuperApp di Coolify sekitar 20 menit; target sekitar 90% lebih cepat. Perilaku service tidak berubah, dan Coolify tetap hanya men-deploy image yang commit-nya lulus CI.

## Temuan (11 Des 2026)

- GitHub: CI ±2,3 menit, lalu workflow image ±2,5 menit (web 2,5 menit, backend 1 menit), lalu webhook. Total ±5 menit sejak push.
- Coolify api-image 06:12 UTC: "Pulling latest images" 21 menit 41 detik. Commit itu (`4508362c`, bump `minimatch` dev-only) mengubah lockfile, sehingga lapisan dependensi backend (166 MB) dan `node_modules` web (52 MB) diunduh ulang. Deploy api commit biasa sebelumnya: 11 detik (hanya lapisan kode 4 MB).
- Image web mengunduh ulang `node_modules` 52 MB di setiap commit, karena disalin dari stage build yang selalu dijalankan ulang.
- Port dipetakan langsung ke host, sehingga Coolify menghentikan container lama sebelum menarik image baru: service mati selama unduhan.

## Design

1. `Dockerfile.render`: stage `deps` memasang dependensi `--prod` api dan telefun dari manifest saja, menghapus `.modules.yaml`, `.pnpm/lock.yaml`, `.pnpm-workspace-state-v1.json` dan folder `.tmp` kosong, lalu menyeragamkan waktu file. Stage akhir menyalin hasilnya, sehingga isi yang sama memberi cache hit dan digest lapisan yang sama. `tsx` dipindah ke `dependencies` Telefun. `apps/web` (kecuali `package.json`) keluar dari konteks image backend.
2. `Dockerfile.web`: stage `server-packages` memasang dependensi produksi web dari manifest, `pnpm deploy`, lalu `scripts/docker/copy-runtime-packages.mjs` menyalin hanya `serve-handler` dan dependensinya. `dist` dan `serve-static.mjs` disalin dengan waktu file seragam. Build gagal bila server tidak menyajikan `/`.
3. `coolify-images.yml`: berjalan pada push ke `main`, membangun dan mendorong tag SHA bersamaan dengan CI; job `ci-passed` menunggu CI commit yang sama; job `deploy` memindahkan `latest` dengan `imagetools create` lalu memanggil webhook. Jalankan manual tetap tanpa menunggu CI.

## Di luar repo (butuh persetujuan Fajar)

Hapus pemetaan port host (Ports Mappings) di api-image, telefun-image dan web-image bila domain sudah lewat proxy Coolify, supaya rolling update aktif dan service tetap hidup selama image baru diunduh.

## Tasklist

- [x] Ukur waktu GitHub Actions dan log Coolify
- [x] Ubah kedua Dockerfile dan workflow
- [x] Build lokal kedua image; jalankan api dan telefun (health 200, SIGTERM rapi); jalankan web (/, rute privat, aset)
- [x] Uji digest: commit dev-only lockfile plus perubahan kode api memberi lapisan dependensi backend dan semua lapisan web yang sama
- [ ] Setelah merge: ukur deploy pertama (lapisan dependensi baru ±30 MB, sekali) dan deploy berikutnya
