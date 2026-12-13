# Nama yang dibacakan pembaca layar di halaman Kegiatan

Perbaikan temuan dari PR 204: tes axe di `apps/web/e2e/kegiatan.spec.ts` ("tanpa overflow horizontal 320–1440 px dan lolos axe di tema terang dan gelap") gagal di kode main dengan `label-content-name-mismatch` pada logo header (`.brand`) dan kartu Kegiatan (`.kegiatan-card`). Permintaan Fajar 14 Des 2026 ("Perbaiki tes Kegiatan").

## Requirement

- Nama yang dibacakan pembaca layar untuk logo header dan kartu Kegiatan memuat teks yang terlihat, berurutan (WCAG 2.5.3 Label in Name), sehingga orang yang memakai perintah suara bisa menyebut teks yang dilihatnya.
- Tes axe tidak dilonggarkan: aturan dan tag tetap sama.
- Spec `kegiatan.spec.ts` ikut dijalankan CI.

## Design

- axe 4.14.1 membandingkan teks yang terlihat (termasuk teks `aria-hidden`, karena tetap terlihat di layar) dengan nama aksesibel, per kata, tanpa tanda baca dan tanpa isi kurung; teks terlihat harus muncul berurutan di dalam nama.
- Logo: huruf "S" di kotak logo hanya hiasan. Huruf itu digambar lewat CSS (`::before`), jadi bukan teks halaman dan tidak lagi dihitung sebagai label. Nama tetap "Trainers SuperApp, ke beranda" (Kegiatan) dan "Trainers SuperApp, kembali ke atas" (landing).
- Kartu: nama diawali teks yang terlihat dengan urutan yang sama: judul, tanggal (kalau ada), "buka di Drive", lalu program, tahun dan catatan akses.

## Tasklist

- [x] RED: `kegiatan.spec.ts` masuk step CI "Hermetic browser E2E (Monitoring, Kegiatan dan Riwayat latihan)"; tes axe gagal di kode main.
- [x] GREEN: logo dan kartu diperbaiki; tes kartu yang mencari nama lama disesuaikan dengan nama baru.

## Catatan verifikasi

- Browser E2E tidak bisa dijalankan di sandbox pengerjaan (unduhan Chrome diblokir proxy), jadi dibuktikan di CI.
- Kegagalan yang sama sudah tercatat di CI run 49128375896 (PR 204, commit RED tanpa perubahan kode).
- RED di PR 206: CI run 49170256599, job web-e2e-hermetic gagal hanya di `kegiatan.spec.ts:364` dengan `label-content-name-mismatch: .brand, .kegiatan-card`.
- GREEN lokal: `pnpm typecheck`, `pnpm lint`, `pnpm build` lolos; `npx vitest run src/__tests__` 821 lolos, 6 gagal yang sama dengan main (layout-scroll-contract, sidak-filter-pairing).
- GREEN pertama (CI run 49171096961): logo lolos, kartu masih gagal. Penyebab: axe menyambung teks anak tanpa spasi (`visibleVirtual` memakai `join("")`), jadi teks terlihat terbaca "Tim12 Juni 2026Buka di Drive". Perbaikan: spasi di antara judul, tanggal dan "Buka di Drive"; wadah `.kegiatan-card-copy` berupa grid, jadi spasi itu tidak mengubah tampilan.
