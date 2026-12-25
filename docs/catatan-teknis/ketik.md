# KETIK: prompt dan pekerja telaah

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Batas panjang prompt

Kode: `apps/api/src/services/ketik/prompt-policy.ts`

KETIK_PROMPT_BUDGET: batas maksimum karakter untuk total prompt yang
akan dikirim ke model AI — mencakup system instruction, blok data skenario,
dan riwayat percakapan yang sudah diserialisasi.

Nilai 100.000 adalah application-level character policy (bukan perangkat-
atau token-specific, dan bukan jaminan terkait batas konteks provider mana
pun). Satu-satunya penjaminan adalah: total assembled prompt
(systemInstruction.length + buildKetikTurnPrompt(...).length) tidak akan
melampaui 100.000 karakter selama pesan terbaru (dalam serialisasi eksak
buildKetikTurnPrompt) masih muat dalam residual budget.

## Menghitung sisa ruang riwayat

Kode: `apps/api/src/services/ketik/prompt-policy.ts`

Menghitung budget yang tersedia untuk serialisasi riwayat chat saja,
setelah mengurangi overhead system instruction dan fixed turn prompt.

Fixed overhead diturunkan dari serialisasi `buildKetikTurnPrompt` aktual
dengan riwayat kosong — mencakup `scenarioTitle`, pembungkus JSON, XML
delimiter, dan instruksi penutup. Perubahan `scenarioTitle` atau jumlah
digit `omittedCount` langsung tercermin, sehingga penghitungan eksak.

@param providerSystemInstruction - System instruction yang sudah dipilih provider-aware.
@param scenarioTitle - Judul skenario (memengaruhi panjang JSON wrapper).
@param omittedCount - Jumlah pesan yang dihilangkan (nilai konservatif,
biasanya total panjang history saat kompaksi).

## Memadatkan riwayat chat

Kode: `apps/api/src/services/ketik/prompt-policy.ts`

Memadatkan riwayat chat dengan membuang pesan terlama secara utuh hingga
ukuran serialisasi JSON (termasuk anotasi lampiran) tidak melebihi budget
yang tersedia untuk riwayat (setelah dikurangi overhead system instruction
dan fixed turn prompt oleh computeAvailableHistoryBudget).

Aturan:

1. Pesan TERAKHIR (paling baru) selalu dipertahankan.
2. Pesan yang dipertahankan tetap dalam urutan kronologis asli.
3. Pemotongan dilakukan per-pesan utuh — tidak pernah memotong teks.
4. Input TIDAK pernah dimutasi.

@param budget - Budget karakter untuk serialisasi riwayat SAJA (bukan
total prompt). Default: KETIK_PROMPT_BUDGET (total prompt budget).
Caller harus memanggil
computeAvailableHistoryBudget() untuk mendapatkan nilai ini.

Injection detection dan timing tetap menggunakan history asli (tidak
terkompaksi), hanya serialisasi prompt yang dikompaksi.

## Lampiran yang lupa dikirim AI

Kode: `apps/api/src/services/ketik/prompt-policy.ts`

The model often forgets [SEND_IMAGE]. After generation, the backend adds at
most one unsent attachment when the agent asked for proof in this chat or the
consumer's reply tells what an attachment shows. Matching uses the attachment
descriptions, the only image content the backend knows. A reply that already
has three chats is left as it is: the tag never becomes a fourth chat and is
never glued onto a chat the consumer wrote.

## Prompt ringkas dan prompt lama

Kode: `apps/api/src/services/ketik/compact-prompt.ts` (bawaan) dan
`consumer-response.ts` (lama)

Sejak 26 Desember 2026 konsumen KETIK memakai prompt ringkas. Data skenario,
status waktu, gaya marah per sesi, dan pengiriman lampiran oleh backend sama di
kedua versi; yang berbeda hanya teks arahannya.

Untuk kembali ke prompt lama tanpa mengubah kode, isi `KETIK_PROMPT=lama` di
service API (Coolify) lalu restart service itu. Nilai kosong atau lainnya
berarti prompt ringkas. Berlaku untuk semua chat, termasuk yang sedang berjalan.

## Perpindahan status pekerja telaah

Kode: `apps/api/src/workers/ketik-review-worker-runtime.ts`

Transition table (R = running, S = stopping; matching claim uses identity):

```text
State/phase             Event                         Next / noop
idle                    start                         R/waiting
idle                    stop                          stopped/clean
R/*                     stop                          S/same work, snapshot claim, clean
S/*, stopped, faulted   stop                          noop
R/waiting|timed_out     claim                         R/claiming
R|S/claiming            claimed                       same status/processing
R|S/processing          release (matching claim)      same status/releasing
R|S/releasing           release_finished|failed (same) same status/waiting
R|S/releasing           release_timed_out (same)      same status/release_timed_out;
                                                      S defers iff claim === claimAtStop
R|S/claiming|processing  cycle_finished                same status/waiting
R|S/waiting|timed_out    cycle_finished                noop (preserve timeout)
any except faulted      loop_stopped                  stopped (preserve stop outcome)
faulted                 loop_stopped                  noop
any except faulted      fault                         faulted
faulted                 fault                         noop
```

Every other state/event or mismatched claim is illegal (throws).

The claimed event carries the processing abort controller; the release
event carries its promise, so releasing cannot exist without it.
Repeated release attempts join in releaseWithin, never dispatch twice. A late
RPC after timeout cannot dispatch another completion (Promise.race settled).
Cycle cleanup joins any shutdown release before cycle_finished/loop_stopped,
including when provider completion races it. Thus releasing/cycle_finished
and completion for a no-longer-active claim are bugs, not stale-event noops.
