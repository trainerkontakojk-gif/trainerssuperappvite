# Telefun — realisme percakapan konsumen

## Requirement

Hentikan pengiriman arahan nada sebagai giliran pengguna. Gemini 3.1 Flash tetap dapat dipilih dan hanya menerima mikrofon sebagai input percakapan setelah setup. Gemini 3.8 dan 4 tetap mendapat pemicu hold, diam, dan penutupan tanpa prosa. Pertahankan klip nonverbal, timer, pilihan suara, serta format skenario lama.

Prompt konsumen perlu menyesuaikan emosi dengan respons agen, mengungkap satu data identitas yang diminta per giliran, dan memakai fakta skenario secara konsisten. Kalimat pembuka spontan. Fakta yang absen tetap tidak diketahui.

## Design

- Lane C. Perubahan berada di browser Telefun dan memakai format Gemini Live yang sudah digunakan.
- Simpan panduan bicara di system instruction. Petakan pemicu runtime ke kode tetap. Pisahkan pemilihan klip lokal dari pengiriman kode. Pada Flash, hold dan timer lokal tetap berfungsi, sementara pemicu suara otomatis bergantung pada percakapan mikrofon.
- Perlakukan deskripsi dan skrip yang sudah ada sebagai lembar fakta konsumen. Tambahkan konteks sintetis pada deskripsi skenario bawaan melalui field yang sama. Data skenario hanya memberi fakta dan konteks, dengan identitas konfigurasi sebagai acuan.
- E2E browser memakai WebSocket dan API tiruan. Bukti mencakup pesan yang dikirim browser serta perilaku timer, bukan kualitas audio keluaran provider.

## Tasklist

- [x] Rekam RED untuk input runtime, isi prompt, dan perilaku Flash.
- [x] Perbaiki payload runtime, prompt, dan skenario bawaan.
- [x] Jalankan E2E prompt, silence, dan klip nonverbal, review, serta gate integrasi.

## Verifikasi

- RED terfokus keluar 1 dengan 5 kegagalan yang menunjukkan prosa kontrol masih terkirim, `clientContent` masih dipakai, dan arahan verifikasi serta fakta baru belum ada. GREEN terfokus keluar 0 dengan 5 lulus.
- Regresi prompt, jeda agen, dan klip nonverbal keluar 0 dengan 31 lulus. Setelah mengganti literal model dengan konstanta registry untuk memenuhi lint, ketiga tes payload diulang dan lulus.
- Typecheck, lint, build, dan diff check keluar 0. Warning lint ada di luar file yang diubah. Review memeriksa pemisahan klip lokal dari payload, pemetaan isyarat dari timer yang sama, dan kompatibilitas skenario tersimpan.
- Browser memakai WebSocket tiruan. Bukti ini mencakup payload, waktu isyarat, serta pemutaran klip di browser. Realisme suara dan pembacaan kode di Gemini belum diverifikasi.

```sh
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts e2e/telefun-agent-silence.spec.ts -g 'realisme runtime|F3 matriks marah|satu kode teguran' --reporter=line --workers=1 --output=/tmp/telefun-realism-red-results
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts e2e/telefun-agent-silence.spec.ts -g 'realisme runtime|F3 matriks marah|satu kode teguran' --reporter=line --workers=1 --output=/tmp/telefun-realism-green-focused
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts e2e/telefun-agent-silence.spec.ts e2e/telefun-nonverbal.spec.ts --reporter=line --workers=1 --output=/tmp/telefun-realism-green-results
pnpm --dir apps/web exec playwright test e2e/telefun-consumer-prompt.spec.ts -g 'realisme runtime' --reporter=line --workers=1 --output=/tmp/telefun-realism-model-results
pnpm typecheck --concurrency=1
pnpm lint --concurrency=1
pnpm build --concurrency=1
git diff --check
```
