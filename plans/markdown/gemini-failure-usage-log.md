# Catat kegagalan Gemini di `ai_usage_logs`

Lane D (AI billing log). Asal: audit skalabilitas API 2026-12-10, langkah 3.

## Requirement

- Setiap panggilan `generateGeminiContent` yang punya `usageContext` dan `userId` lalu gagal (kunci tidak ada, error HTTP Gemini seperti 429, error jaringan, timeout, dibatalkan) menulis satu baris `ai_usage_logs` dengan `status` `failed` atau `timeout`, token 0, biaya 0, dan `error_message` singkat yang aman.
- Sama dengan perilaku OpenAI dan SumoPod yang sudah ada (`apps/api/src/lib/openai.ts`, `sumopod.ts`).
- Pesan error tidak memuat kunci API, kredensial proxy, atau isi prompt: hanya kategori plus kode HTTP.
- Jalur sukses tidak berubah (satu baris `success` dengan token).
- Respons ke pengguna tidak berubah.

## Design

- `gemini.ts`: `requestId` dibuat sekali per panggilan; di `catch`, `logAiUsage` dipanggil dengan status `timeout` (batas waktu/dibatalkan) atau `failed`, pesan dari fungsi baru `describeGeminiFailure` (429 → "Kuota atau batas Gemini habis (HTTP 429).", HTTP lain → "Gemini menolak permintaan (HTTP n).", timeout, dibatalkan, kunci kosong, selain itu "Gagal menghubungi Gemini.").
- `logAiUsage` sudah menolkan token/biaya untuk status gagal dan menelan error penulisan log.
- Tidak ada perubahan skema: kolom `status` dan `error_message` sudah ada (migrasi 012).

## Tasklist

1. RED: E2E baru `apps/web/e2e/gemini-failure-usage-api.spec.ts` (rute PDKT asli, Supabase stub loopback, Gemini dijawab di proses tes) — 429, error jaringan, sukses.
2. GREEN: ubah `apps/api/src/lib/gemini.ts`.
3. Sesuaikan fixture `gemini-egress-proxy-api.spec.ts` yang kini juga melihat penulisan log.
4. Daftarkan project baru di `playwright.api.config.ts` dan CI.
5. Gate: lint, typecheck, build, project API no-backend.
