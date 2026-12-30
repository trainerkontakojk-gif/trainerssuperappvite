# CI cepat

Kenapa CI disusun seperti sekarang, dan apa yang harus dijaga supaya tetap cepat. Diukur 30 Des 2026.

## Tes tampilan (`web-e2e-hermetic`)

Kode: `apps/web/playwright.hermetic.config.ts`, `apps/web/e2e/hermetic-specs.txt`, `e2eBuildMarker` di `apps/web/vite.config.ts`

- Halaman diambil dari hasil build (`vite build --mode e2e`, sekitar 2 detik), bukan dari server pengembangan Vite. Server pengembangan mengirim ratusan file terpisah, dan setiap tes membuka browser baru yang memuat semuanya lagi. Dengan 85 tes yang sama di mesin 4 inti: 137 detik dengan cara lama, sekitar 71 detik bila hanya dijalankan paralel, 38 detik setelah memakai build.
- Empat tes jalan bersamaan. Aman karena setiap tes meniru API-nya sendiri; tidak ada database atau data bersama.
- Trace tidak direkam. CI tidak menyimpannya, jadi hanya memakan CPU. Untuk menelusuri kegagalan, jalankan spec itu di komputer sendiri dengan config biasa.
- Playwright membagi tes rata ke tujuh job (`--shard`). Spec baru cukup ditulis di `hermetic-specs.txt`; tes `@hp` ditemukan sendiri.
- Build E2E menulis `e2e-build.json` berisi alamat yang tertanam di dalamnya. Pemeriksaan awal tes (`assertLocalDevOnlyTarget`) menolak build yang alamatnya bukan alamat mati khusus E2E. Build produksi tidak pernah memuat file itu.
- Potongan kode halaman diberi nama menurut file asalnya (`src/routes/dashboard.tsx.js`), supaya tes yang menahan satu halaman tetap bisa mengenalinya. Pola di tes harus menerima `.tsx` dan `.tsx.js`.

Menjalankannya di komputer sendiri: `pnpm --filter @trainers/web exec playwright test --config=playwright.hermetic.config.ts`, boleh ditambah nama spec.

## Tes API (`api-e2e`)

Empat project jalan bersamaan; setiap spec memakai port acak. `telefun-call-limits` sengaja paling depan karena satu tesnya menunggu batas waktu sungguhan 60 detik. Itu batas bawah lama job ini.

## Migrasi (`migrations`)

Empat bagian, masing-masing dengan database sendiri. Tes di dalam satu bagian tetap berurutan karena berbagi database. Mengunduh dan menyalakan Supabase lokal memakan sekitar 1 menit di setiap bagian; itu batas bawah lama CI.

## Chrome

Image runner GitHub sudah membawa Chrome stable, jadi tidak dipasang ulang (dulu 20 sampai 80 detik per job). Bila suatu saat tidak ada, langkah yang sama memasangnya.

## Lint, typecheck, build

Tetap berurutan. Menjalankan ketiganya sekaligus sudah dicoba dan justru lebih lambat (95 detik, dari 63 detik), karena masing-masing sudah memakai semua inti.

## Mengukur ukuran kontrol

Halaman hasil build tampil lebih cepat, jadi tes bisa mengukur menu yang masih membesar (43,7px untuk tombol 44px). Panggil `settleFiniteAnimations(page)` sebelum `boundingBox()` di menu atau dialog yang baru dibuka.

## Batas 20 job

Akun GitHub gratis menjalankan paling banyak 20 job bersamaan. Menambah bagian terus-menerus membuat PR lain mengantre, jadi percepat tesnya dulu sebelum menambah job.
