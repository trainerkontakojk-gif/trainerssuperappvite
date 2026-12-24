# Pengaturan KETIK dan Telefun seragam dengan PDKT

Lane C. Permintaan Fajar 2026-12-24 setelah Pengaturan PDKT tiga tab di-merge: "seragamkan dengan setting telefun dan ketik". Pola yang dipakai adalah pola PDKT yang sudah disetujui (`pdkt-pengaturan-tiga-tab.md`), jadi tidak ada mockup baru.

## Requirement

- Tidak ada pengaturan baru. API, database, dan isi yang disimpan tidak berubah.
- KETIK empat tab: Skenario, Konsumen (karakter, nama dan identitas), Template, Sesi & AI.
- Telefun tiga tab: Skenario, Konsumen (karakter, suara, nama dan identitas), Sesi & AI.
- Nilai yang sedang dipakai tampil di bawah nama tab. Tinggi dialog tetap. Di HP nama tab tidak terpotong; hanya nilainya yang boleh terpotong.
- Menyimpan atau menghapus skenario, karakter, dan template dari editornya langsung tersimpan. Perubahan lain yang belum disimpan tidak ikut terkirim dan tidak hilang.
- Hapus hanya ada di dalam editor, dengan konfirmasi.
- "Pulihkan bawaan" langsung menyimpan di ketiga modul. Template pribadi KETIK tetap tersimpan.
- Skenario KETIK wajib punya kategori sebelum bisa disimpan (dulu diam-diam menjadi "Umum").

## Design

- `components/settings/`: rangka dialog (`SettingsDialog`), editor item (`SettingsItemEditor`), daftar skenario, karakter, identitas, durasi, tempo, dan model dipakai bersama. Tiap modul hanya mengisi teks, tab, dan bidang khususnya.
- `hooks/useSettingsDraft.ts`: satu draft dan satu status simpan (`ready`, `saving`, `failed`) untuk ketiga modul.
- Template standar KETIK punya penyimpanan sendiri dan tidak menulis pengaturan pribadi.

## Tasklist

- [x] E2E RED di susunan lama, termasuk `@hp`
- [x] Komponen dan hook bersama, PDKT dipindah ke sana
- [x] KETIK dan Telefun
- [x] Tangkapan layar laptop dan HP
- [x] Review thermo-nuclear, typecheck, lint, build
