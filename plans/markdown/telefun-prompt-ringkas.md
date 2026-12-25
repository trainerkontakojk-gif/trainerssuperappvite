# Prompt ringkas Telefun

Lane C.

Bagian Requirement dan Design di bawah adalah tahap uji banding (PR #261).

## Requirement

Fajar membandingkan prompt konsumen yang ringkas dengan prompt lengkap pada skenario yang sama. Prompt lengkap tidak berubah dan tetap menjadi bawaan sampai Fajar memutuskan.

## Design

- `/telefun?prompt=ringkas` memilih `compactPromptBuilder.ts` untuk panggilan itu. Berlaku untuk admin dan trainer saja, tidak disimpan ke pengaturan.
- Saat panggilan dimulai muncul pemberitahuan, dan sesi disimpan dengan `persona_config.promptVariant = "ringkas"`.
- Aturan inti tetap: tidak memberi petunjuk, tetap konsumen, identitas dan fakta konsisten, aturan hold, kode kontrol aplikasi, dan pembersihan data skenario.
- Yang dibuang: pengulangan aturan dan contoh kalimat.

## Tasklist

- [x] RED dan GREEN `telefun-prompt-ringkas.spec.ts`
- [x] Fajar melewati uji banding (26 Desember 2026): prompt ringkas menjadi bawaan, prompt lama lewat `/telefun?prompt=lama`
- [x] KETIK ikut memakai prompt ringkas (`compact-prompt.ts`), prompt lama lewat `KETIK_PROMPT=lama`; PDKT tidak berubah
- [ ] Setelah prompt ringkas terbukti, hapus prompt lama Telefun dan KETIK beserta tautan dan env-nya
