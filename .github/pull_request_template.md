## Sebelum

<!-- Apa yang dilihat atau dialami pengguna sebelum perubahan ini. -->

## Sesudah

<!-- Apa yang dilihat atau dialami pengguna setelah perubahan ini. -->

## Cara mencoba

<!-- Langkah singkat yang bisa Fajar ikuti di aplikasi setelah deploy: halaman, akun atau role, apa yang diklik, hasil yang seharusnya muncul. -->

## Cek yang sudah jalan

<!-- Hanya cek yang benar-benar jalan, dengan perintah dan hasilnya. Tulis juga yang tidak bisa jalan dan alasannya. -->

- [ ] Lane (docs/AGENT_WORKFLOW.md §1):
- [ ] `pnpm typecheck` dan `pnpm lint` (atau per workspace yang berubah)
- [ ] E2E yang menguji perubahan ini, RED lalu GREEN:
- [ ] Ukuran HP: tes bertanda `@hp` jalan di project `hp`, tangkapan layarnya sudah dilihat (atau: tidak ada perubahan tampilan)
- [ ] Migrasi: rollback ada dan replay lokal lulus (atau: tidak ada migrasi)

## Risiko

<!-- Apa yang bisa rusak, siapa yang terdampak, dan cara mengembalikannya. Ingat: merge ke main langsung deploy ke prod lewat Coolify. -->
