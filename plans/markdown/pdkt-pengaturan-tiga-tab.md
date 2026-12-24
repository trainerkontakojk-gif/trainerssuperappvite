# PDKT: Pengaturan tiga tab

Lane C. Mockup disetujui Fajar 2026-12-24: https://claude.ai/artifact/Hcr611Fxhz98cAzeciupcR

## Requirement

- Tidak ada pengaturan baru. Yang sudah ada disusun ulang supaya mudah ditemukan.
- Tiga tab: Skenario, Konsumen (karakter, gaya tulisan, nama dan identitas), AI & gambar. Nilai yang sedang dipakai tampil di bawah nama tab. Di HP ketiganya muat tanpa digeser.
- Tinggi dialog tetap saat pindah tab.
- Menyimpan atau menghapus skenario dan karakter dari editornya langsung tersimpan ke server. Perubahan lain yang belum disimpan tidak ikut terkirim dan tidak hilang.
- Nama, email, dan kota hanya tampil bila "Tentukan sendiri" dipilih.
- Dropdown memakai komponen design system (`ui/select`): panah punya jarak dari tepi, daftar terbuka menempel di kolomnya.
- Isi yang disimpan, API, dan database tidak berubah.

## Design

- `usePdktSettingsDraft`: satu objek draft menggantikan sembilan state terpisah. `persistItem(edit)` menerapkan satu perubahan ke pengaturan tersimpan terakhir, menyimpannya, lalu menerapkan perubahan yang sama ke draft.
- `PdktIdentityTab` dilebur ke `PdktConsumersTab`.
- `SettingsEditorShell`: kepala, isi, dan kaki yang sama untuk editor skenario dan editor karakter.
- `SettingsDropdown`: `ui/select` setinggi 44px untuk dialog pengaturan. `SelectContent` menerima `container` supaya daftar tidak tertutup ruang kerja PDKT (`z-[100]`).
- Mockup menaruh "Pulihkan bawaan" di menu titik tiga di pojok. Atas masukan Fajar ("dropdown jangan dipojok"), menu itu tidak dibuat; tombolnya tetap di kiri bawah.

## Tasklist

- [x] E2E RED untuk tiga tab, simpan sekali, identitas, dropdown, dan `@hp`
- [x] Draft hook, tab, dan editor
- [x] Tangkapan layar desktop, HP, tema gelap
- [x] Review thermo-nuclear, typecheck, lint, build
