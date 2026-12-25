# Pesan gagal di Log Aktivitas

Lane B. Lanjutan PR #259.

## Requirement

Kegagalan memuat tidak boleh terlihat seperti log yang kosong.

## Design

- Belum ada data: `StatePanel` galat berisi pesan server dan satu tombol Coba lagi.
- Log lama masih tampil: tabel tetap ada, `InlineAlert` di atasnya dengan Coba lagi.
- Sebelum jawaban pertama datang, yang tampil selalu kerangka muat.

## Tasklist

- [x] RED dan GREEN
- [x] typecheck, lint, build, screenshot
