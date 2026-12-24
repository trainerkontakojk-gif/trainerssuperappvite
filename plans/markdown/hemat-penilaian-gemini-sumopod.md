# Penilaian lewat Gemini dan SumoPod dibuat hemat

Lane D (biaya AI, kontrak penilaian). Diminta Fajar 2026-12-24 ("Iya untuk backup plan gemini. Jadi kerjakan.").

## Requirement

- Penilaian Telefun, review KETIK, dan penilaian PDKT lebih murah di Gemini dan SumoPod, dengan bentuk hasil yang sama.
- Fajar menerima akibatnya: transkrip Telefun diambil dari panggilan, jadi salah dengar tidak dikoreksi lagi.
- Di luar lingkup: biaya panggilan Telefun Live, balasan chat KETIK, forecast SIDAK, anotasi Telefun.

## Design

- Satu alur Telefun untuk semua provider (`telefun-scoring.ts`): ukur bicara dan buang jeda dengan FFmpeg, satu panggilan mendengar (skor dan bukti singkat), satu panggilan teks menulis penjelasan. Hanya pengirim permintaannya yang berbeda per provider. Alur Gemini lama (dua kali kirim rekaman utuh, prompt panjang, penggabungan transkrip) dihapus.
- Untuk Gemini, kedua panggilan memakai model yang dipilih; harga teksnya sama sehingga model kedua tidak menghemat.
- Transkrip panggilan cukup lengkap untuk WPM: pada 19 sesi prod, median jumlah katanya 94-99% dari transkrip rekaman.
- `reviewTranscript` lama tetap dibaca; hasil baru `null`.
- Tingkat berpikir yang tidak diatur dikirim `LOW`. Scope `telefun_transcription` dihapus dari kode; constraint database tidak diubah, jadi tanpa migrasi.
- KETIK dan PDKT: instruksi batas panjang yang tadinya khusus OpenAI kini berlaku untuk semua model.

## Tasklist

- [x] RED lalu GREEN: `telefun-astra-scoring-api.spec.ts` (Gemini 3.8 Flash dan Gemini 4 Neon) dan `openai-ketik-pdkt-api.spec.ts` (Gemini dan SumoPod)
- [x] Sesuaikan spec bahasa, coaching, dan spec backend sungguhan
- [x] Docs, thermo-nuclear, typecheck, lint, build
- [ ] Setelah rilis: bandingkan biaya dan mutu Telaah pada beberapa rekaman nyata
