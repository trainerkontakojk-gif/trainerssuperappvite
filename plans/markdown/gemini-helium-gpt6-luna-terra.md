# Ganti Hydrogen ke Gemini Helium, OpenAI ke GPT 6 Luna dan GPT 6.1 Terra

Lane D (AI billing, migration). Diminta Fajar 2026-12-19: "Ganti model hydrogen ke helium dari Gemini. Dan dari openai gpt luna terbaru dan terra terbaru".

## Requirement

- Sumber resmi, dicek 2026-12-19:
  - https://aistudio.google.com/docs/pricing#gemini-helium: model code `gemini-helium` (tanpa "4-"), Standard paid input 1,50, output (termasuk thinking) 7,50, cached input 0,075 USD per 1 jt token (sama dengan Hydrogen), implicit caching saja, "five configurable thinking levels", 1M context. Halaman tidak menyebut Hydrogen dihentikan. Halaman model Helium gagal dibuka, jadi status preview/stabil dan input audio belum terverifikasi.
  - https://developers.openai.com/api/docs/changelog.md dan https://developers.openai.com/api/docs/pricing.md: Luna terbaru `gpt-6-luna` (22 Sep 2026), Terra terbaru `gpt-6.1-terra` (26 Okt 2026). Standard short context (<= 272K input): `gpt-6-luna` 0,10 / cached 0,01 / output 0,50; `gpt-6.1-terra` 1,00 / 0,05 / 5,00. Di atas 272K token input berlaku tarif Long (2x input). Tidak ada Luna atau Terra yang lebih baru di halaman harga.
- Prod (dibaca 2026-12-19): tidak ada kebijakan Monitoring → Model yang memakai Hydrogen atau GPT 5.6 Luna (`default_text` dan `sidak_forecast` memakai DeepSeek). Hydrogen terakhir dipakai 4 Des 2026.
- Penerimaan: Helium menggantikan Hydrogen di pilihan KETIK/PDKT dan tugas teks; pilihan OpenAI langsung (hanya tugas `sidak_forecast`) berisi GPT 6 Luna (OpenAI), GPT 6.1 Terra, GPT 5.4 Mini; permintaan ke OpenAI membawa nama model vendor yang benar.

- Tambahan Fajar 2026-12-19 ("tambahkan juga gpt 1.2 live"): OpenAI GPT-Live 1.2 (`gpt-live-1.2`, changelog 18 Des 2026) sebagai model Telefun relay, di samping 1.1. Protokol `/v1/live/sessions` sama; harga audio sama $0,05 per menit aktif (video $0,07 tidak dipakai Telefun).

## Design

- `gemini-helium` di `TEXT_MODELS` dan `KETIK_PDKT_MODEL_IDS`; Hydrogen tetap di `TEXT_MODELS` sebagai metadata riwayat. `coerceKetikPdktModelId` memindahkan pilihan tersimpan Hydrogen ke Helium. Helium tanpa `supportsAudioInput` sampai ada panggilan audio nyata, jadi Penilaian Telefun belum menawarkannya; spec Telefun yang memakai Hydrogen sebagai model penilai pindah ke Neon.
- `gpt-6-luna` sudah dipakai SumoPod sebagai id registry, jadi entri OpenAI langsung memakai id `openai-gpt-6-luna` dengan `providerModelId: "gpt-6-luna"` (pola sama dengan relay Telefun). `getProviderModelId` di `apps/api/src/lib/ai-models.ts` dipakai `openai.ts`; harga, kebijakan, dan log tetap memakai id registry.
- Migration `20261219120000_add_helium_gpt6_luna_terra_pricing.sql` (add only, dengan rollback) menambah harga tiga model. Penerapan ke prod butuh OK Fajar.

- GPT-Live 1.2: entri `relayLiveModel` baru `openai-gpt-live-1.2` dengan `providerModelId: "gpt-live-1.2"`, protokol `gpt-live`; tarif per menit yang sudah ada berlaku lewat `isGptLiveModel`.

## Tasklist

- [x] RED: `sidak-forecast-refresh-all-api.spec.ts` (CI `sidak-forecast-refresh-all-stub`) gagal: kebijakan `openai-gpt-6-luna` belum dikenal, lalu OpenAI menerima id registry `openai-gpt-6-luna`, bukan nama vendor `gpt-6-luna`.
- [x] GREEN: registry, `getProviderModelId`, harga cadangan nol di `ai-usage.ts`, migration + rollback.
- [x] Spec yang menyebut Hydrogen sebagai pilihan aktif diperbarui. Spec real-backend lokal (`monitoring-models-api-*`, `telefun-annotations`, `telefun-scoring`, `telefun-hydrogen-audio`) dan spec browser (`ketik-flow-landing`, `pdkt-flow-landing`, `monitoring-models*`) tidak bisa dijalankan di sesi cloud; CI menjalankan `monitoring-models-real-backend`.
- [x] GPT-Live 1.2: `telefun-relay-providers-api.spec.ts` (CI `telefun-relay-providers-stub`) RED (model 1.2 belum dikenal) lalu GREEN; urutan pilihan di `telefun-flow-landing.spec.ts` diperbarui (tidak bisa dijalankan di sesi cloud).
- [x] Root `pnpm typecheck`, `pnpm lint`; semua project API tanpa backend di CI lulus lokal.
- [ ] Setelah merge, dengan OK Fajar: terapkan migration harga ke prod.
- [ ] Satu panggilan nyata Helium (KETIK atau Prediksi SIDAK) dan satu GPT 6 Luna/Terra lewat Prediksi SIDAK; satu rekaman Telefun ke Helium sebelum `supportsAudioInput` dinyalakan.
