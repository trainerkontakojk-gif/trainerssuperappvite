# Gemini 4: matikan tulis cache sebelum 12 Januari 2027

Lane D (AI billing).

## Requirement

- Google AI Studio (email 11 Des 2026, halaman docs caching): mulai 2027-01-12 penulisan cache Gemini 4 ditagih 1,25x harga input; baca cache tetap 0,05x; tulis cache bisa dimatikan per permintaan dengan `cacheControl.mode = "OFF"` (generateContent). Gemini 3 dan lebih lama tidak berubah. Ambang cache Gemini 4: 4.096 token input.
- Bukti prod (`ai_usage_logs`, 30 hari s.d. 11 Des 2026): 0 token cache terbaca di semua panggilan Gemini, walau `gemini.ts` mencatat `cachedContentTokenCount` bila ada. Panggilan Gemini 4 GenerateContent dengan input >= 4.096 token: ~645 rb token Hydrogen dan ~139 rb token Neon, jadi tanpa perubahan biaya bertambah sekitar Rp6,4 rb per 30 hari (sekitar +5% dari ~Rp118 rb biaya Gemini 4 non-live), dan Monitoring akan mencatat biaya di bawah tagihan sebenarnya.
- Penerimaan: setiap permintaan GenerateContent ke Gemini 4 Neon/Hydrogen membawa `cacheControl: { mode: "OFF" }`; model Gemini lain tidak membawa field ini; jalur proxy Gemini tetap dipakai.

## Design

- Flag `disableCacheWrites` di `AiModelInfo` (registry model satu sumber), diset di Gemini 4 Neon dan Hydrogen; helper `disablesGeminiCacheWrites` di `apps/api/src/lib/ai-models.ts`.
- `@google/genai` 2.30 belum punya `config.cacheControl` (baru ada di 3.x), jadi field dikirim lewat `config.httpOptions.extraBody`. `httpOptions` per permintaan digabung dengan opsi client, sehingga `fetch` proxy tetap dipakai.
- Tidak diubah: Telefun Live (`apps/telefun`, websocket; konteks berulang tiap giliran, cache justru bisa menghemat dan docs belum menyebut Live API); KETIK chat tetap tanpa cache karena prefiks stabil system prompt di bawah 4.096 token (instruksi batas waktu berubah tiap giliran). Menata ulang prompt KETIK agar ter-cache adalah pekerjaan terpisah.

## Tasklist

- [x] RED: `apps/web/e2e/gemini-cache-writes-api.spec.ts` (project `gemini-cache-writes-stub`, masuk daftar CI) gagal karena `cacheControl` tidak ada.
- [x] GREEN: flag registry + `geminiCacheWriteOptions` di `gemini.ts`.
- [x] Spec terkait: `gemini-failure-usage-stub`, `gemini-egress-proxy`.
- [x] Root `pnpm typecheck`, `pnpm lint`, `pnpm build`.
- [ ] Setelah deploy (butuh OK Fajar): satu panggilan KETIK/Telaah dengan Gemini 4 sukses di prod.
