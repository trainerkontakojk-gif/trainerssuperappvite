# Penilaian Telefun bisa memakai GPT 6.3 Astra (tahap 4)

Lane D (biaya AI, kontrak penilaian, migration harga). Diminta Fajar 2026-12-24 ("merge dulu baru lanjutkan pekerjaan").

## Requirement

- Admin/trainer bisa memilih GPT 6.3 Astra untuk "Penilaian Telefun" (skor dan anotasi) di Monitoring, dan model OpenAI untuk "Coaching Telefun". Gemini tetap bawaan dan alurnya tidak berubah.
- Bentuk hasil Telaah sama untuk kedua jalur: 5 indikator, highlights, strengths, catatan isi.
- Hemat: rekaman didengar satu kali tanpa jeda sunyi, Astra hanya memberi skor singkat, dan Terra menulis penjelasannya.
- Tidak ada fallback diam-diam ke Gemini. Kegagalan memakai jalur gagal/ulang yang sudah ada.

## Design

- `telefun-ffmpeg.ts` `extractSpeech`: mengukur lama bicara (durasi dikurangi jeda sunyi minimal 0,6 detik) dan membuat MP3 tanpa jeda itu. Ambang sunyi dihitung dari kebisingan latar dan keras suara rekaman itu sendiri, supaya mikrofon pelan dan ruangan berisik tetap terukur wajar. Bicara kurang dari 5 detik ditolak sebelum ada biaya AI.
- `telefun-scoring-openai.ts`: Astra menerima MP3 dan memberi skor intonasi, artikulasi, nada emosional, bukti singkat, dan kata pengisi yang terdengar. Teks agen diambil dari transkrip panggilan; hanya bila kosong Astra juga menulis transkrip. Terra menulis verdict, feedback, highlights, strengths, dan catatan isi dari hasil Astra.
- WPM = jumlah kata transkrip dibagi lama bicara terukur. Skor kecepatan dan kata pengisi tetap dibatasi `applyTelefunSpeechMetrics`.
- `telefun-scoring-gemini.ts`: alur Gemini dipindah utuh dari `telefun-analysis.ts`; bagian akhir (hold, normalisasi, simpan) dipakai bersama.
- Anotasi: rekaman utuh (jeda tidak dibuang karena butuh waktu kejadian) dikirim ke Astra sebagai MP3.
- Migration harga Astra (hanya tambah baris). Selama belum diterapkan ke prod, Astra tidak bisa dipilih (`MODEL_NO_PRICING`), jadi kode aman dirilis lebih dulu.

## Tasklist

- [x] RED: `apps/web/e2e/telefun-astra-scoring-api.spec.ts` (tanpa backend, ffmpeg asli)
- [x] GREEN: registry, `openai.ts` (audio), ffmpeg, jalur OpenAI, anotasi
- [x] Migration dan rollback harga
- [x] Docs, thermo-nuclear, typecheck, lint, build
- [ ] Setelah merge: Fajar menyetujui migration di prod dan mengisi saldo OpenAI, lalu bandingkan Astra dan Gemini pada rekaman nyata
