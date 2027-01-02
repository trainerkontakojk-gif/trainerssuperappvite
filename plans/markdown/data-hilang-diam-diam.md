# Data hilang diam-diam di KTP dan pengaturan Telefun

Lane C. Sumber: Fajar minta dua dugaan bug dicek (2 Jan 2027), lalu menyetujui PR untuk ketiga perbaikannya.

## Requirement

- Kontak darurat yang diisi saat tambah peserta KTP ikut tersimpan, sama seperti di ubah dan impor.
- Simpan pengaturan Telefun tidak pernah menghapus pengaturan KETIK dan PDKT: bacaan gagal berarti simpan ditolak, dan simpanan yang masuk bersamaan berarti konflik (409).
- Pengaturan Telefun yang gagal dimuat tidak diganti bawaan diam-diam. Pengguna melihat pesannya, bisa memuat ulang, dan tidak bisa menyunting sebelum berhasil.

## Design

- `apps/api/src/routes/profiler.ts`: tiga kolom kontak darurat masuk skema `POST /peserta`. Layanan dan tabelnya sudah mendukung.
- `apps/api/src/routes/telefun/settings.ts`: tulis lewat `guardedUserSettingsWrite`, seperti KETIK dan PDKT sejak 29 Juli 2026.
- `apps/web/src/routes/telefun/index.tsx`: satu status `loading | ready | error` menggantikan `settingsLoading`, dengan pesan dan tombol muat ulang seperti KETIK. Mulai simulasi tetap bisa, karena ia membaca ulang pengaturan sendiri dan berhenti bila gagal.

## Tasklist

- [x] RED: `profiler-import-api.spec.ts`, `telefun-default-model-api.spec.ts`, `telefun-pengaturan-gagal-dimuat.spec.ts` (`@hp`).
- [x] GREEN: tiga perbaikan di atas.
- [ ] CI hijau di PR.
- [ ] Merge oleh Fajar.
