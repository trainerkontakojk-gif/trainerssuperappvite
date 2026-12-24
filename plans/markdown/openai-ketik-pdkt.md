# KETIK dan PDKT bisa memakai OpenAI dengan hemat (tahap 3)

Lane D (biaya AI, kontrak kebijakan model). Disetujui Fajar 2026-12-24 ("mulai").

## Requirement

- Admin/trainer bisa memilih GPT 6 Luna (OpenAI) dan GPT 6.1 Terra untuk simulasi KETIK dan PDKT, review KETIK, dan penilaian PDKT, dengan kunci OpenAI langsung (satu saldo).
- Gemini tetap bawaan. Instruksi dan hasil untuk model Gemini dan SumoPod tidak berubah.
- Karakter konsumen, tingkat kesulitan, dan panjang email PDKT tidak dikurangi. Yang dihemat: instruksi berulang (cache), tingkat berpikir, dan kalimat berlebih di hasil penilaian.
- Penilaian PDKT bisa memakai model sendiri; tanpa pengaturan, tetap mengikuti model simulasi.
- Tidak ada migrasi: kolom `task` di `ai_model_policy` bebas, dan harga Luna/Terra (termasuk tarif cache) sudah ada sejak 20261219120000.

## Design

- Registry (`packages/types`): Luna dan Terra masuk `KETIK_PDKT_MODEL_IDS` dan punya `supportedThinkingLevels`. Kebijakan tugas KETIK/PDKT memakai daftar `modelIds` itu, sehingga GPT 5.4 Mini (yang akan dipaksa ke bawaan saat dipanggil) tidak ditawarkan. Tugas baru `pdkt_evaluation`.
- `openai.ts`: `reasoning.effort` dari thinking level (MINIMAL = `none`), `prompt_cache_options.mode = "explicit"` untuk keluarga GPT-5.6+ supaya permintaan sekali pakai tidak membayar tulis cache 1,25x, dan breakpoint di instruksi sistem hanya bila pemanggil meminta (`cacheSystemInstruction`). Token cache dicatat ke `cached_input_text_tokens`.
- Balasan KETIK: status waktu berubah tiap giliran, jadi untuk OpenAI dipindah dari tengah instruksi sistem ke pesan giliran. Isi teksnya sama.
- Review KETIK di OpenAI: skema JSON ketat (dikonversi dari skema Gemini) plus batas panjang. Penilaian PDKT di OpenAI: batas panjang, contoh balasan tetap utuh.

## Tasklist

- [x] RED: `apps/web/e2e/openai-ketik-pdkt-api.spec.ts` (tanpa backend) dan daftar model di dua spec landing
- [x] GREEN: registry, kebijakan, `openai.ts`, KETIK, PDKT, teks Monitoring
- [x] Docs, thermo-nuclear, typecheck, lint, build
- [ ] Setelah merge: Fajar mengisi `OPENAI_API_KEY`, lalu bandingkan Luna dan Terra dengan data nyata
