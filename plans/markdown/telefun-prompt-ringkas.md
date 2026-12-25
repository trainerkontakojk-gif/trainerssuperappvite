# Uji banding prompt ringkas Telefun

Lane C.

## Requirement

Fajar membandingkan prompt konsumen yang ringkas dengan prompt lengkap pada skenario yang sama. Prompt lengkap tidak berubah dan tetap menjadi bawaan sampai Fajar memutuskan.

## Design

- `/telefun?prompt=ringkas` memilih `compactPromptBuilder.ts` untuk panggilan itu. Berlaku untuk admin dan trainer saja, tidak disimpan ke pengaturan.
- Saat panggilan dimulai muncul pemberitahuan, dan sesi disimpan dengan `persona_config.promptVariant = "ringkas"`.
- Aturan inti tetap: tidak memberi petunjuk, tetap konsumen, identitas dan fakta konsisten, aturan hold, kode kontrol aplikasi, dan pembersihan data skenario.
- Yang dibuang: pengulangan aturan dan contoh kalimat.

## Tasklist

- [x] RED dan GREEN `telefun-prompt-ringkas.spec.ts`
- [ ] Fajar membandingkan kedua versi
- [ ] Pilih satu versi, lalu hapus versi lain beserta tautan ujinya
