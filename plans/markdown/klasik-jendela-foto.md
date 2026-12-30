# Jendela foto KLASIK

## Requirement
Foto dan dokumen permohonan dibuka seperti di iDebKu: jendela melayang di dalam halaman, bukan dialog yang mengaburkan latar. Tujuh tombol dengan urutan iDebKu, tanpa tambahan: perbesar, perkecil, sebelumnya, layar penuh, berikutnya, kembalikan, putar. Mockup disetujui Fajar 2026-12-30.

## Design
Lane C. `DocumentWindows.tsx` memakai Dialog Base UI tanpa mode modal, supaya formulir di belakang tetap bisa dipakai dan pratinjau di Pengaturan (dialog di dalam dialog) tetap jalan.

- Jendela bisa digeser, ditarik dari delapan arah, dan dibuka beberapa sekaligus. Escape menutup jendela yang paling depan.
- Ukuran foto tidak mengikuti ukuran jendela. Zoom 50-400% lewat roda mouse, cubitan, tombol, atau `+`/`-`.
- Di bawah 640px jendela mengisi layar dan bersifat modal.
- PDF tetap dibuka di tab baru.

## Tasklist
- Uji RED, implementasi, uji desktop dan `@hp`, tinjau tangkapan layar, pemeriksaan web.
