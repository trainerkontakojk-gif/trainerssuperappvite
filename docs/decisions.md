# Catatan keputusan

Satu baris per keputusan, terbaru di atas: tanggal, keputusannya, siapa yang memutuskan, dan alasan singkat. Untuk desain teknis yang panjang, pakai file di `docs/adr/`. Aturan yang dihapus dari `AGENTS.md` saat ditinjau juga dicatat di sini.

- 2026-12-20: Halaman yang datanya sudah dimuat di sesi ini (SIDAK, TNA, admin) langsung menampilkan data terakhir saat dibuka lagi, lalu diperbarui di belakang; data itu hanya di memori tab, per akun, paling lama 10 menit, dan dibuang saat logout. Penjaga halaman memakai profil yang dibaca kurang dari 60 detik lalu, sama dengan aturan 60 detik di API. Kode halaman diunduh saat tautan menu di-hover atau disentuh. Bagian dari rencana percepatan, langkah 3 dan 4 (`plans/markdown/pindah-halaman-cepat.md`). (Fajar)
- 2026-12-19: Peringatan advisor Supabase "Leaked password protection" nonaktif diterima, karena fitur itu hanya ada di paket Supabase berbayar. Tidak dilaporkan lagi saat cek keamanan kecuali paket berubah (`docs/architecture.md`, "Peringatan advisor keamanan yang sudah diterima"). (Fajar)
- 2026-12-19: Peringatan advisor Supabase "fungsi `SECURITY DEFINER` bisa dijalankan `anon`/`authenticated`" (61 dan 65 fungsi) diterima: 57 dari 61 memeriksa pemanggil di dalam body, 2 trigger, dan 2 wrapper PDKT meneruskan ke fungsi yang memeriksa `auth.uid()`. Tidak dilaporkan lagi saat cek keamanan kecuali jumlahnya berubah atau ada fungsi baru tanpa cek pemanggil (`scripts/sql/check-exposed-security-definer.sql`). (Fajar)
- 2026-12-19: Alamat foto peserta yang masih memakai proyek Supabase lama (`kkeiiwyyefaofljippnj`) dibaca sebagai file di bucket privat `profiler-foto` proyek sekarang dan selalu diberi link sementara; data di prod tidak diubah. (Fajar)
- 2026-12-19: OpenAI GPT-Live 1.2 ditambahkan ke pilihan model Telefun, di samping GPT-Live 1.1. (Fajar)
- 2026-12-19: Gemini Helium menggantikan Gemini 4 Hydrogen sebagai pilihan model, dan model OpenAI langsung memakai GPT 6 Luna dan GPT 6.1 Terra (terbaru) menggantikan GPT 5.6 Luna. Helium belum ditawarkan untuk Penilaian Telefun sampai input audionya dicek. (Fajar)
- 2026-12-19: Agen bekerja lewat branch dan PR, tidak pernah push langsung ke `main`; Fajar yang merge. Alasannya, push ke `main` langsung men-deploy prod lewat Coolify. (Fajar)
- 2026-12-19: Setiap aturan di `AGENTS.md` punya tanggal dibuat, alasan, dan tanggal tinjau sekitar enam bulan kemudian. CI memberi peringatan bila tanggal tinjau lewat; tes yang di-skip wajib punya tanggal `skip-until` dan CI gagal bila tanggalnya lewat. (Fajar)
- 2026-12-19: Perubahan tampilan wajib punya minimal satu tes bertanda `@hp` yang jalan di ukuran HP (project `hp`). (Fajar)
- 2026-12-19: Istilah QA dan SIDAK dicatat di `docs/glossary-qa.md`. (Fajar)
- 2026-12-05: Telefun maksimal 4 orang per sesi atau per hari. (Fajar)
