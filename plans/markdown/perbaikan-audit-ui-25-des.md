# Perbaikan audit UI 25 Des 2026

Lane C (perbaikan perilaku kecil di beberapa modul). Fajar meminta kesepuluh temuan audit impeccable atas PR #236 sampai #253 dikerjakan dalam satu PR.

## Requirement

1. Unggah gambar skenario KETIK bisa difokus dengan keyboard dan fokusnya terlihat.
2. Dialog status kepegawaian: tombol 44px, pesan galat berwarna galat.
3. Ruang nonton PDKT di bawah 1024px dengan tiga panel atau lebih: tiap panel minimal 340px, area panel bergulir.
4. Isian teks 16px di perangkat sentuh.
5. `min-h-11` yang ditambahkan di 7 tempat menjadi `min-h-[44px]`.
6. Lepas penugasan dikonfirmasi dulu, dengan jumlah peserta yang terdampak.
7. Prioritas agen: saat tabel bertumpuk (< 640px), seluruh baris membuka detail agen.
8. Skor Ranking memakai koma desimal; jam chat memakai format Indonesia.
9. Angka target di teks TNA berasal dari `SIDAK_QA_TARGET`, konstanta yang juga dipakai API.
10. Menyimpan status kepegawaian memuat ulang data folder, bukan seluruh halaman.

## Design

- Isian 16px ditaruh di `ui/input.tsx` dan `ui/textarea.tsx`; isian mentah di form yang disebut audit diberi kelas yang sama.
- Muat ulang status: `onReload` dari `routes/profiler/index.tsx`, yang juga mengosongkan data API tersimpan karena resign memengaruhi SIDAK. Reducer mendapat transisi `saved`.
- Tanpa perubahan API, skema, atau hak akses.

## Tasklist

- [x] RED di enam spec hermetic yang sudah ada
- [x] GREEN
- [x] `thermo-nuclear`, typecheck, lint, build, screenshot laptop dan HP
