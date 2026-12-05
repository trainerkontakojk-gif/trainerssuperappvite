# Konteks Hardcomplain setelah hold lama

## Requirement

Saat konsumen Hardcomplain menggunakan Gemini 4 Live, respons setelah hold
lama boleh terdengar lebih tegas dan menagih hasil. Instruksi sistem yang
diperbarui harus mempertahankan peran, identitas, aturan, dan fakta awal.

## Design

- Lane C. Browser memberi tanda Hardcomplain pada konfigurasi internal.
  Broker memakai cue akhir hold yang tersedia dan membuat frame Gemini
  `contextUpdate` dari instruksi awal yang sudah divalidasi.
- Pada cue hold lama pertama saat koneksi provider siap, kirim instruksi
  lengkap sebelum meneruskan cue. Arahan tambahan berlaku hanya pada respons
  atas cue hold lama, termasuk hold lama berikutnya di koneksi yang sama.
  Cue yang masuk saat provider menyambung menunggu di antrean yang sama.
- Broker membangun update hanya untuk model dan konfigurasi yang cocok.
  Klien tidak dapat meneruskan frame `contextUpdate` miliknya.
- Sumber protokol: [Gemini Live session management](https://aistudio.google.com/docs/live-api/session-management#context-updates).

## Tasklist

- [x] Buktikan RED pada konfigurasi browser dan pesan broker ke stub Gemini.
- [x] Terapkan penanda sesi dan pembaruan instruksi di broker.
- [x] Jalankan regresi, review, dan pemeriksaan integrasi.

## Verifikasi

- RED broker keluar 1 dengan satu kegagalan karena frame update belum dikirim.
  Dua kasus pembanding lulus. RED browser keluar 1 karena tanda Hardcomplain
  belum dikirim pada konfigurasi Gemini 4 Live.
- GREEN broker 6/6 dan browser 6/6, keduanya keluar 0. Stub Gemini menangkap
  satu pembaruan dengan prompt lengkap sebelum cue hold lama, satu setup per
  sesi, dan cue yang tetap diteruskan pada hold berikutnya. Audio provider
  langsung belum diukur.
- Review menelusuri opt-in browser, konfigurasi tervalidasi, antrean setelah
  setup, dan pembatasan satu update per koneksi. Typecheck, lint, build,
  dan diff check keluar 0. Lint mencatat 83 warning dan nol error.

```sh
pnpm --dir apps/web exec playwright test e2e/telefun-live-transcript-fidelity-api.spec.ts --config=playwright.api.config.ts --project telefun-live-transcript-fidelity-stub -g 'Hardcomplain context after hold' --reporter=line --workers=1 --output=/tmp/telefun-context-api-red-results
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts -g 'realisme runtime gemini-4-live' --reporter=line --workers=1 --output=/tmp/telefun-context-web-red-results
pnpm --dir apps/web exec playwright test e2e/telefun-live-transcript-fidelity-api.spec.ts --config=playwright.api.config.ts --project telefun-live-transcript-fidelity-stub --reporter=line --workers=1 --output=/tmp/telefun-context-api-green-results
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts -g 'realisme runtime|tipe ramah tidak menerima|F3 matriks marah|Gemini 4 Live menerima arahan' --reporter=line --workers=1 --output=/tmp/telefun-context-web-green-results
pnpm typecheck --concurrency=1
pnpm lint --concurrency=1
pnpm build --concurrency=1
git diff --check
```
