# Telefun

> **Runtime status:** Telefun is Gemini Live only. The default selectable model
> is `gemini-3.8-live`. Select Gemini 4 Live (preview) or Gemini 3.1
> Flash Live under **Pengaturan → Sesi & AI → Model AI**.
> `gemini-3.0-flash-live-preview` was shut down by Google
> (setup closes with `1008 not found`); it is readonly history in
> `TELEFUN_RETIRED_GEMINI_LIVE_MODELS`, and a saved 3.0 choice falls back to
> 3.8 with the "legacy model" warning.
> GPT/OpenAI Realtime is permanently retired for Telefun and no configuration,
> cohort, cached browser bundle, or request can start it.

Telefun is a voice-simulation module for `admin` and `trainer`. It uses a React
browser client, the Hono API for settings/history/recordings, and the Telefun
WebSocket service for Gemini Live.

## Active runtime

```text
Browser LiveSession
  → authenticated WebSocket /ws
  → GeminiLiveAdapter
  → Gemini Live

Browser settings/history/recordings
  → API /api/v1/telefun
  → Supabase (akses per pemilik dan pembacaan lintas akun khusus Admin/Trainer)
```

- `LiveSession`, `PhoneInterface`, and `createTelefunTransport()` use Gemini
  only. A persisted OpenAI model or transport is normalized to the default
  Gemini model before a new browser session starts.
- The active protocol barrel exports only Gemini/common protocol helpers. The
  retired WebRTC capability compatibility value is static and unavailable; the
  browser does not fetch it during startup.
- `GET /api/v1/ai/models?module=telefun` returns the three active Gemini Live
  models, with `gemini-3.8-live` first as the default. Historical GPT realtime
  IDs are not selectable or valid for a new configure frame.
- Empty/new settings and unknown persisted selections fall back to
  `gemini-3.8-live`. Saved Gemini 4 Live and 3.1 selections are retained.
- Gemini 4 Live uses the existing v1beta WebSocket, preset voice catalog,
  and fast thinking by default. The
  [pricing migration](../supabase/migrations/20261203234658_add_gemini_4_live_telefun_pricing.sql)
  adds its standard text and audio rates to Monitoring.
  [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-4-live).
- In **Monitoring → Model → Thinking level per use case**, edit **Simulasi
  suara Telefun** to set the level for new Gemini 4 Live calls. **Bawaan model**
  uses the provider default, and **Minimal** sets the fast mode explicitly.
  **Low**, **Medium** and **High** enable background reasoning. The proxy
  waits for Gemini's interaction to return to idle before signaling a
  completed turn to the browser. Reported thinking tokens count as text output.
  The [scope migration](../supabase/migrations/20261204000021_add_telefun_live_thinking_scope.sql)
  enables saving and auditing this policy.
- `telefun_session_configure` accepts only a Gemini Live model, Gemini voice,
  and its canonical sample rate. Historical GPT input is rejected before an
  adapter is constructed.
- Settings and session writes reject historical GPT realtime IDs and
  `openai-audio`/`openai-webrtc` transports with
  `400 TELEFUN_OPENAI_DISABLED`. Reads normalize a persisted retired selection
  to Gemini without writing the row back.

## Voice catalog

Telefun exposes 29 of Google's 30 classic Gemini Live/TTS voices through the
shared voice registry. The approved gender mapping used by the identity picker is:

- **Female:** `Zephyr`, `Kore`, `Leda`, `Aoede`, `Callirrhoe`, `Autonoe`,
  `Despina`, `Erinome`, `Laomedeia`, `Achernar`, `Gacrux`, `Vindemiatrix`,
  `Sulafat`
- **Male:** `Puck`, `Charon`, `Fenrir`, `Orus`, `Enceladus`, `Iapetus`,
  `Umbriel`, `Algieba`, `Algenib`, `Rasalgethi`, `Schedar`, `Alnilam`,
  `Achird`, `Zubenelgenubi`, `Sadachbia`, `Sadaltager`

`Kore` remains the default voice. `Pulcherrima` is omitted from the gender
picker because the Gemini voice catalog reports it as neutral. Google does not
publish a first-party gender field for the full catalog.

## Ekspresi konsumen

Tipe `marah` mendapat arahan vokal setelah kontrak peran. Konsumen membuka
dengan suara tegang dan tekanan pada kata penting. Pilihan gaya mengikuti
keluhan, dari sinis tertahan, mendesak, hingga lelah dan kesal. Pengakuan
spesifik memperlambat tempo dan memberi ruang untuk mendengar. Langkah
konkret dan kepastian tindak lanjut meredakan emosi, sedangkan jawaban
mengambang atau meremehkan dapat menaikkannya kembali. Setelah hold lama,
konsumen boleh menyampaikan keberatan singkat. Setelah pamit, konsumen
menutup singkat.

Broker memakai ambang hening VAD 750 ms untuk sesi Gemini 4 Live bertipe
`marah` dan 950 ms untuk sesi lainnya. Ambang ini menentukan berapa lama VAD
menunggu dalam hening sebelum menetapkan akhir ucapan agen. Sensitivitas awal
dan akhir ucapan sama pada kedua profil.

Saat verifikasi, konsumen mengucapkan satu data yang diminta secara utuh per
giliran. Domisili provinsi dapat dirinci setelah agen menanyakan kota atau
kabupaten. Deskripsi dan skrip skenario menjadi lembar fakta konsumen. Simpan
nominal, tanggal, lembaga, dan kronologi yang diketahui di deskripsi skenario.
Konsumen memakai kata-katanya sendiri, mengungkap detail bertahap, dan mengakui
jika satu fakta belum diketahui. Skrip dialog dan poin alur tetap didukung.
Skenario bawaan memuat fakta sintetis. Skenario yang sudah disimpan memakai
deskripsi dan skripnya sendiri.

Sapaan untuk agen mengikuti nama yang diperkenalkan dalam percakapan aktual.
Nama saja tidak memastikan gender; bila nama belum diketahui atau ambigu,
konsumen memakai “Kak” atau berbicara tanpa sapaan. Suara, identitas konsumen,
dan contoh skrip bukan kepastian gender agen. Koreksi nama atau sapaan dari
agen langsung menggantikan perkiraan sebelumnya. Aturan sapaan ditempatkan
sebelum identitas konsumen dengan urutan: koreksi/sapaan eksplisit agen,
nama perkenalan yang jelas (Mas/Pak atau Mbak/Bu), lalu fallback netral.
Fallback awal hanya berlaku sebelum nama diketahui atau ketika ambigu;
bukan alasan mempertahankan “Kak” setelah nama yang jelas diperkenalkan.

### Suara berdasarkan tipe konsumen

Untuk `marah` dan `pasrah`, tipe konsumen menentukan suara Live dan
mengalahkan pilihan suara manual. Suara yang tercantum untuk tiap kombinasi
gender sudah dipilih untuk membawa karakter emosinya.

| Tipe konsumen | Wanita                  | Pria                     |
| ------------- | ----------------------- | ------------------------ |
| `marah`       | Kore                    | Orus atau Alnilam (acak) |
| `pasrah`      | Kore                    | Algieba                  |
| Tipe lain     | Pilihan suara tersimpan | Pilihan suara tersimpan  |

### Isyarat selama panggilan

- Panduan nada berada di system instruction awal. Pada Gemini 4 Live dengan
  tipe `marah`, broker mengirim ulang instruksi lengkap melalui `contextUpdate`
  sebelum isyarat hold lama pertama pada koneksi yang aktif. Arahan tambahan
  berlaku saat menanggapi hold lama. Klip nonverbal dipilih dan diputar di browser.
- Gemini 3.8 Live dan Gemini 4 Live menerima kode singkat melalui
  `realtimeInput.text` untuk agen diam, akhir hold, dan tahap penutupan.
  Isyarat diam dikirim satu kali setelah lima detik hening sejak audio konsumen
  selesai diputar, di luar hold dan mute.
- Pada Gemini 3.1 Flash Live, mikrofon menjadi satu-satunya input percakapan
  setelah setup. Hold, mute, dan batas durasi di aplikasi tetap berlaku.
  Respons konsumen sesudah hold atau menjelang penutupan mengikuti percakapan.
- E2E lokal memeriksa payload dan waktu pengiriman. Kualitas audio serta
  kemungkinan model mengucapkan kode perlu dinilai lewat panggilan provider.

### Klip nonverbal

Klip WAV PCM16 mono 24 kHz diprefetch untuk suara yang sedang dipakai, lalu
diputar sebelum audio Gemini Live pada awal jawaban konsumen. Klip masuk ke
speaker dan rekaman panggilan penuh. Prefetch atau pemutaran yang gagal tidak
menghentikan panggilan.

| Tipe konsumen | Bunyi klip                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------- |
| `marah`       | Hela napas (`sigh`), erang (`groan`), decak (`tsk`), dengus (`pff`), napas berat (`exhale`) |
| `pasrah`      | Sedot ingus (`sniffle`), isak (`sob`), rengekan lirih (`whimper`)                           |

Klip tersimpan di `apps/web/public/telefun/nonverbal/<voice>/<kind>-<n>.wav`.
Giliran biasa menerima paling banyak satu klip setiap dua giliran konsumen;
pembukaan dan respons setelah hold mengikuti aturan momennya. Provenance aset
dan daftar sumber yang disetujui dicatat dalam `README.md` di folder aset.

Pemeriksaan input generator tanpa membuat file atau memanggil provider:

```bash
node scripts/telefun/generate-nonverbal-clips.mjs \
  --out apps/web/public/telefun/nonverbal --preflight-only
```

Pembuatan atau penggantian aset dijalankan manual dari root repo, bukan dari
build, CI, atau runtime aplikasi:

```bash
node scripts/telefun/generate-nonverbal-clips.mjs \
  --out apps/web/public/telefun/nonverbal
```

Generator membaca `GEMINI_API_KEY` dari environment atau file env lokal tanpa
mencetak nilainya. Karena skrip ini membuat aset dev yang ditinjau sebelum
masuk repo dan bukan panggilan AI produk, skrip tidak memanggil `logAiUsage()`.
Perintah pembuatan melakukan panggilan Gemini TTS berbayar; gunakan hanya saat
perlu memperbarui aset.

## Session flow

1. The browser creates or resumes an owned Telefun session through the API.
2. `LiveSession` obtains microphone access, sends first-message authentication,
   then sends Gemini configuration and setup.
3. Audio, transcript collection, hold/mute, recording, and Gemini usage remain
   on the existing Gemini path.
4. A normal end drains the Gemini session, persists the recording/history, and
   queues Gemini voice scoring when appropriate.

Historical raw model and transport fields remain visible in history. Settings
normalization never rewrites historical history rows.

## Transkrip dua arah (`telefun_history.messages`)

- Server Telefun adalah satu-satunya penulis. Ia mengumpulkan
  `inputTranscription` (agen) dan `outputTranscription` (konsumen) dari Gemini
  Live, lalu menyimpannya saat sesi selesai.
- Potongan Gemini bersifat inkremental dan disambung apa adanya
  (`TranscriptCollector.appendDelta`), termasuk kata berulang. Penggabungan
  kumulatif (`append`) hanya untuk pengamat OpenAI Realtime historis.
- Setup mengirim `languageCodes: ["id-ID", "en-US"]` dan `customVocabulary`
  istilah layanan pada kedua konfigurasi transkripsi. Sumbernya satu:
  `TELEFUN_TRANSCRIPTION_CONFIG` di `packages/types`, dipakai setup kanonis
  server dan setup web (yang isinya diabaikan server).
  `speechConfig.languageCode` tidak dipakai karena model audio native tidak
  mendukungnya.
- Saat giliran di-commit, `transcript-sanitizer.ts` membuang marker
  `[TELEFUN_CONTROL:*]` (tertulis atau terucap) beserta kalimat arahannya, arahan
  panggung (`*…*`, `(…)`, `[…]`), dan tag ASR seperti `<noise>`. Setiap
  pembersihan dicatat sebagai `[Telefun] Transcript sanitized` berisi jumlah per
  jenis, tanpa isi transkrip. Transkrip lama tidak ditulis ulang.

## Mikrofon panggilan

- Dialog **Siapa yang berlatih?** mengecek mikrofon secara lokal. Setelah izin
  diberikan, pilihan **Mikrofon** muncul bila ada beberapa input; satu input
  tetap ditampilkan sebagai nama perangkat dan meter suara. Daftar diperbarui
  saat headset dipasang/dilepas.
- Pilihan diingat per browser (`localStorage`, bukan pengaturan server). Bila
  perangkat tersimpan sudah tidak ada, dialog mengecek default browser dan
  menampilkan nama perangkat aktual. Penyimpanan yang diblokir tidak menghalangi
  cek mikrofon atau panggilan.
- Panggilan meminta `deviceId` track yang sudah dicek dengan constraint `exact`;
  meter selama panggilan mengamati stream sesi yang sama. Tanpa id yang tersedia,
  jalur lama memakai default browser.
- Headset yang hilang setelah cek membuat panggilan gagal, bukan beralih diam-diam
  ke mikrofon laptop. Pesan meminta pengguna memeriksa headset atau memilih
  mikrofon lain; kembali ke Telefun untuk membuka cek mikrofon lagi.

## Audio graph (Plan v2 phase 1)

- The browser keeps a dedicated 16 kHz input `AudioContext` for microphone
  processing and the existing Gemini `audio/pcm;rate=16000` input contract.
  Agent-only capture remains sourced from that input graph.
- Playback uses a second `AudioContext` with no requested sample rate, so the
  browser/device chooses its native output rate. Incoming 24 kHz PCM buffers
  retain their source rate and are scheduled on the output context's clock. The
  original microphone stream is mixed into the full-call recording there; the
  mic is not connected to the speaker, and nodes never cross contexts.
- Playback reserves a bounded 240 ms lead when playback starts or recovers after
  its queue empties; already queued chunks remain adjacent. An ordinary completed
  model turn preserves ordered queued audio, while explicit interruption, hold,
  or end cancels playback. The lead can add up to 240 ms of initial/recovery
  latency and only covers finite delivery jitter; it is not a physical-device
  certification (coverage is synthetic and hermetic).
- Both recordings retain the existing WebM/Opus 32 kbps setting. Recorder errors
  are observed for the recorder lifetime, not only during shutdown. Disconnect
  waits for both recorder `stop` events (including final `dataavailable` chunks)
  within the existing bounded end-call budget. A failed track is marked failed
  and is not uploaded as complete; its valid sibling recording is preserved.
  End, unmount and partial-startup failure share a small audio disposal owner
  outside React. It stops microphone tracks before awaiting context close,
  joins pending close promises, and retries rejected closes at most three times
  per context (100/200 ms backoff). The caller's deadline does not abandon
  disposal. New call graphs/mics wait up to 10 seconds for confirmed release,
  then report the existing cleanup-pending error. Exhausted closes retain the
  owner and block new calls for that page lifetime; reload is required if the
  browser cannot release them. Finalization/upload remains owned by the
  existing exactly-once recording callback. Upload/save can complete while
  release is pending; navigation to Telaah waits for release and is suppressed
  when the originating phone has unmounted.
- A browser that exposes an output rate below 24 kHz continues the call; this is
  a capability limitation, not a fidelity guarantee or a reason to force another
  rate. Actual rates are logged locally. If autoplay resume is blocked, the
  existing **Aktifkan audio** retry remains the user recovery path.
- Synthetic, hermetic Chromium E2E covers 16 kHz provider MIME/pitch, 24 kHz
  playback scheduling, decoded full-call versus agent-only uploads, recorder
  finalization, server interruption/queue cancellation, hold/mute, a bounded
  stalled-Worklet fallback, blocked-playback retry, partial startup cleanup and
  a mocked 22.05 kHz native output. It makes no Gemini provider call. The frozen
  direct 32 kbps codec control measured a 10 kHz RMS of `0.09886`; the old 16
  kHz graph control measured no 10 kHz component and a strong 6 kHz alias. A
  separate synthetic output-context tap measured 10 kHz RMS `0.10695` and 6 kHz
  alias RMS `0.000168` at 48 kHz in one run, passing the graph-path threshold.
- **Full-call recording acceptance measures band energy, not exact-tone coherence.**
  At the unchanged 32 kbps bitrate, each decoded product channel must retain at
  least `0.5` of its corresponding direct-codec channel's RMS energy in
  9.8–10.2 kHz. Both use a periodic Hann periodogram with one-sided power
  `2|DFT(xw)|² / (N Σw²)`, summed over the same frequency bins. The exact-10k
  projection remains a coherence diagnostic; it is not the retention gate.
- **Windows and channels are fixed before acceptance.** The first three
  consecutive 20 ms blocks with synthetic 1 kHz marker RMS >= `0.02` identify
  source onset per channel. Measure four consecutive, non-overlapping 200 ms
  windows from onset + 0.4 s through onset + 1.2 s, averaging their powers before
  taking RMS. This central source plateau excludes startup and the final 3 kHz
  tail. Missing onset/windows fail; no maximum-window selection is permitted.
  Every channel must pass, and product/direct channel counts must match.
- **A valid direct control is a prerequisite.** CELT band 18 covers
  [9.6, 12.0) kHz; 10.6–11.0 kHz lies inside that same coding band, so it is not
  an independent noise reference ([RFC 6716, Table 55](https://www.rfc-editor.org/rfc/rfc6716.html)).
  Product and direct both require codec-band power per Hz divided by silent
  reference-band power per Hz >= `4`. The reference [4.2, 4.8) kHz excludes the
  injected 1 kHz/3 kHz tones, their integer harmonics (including 4/5 kHz boundaries),
  and the 6 kHz alias. A `1e-6` RMS floor on reference power prevents division by
  zero; bandwidth normalization prevents broadband noise benefiting from the
  wider codec band. A direct-control failure invalidates the gate, rather than
  allowing product acceptance against a degraded denominator.
- The old 16 kHz graph remains a negative control and must fail the same band
  retention and localization criteria. Existing 6 kHz alias, mic RMS `0.02`,
  full-call/agent-only isolation, tail/drain, and 32 kbps checks remain mandatory.
  Agent scoring still uses its separate 16 kHz track. Guard v2 passed offline
  validation on both channels of all five saved synthetic captures; new browser
  acceptance is tracked separately in the verification artifacts. These checks
  do not establish fidelity on physical devices or other browser engines.

## Scoring runtime

Post-session voice scoring memakai queue durable di Supabase dan kini diproses oleh
**embedded worker dalam `apps/api`**, bukan process Railway terpisah sebagai
arsitektur utama. API tetap menerima request sementara loop worker melakukan
polling setiap 30 detik dengan batch default 5; retry/backoff Gemini tidak
berubah, sedangkan riwayat OpenAI terminal yang belum tercache dipensiunkan
secara durable sebelum claim.

- API worker aktif bila `TELEFUN_SCORING_WORKER_ENABLED="true"`.
- `TELEFUN_SCORING_WORKER_INTERVAL_MS` default deployment: `30000`.
- `TELEFUN_SCORING_WORKER_BATCH_SIZE` default deployment: `5`.
- `TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS` default/minimum backend:
  `600` detik, melindungi dua panggilan Gemini berurutan (masing-masing timeout
  180 detik) beserta persiapan/logging. Nilai eksplisit `<600` ditolak saat startup.
  Sebelum rollout, sesuaikan override worker lama dan pastikan semua caller
  scoring memakai lease baru; jangan menjalankan worker versi lama bersamaan.
- Setiap claim menyimpan hash token + owner. Completion/failure/reschedule
  ditolak bila token tidak cocok, sehingga stale worker tidak dapat menimpa
  claim baru atau menyelesaikan job dua kali.
- Riwayat OpenAI Realtime terminal yang belum punya cache valid dipensiunkan
  sebelum claim lewat RPC administratif service-role-only
  `retire_telefun_openai_scoring(uuid, text, jsonb)`. RPC hanya mengubah sesi
  `completed`/`failed`, memakai alasan disabled kanonis tanpa menambah attempt atau
  memanggil provider, menjaga hasil selesai yang valid dan rekamannya, serta
  tidak menyentuh retry masa depan atau claim aktif dalam lease 300 detik.
  Assessment non-null pada baris scoring `completed` selalu dilindungi, termasuk
  JSON malformed; parameter expected status/assessment hanya dipertahankan untuk
  kompatibilitas signature dan tidak memberi izin downgrade.
  Manual scoring untuk riwayat terminal pending/failed/stale-processing memberi
  410 setelah pensiun durable. Cache historis valid tetap dibaca tanpa perubahan;
  riwayat terminal scoring `completed` dengan cache malformed atau kosong memberi
  410 langsung tanpa RPC retirement atau mutasi.
- `analyzeVoiceQuality()` membaca audio agen lalu memanggil model Telefun efektif
  dua kali berurutan: transkripsi verbatim bersegmen (`startSec`, `endSec`, `text`),
  lalu penilaian lima indikator dengan audio plus transkrip/metrik terhitung.
  `telefun_transcription` memakai default kode `LOW`; `telefun_assessment` memakai
  Bawaan model kecuali diatur di Monitoring → Model. Follow-up coaching memakai
  scope `telefun_coaching` dengan default kode `MEDIUM`, sedangkan annotations
  memakai `telefun_assessment`. Backend hanya mengirim level yang terverifikasi
  untuk model efektif; level tidak didukung atau model yang belum diverifikasi
  tidak mengirim `thinkingConfig`. Semua panggilan tetap tanpa parameter temperature/sampling;
  kata pengisi, ejaan informal, pengulangan, dan ucapan terpotong dipertahankan.
  Durasi segmen berasal dari model, bukan forced alignment; tes hermetic tidak
  membuktikan akurasi timestamp maupun teks pada rekaman nyata.
- WPM = jumlah token kata Unicode / jumlah durasi bicara segmen × 60, dibulatkan.
  Token berhubung/apostrof dihitung satu; `[tidak jelas]` dan tanda baca diabaikan.
  Jeda antarsegmen serta waktu bicara konsumen tidak masuk penyebut; durasi sesi
  tidak dipakai. Total bicara <5 detik ditolak tanpa WPM palsu: `POST /telefun/score/:id`
  membalas 422 `AGENT_SPEECH_TOO_SHORT` dengan alasan itu, dan panel Telaah
  menampilkannya tanpa tombol analisis ulang. Kegagalan ini ditandai permanen
  (`scoring_failed_permanently`), jadi antrean tidak mengambilnya ulang. Alasan
  belum bertahan setelah muat ulang.
  Segmen kosong/rusak/bertumpang tindih atau tidak berurutan juga ditolak.
- Kata pengisi dihitung kode dengan batas kata dan pemanjangan bunyi (`eh`, `hm`,
  `em`, `anu`, `gitu`, `apa ya`, `ee`/`eee`); contoh merupakan ejaan aktual unik,
  maksimal 10. **Batas diketahui:** semua `gitu` dihitung sebagai pengisi,
  termasuk pemakaian yang sebenarnya bukan pengisi. Tidak ada klasifikasi AI tambahan.
- Kode menimpa transkrip, WPM, jumlah dan contoh pengisi dari model penilaian.
  Skor kecepatan dibatasi ke pita 130–150 → 9–10; 120–129/151–165 → 7–8;
  selain itu maksimal 6 (skor parah 0–3 tetap boleh). Pengisi: 0 → 9–10;
  1–2 → 7–8; 3–6 → 4–6; >6 → 0–3. Rata-rata lima skor dihitung ulang,
  lalu normalisasi hold yang sama diterapkan. Communication profile dibangun
  dari angka akhir, bukan tebakan provider.
- Kedua panggilan dicatat lewat `logAiUsage()` dengan action `voice_transcription`
  dan `voice_assessment`, kategori review/penilaian yang sama. Transkripsi gagal
  menghentikan penilaian tanpa fallback; error transkripsi memakai retry/backoff
  antrean. Query worker mengecualikan kegagalan yang sudah mencapai 3 attempt
  sebelum LIMIT, agar status failed dengan retry date null tidak memicu retry
  tanpa henti. Retry manual tetap tersedia. Abort dan claim/capture diperiksa sebelum setiap
  panggilan; claim yang hilang saat transkripsi tidak boleh memulai penilaian.
- Persistensi hasil tetap melalui RPC completion yang token-fenced. Cache
  historis dibaca apa adanya, sedangkan penilaian baru dan **Telaah ulang**
  memakai alur baru (termasuk field opsional `reviewTranscript` di bawah).
- `SIGTERM`/`SIGINT` menghentikan admission, menunggu claim yang sedang settle,
  dan mencoba melepaskan claim aktif secara token-fenced setelah abort atau
  deadline. Penantian claim dan RPC release masing-masing dibatasi satu lease;
  `shutdown_recovery_deferred` atau `claim_release_deferred` dicatat saat batas
  tercapai dan lease database menjadi recovery backstop tanpa retry kedua.
  Embedded mode tidak membuka health server kedua. Startup dan transisi error /
  recovery hanya mencatat field bounded (interval, batch, lease, kelas error).
- **Transkrip Telaah** (`lib/telefun-review-transcript.ts`): giliran agen di
  transkrip Live (`telefun_history.messages`) diganti potongan transkripsi
  rekaman agen yang cocok, karena Live sering salah dengar istilah kunci (OJK,
  IASC, nama) dan membuang pengisi. Kedua transkrip tidak punya jam bersama,
  jadi giliran dipetakan lewat penjajaran kata (LCS); giliran konsumen dan
  `startMs` tetap dari Live. Hasilnya disimpan di
  `voice_assessment.reviewTranscript` dalam write penilaian yang sama
  (`undefined` = hasil lama, `null` = rekaman tidak cocok dengan Live, yaitu
  kurang dari 60% kata agen Live ditemukan, atau terlalu panjang; log
  `[Telefun ReviewTranscript]`). Telaah, unduhan, dan review monitoring
  menampilkan `resolveTelefunReviewTranscript()` (`packages/types`):
  `reviewTranscript` bila ada, selain itu Live. Prompt coaching tidak menerima
  field ini.
- Bila transkrip Telaah memuat konsumen dan agen, panggilan scoring yang sama
  juga meminta anotasi isi dari transkrip itu, sehingga nomor baris dan
  kutipannya cocok dengan yang ditampilkan. Backend
  (`lib/telefun-content-review.ts`) hanya menyimpan kutipan yang ada di baris
  pembicara yang tepat dan menaruhnya di `voice_assessment.contentReview`
  (`undefined` = hasil lama, `null` = tidak ada transkrip). Skor tidak
  dipengaruhi. Field anotasi `required` di skema respons (Gemini melewati
  properti opsional); kutipan dicocokkan tanpa peduli huruf besar, spasi, dan
  tanda baca, lalu disimpan persis seperti potongan transkrip. Log
  `[Telefun ContentReview]` mencatat jumlah dari AI/tersimpan, tanpa teks.
- **Telaah ulang** `POST /v1/telefun/score/:id/rerun` (pemilik sesi,
  `aiRateLimitMiddleware`): `completed` → `processing` bersyarat dengan klaim
  bertoken baru (sedang berjalan → 409 `SCORING_IN_PROGRESS`), analisis baru
  tanpa cache, lalu RPC completion yang sama. Bila gagal, baris yang masih
  dipegang token itu dikembalikan ke `completed` dengan hasil lama (502
  `RERUN_FAILED`, `details.previousKept`). Bila pemulihan pun gagal, worker
  mengambil klaim basi setelah lease dan menyelesaikannya dari hasil lama yang
  tersimpan.
  Ringkasan coaching (panggilan ketiga setelah transkripsi dan penilaian)
  berjalan setelah respons, tidak ditunggu.
- `GET /api/health` hanya membuktikan liveness API. Kesehatan polling worker
  perlu dibuktikan lewat log runtime bounded dan queue readback.

Service Railway `@trainers/scoring-worker` masih disimpan sebagai fallback rollout,
bukan target arsitektur final. Service tersebut baru boleh di-scale-to-zero
setelah API embedded worker dan migration fencing terbukti drain queue, retry,
dan tidak menghasilkan duplicate claim/completion. Tidak ada queue, assessment,
usage log, recording, atau history yang dihapus.

## Capture readiness and scoring safety

A Gemini voice assessment requires both owned recordings: the full-call capture
and the agent-only capture. If either recorder fails, the attempt is marked
failed and does not enter or continue scoring. The browser still uploads and
keeps any valid sibling track. A failed attempt is finalized before retry, and a
new attempt waits until the old audio contexts, recorders and microphone tracks
are confirmed released.

The API enforces this policy at enqueue/finalization, worker claim, direct or
manual scoring, rerun and result completion. Failed capture state fences late
`recording-ready` callbacks and token-fenced results from in-flight claims;
existing completed assessments remain readable and are not erased. Score and
feedback edits outside the canonical scoring service are rejected. The additive
migration `20261026150000_telefun_failed_capture_scoring_policy.sql` updates the
SQL readiness, claim, enqueue, recording-transition and completion guards; its
rollback is `supabase/rollbacks/rollback_20261026150000_telefun_failed_capture_scoring_policy.sql`.
The additive migration
`20261027073000_telefun_retired_scoring_administrative_retirement.sql` defines
`public.retire_telefun_openai_scoring(uuid, text, jsonb)`; its matching rollback
is `supabase/rollbacks/rollback_20261027073000_telefun_retired_scoring_administrative_retirement.sql`.
The failed-capture migration's forward/rollback rehearsal used only local
Postgres. The new retirement migration's forward/rollback rehearsal and focused
real-backend E2E are pending parent verification; no remote database was changed.

The local real-backend E2E exercises Hono, PostgREST/RPC, and the scoring worker
against disposable loopback fixtures. Recording downloads use an in-memory
Storage fixture because the local Storage gateway was unavailable; the provider
is intercepted fail-closed, and no provider request leaves the test. Migration
and rollback rehearsal ran only against the verified local Postgres container;
no remote database was changed.

## Historical OpenAI Realtime compatibility

Historical `gpt-realtime-2.1`, `gpt-realtime-2.1-mini`, `openai-audio`, and
`openai-webrtc` values are data-only compatibility metadata. They remain
readable for authorized history, transcript, recording, feedback, usage, and
pricing views. They are not an admission path.

### Owner-bound WebRTC cleanup

The only retained Telefun OpenAI provider operation is cleanup for an
already-owned historical WebRTC call:

| Method                 | Path                                                       | Behavior                                                                |
| ---------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `POST`                 | `/telefun/realtime/openai/webrtc/sessions/:sessionId/call` | Always `404`; no auth, body parse, provider, SDP, media, or start work. |
| `OPTIONS` for `POST`   | same                                                       | Always `404`.                                                           |
| `OPTIONS` for `DELETE` | same                                                       | Exact-origin cleanup CORS only.                                         |
| `DELETE`               | same                                                       | Authenticated owner-bound cleanup only.                                 |

`DELETE` requires an exact allowed origin, bearer token, active
admin/trainer profile, ownership, historical `openai-webrtc` transport, and a
recognized historical realtime model. It never accepts a Gemini row as cleanup.

For a bound attempt, the encrypted provider-call reference is read only by the
server-side durable-attempt boundary. The cleanup manager receives a strict
server-only decrypt callback, validates the resulting call ID against its stored
hash, and can issue only the documented hangup request. It cannot create a call,
construct SDP, open a sideband, send media, score audio, or emit new usage.

- A missing or invalid cleanup key/reference/call ID leaves the attempt
  retryable and returns the established safe `503` finalization response.
- A no-attempt terminalization may complete locally. The historical orphan sweep
  was removed on 2026-11-10; owner-bound cleanup remains available.
- Successful durable cleanup is `204`; lifecycle conflict is `409`; foreign,
  absent, or nonhistorical rows are hidden as `404`.

A deprecated cached-module shell may fail closed before any media or provider
work. It is not wired into a new Telefun flow; the only functional browser
compatibility request is an owner-bound `DELETE`.

### Historical scoring and pricing

- A valid cached historical voice assessment is returned unchanged and makes no
  provider or usage call.
- A terminal uncached historical OpenAI realtime row is permanently failed with
  `410 TELEFUN_OPENAI_SCORING_DISABLED`; it is not retried, requeued, sent to
  Gemini, or logged as new usage.
- An active/pending historical WebRTC lifecycle row remains cleanup-owned and
  is not scored.
- Retirement detection uses both stored model and transport so transport-only
  historical rows receive the same treatment.
- Existing `ai_usage_logs` and realtime price snapshots remain immutable and
  readable. Historical realtime pricing is display-only/read-only.

## API and data access

The API routes retain existing owner/auth/RLS and error behavior for:

- session and history reads;
- signed recording access and recording reconciliation;
- feedback projection from an existing canonical voice assessment;
- monitoring usage/history reads; and
- historical pricing display.

No historical attempt, recording, transcript, usage row, assessment, or pricing
snapshot is deleted, rewritten, or backfilled because the realtime path is
retired.

## Environment

### Telefun service

| Variable                           | Meaning                                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                   | Required Gemini Live credential.                                                                                     |
| `OPENAI_API_KEY`                   | Optional, server-only historical hangup credential; never enables Telefun OpenAI Realtime.                           |
| `TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY` | Optional server-only key for encrypted historical cleanup references. Missing/invalid values fail cleanup retryably. |
| `ALLOWED_ORIGINS`                  | Exact production origins; applies to the cleanup `DELETE` CORS boundary.                                             |
| `TELEFUN_INTERNAL_TOKEN`           | Independent internal scoring-worker health credential; it does not enable OpenAI scoring.                            |

All `TELEFUN_OPENAI*` enablement, cohort, allowlist, and model-rollout inputs
are retired no-ops. They must not be used in deployment instructions or as a
future feature flag.

### Direct OpenAI text is separate

`OPENAI_API_KEY` in `apps/api` remains required for existing direct OpenAI text
operations such as KETIK, PDKT, and QA. Those models and their pricing/usage
paths are outside Telefun retirement. Telefun never exposes this key to the
browser.

## Verification

Run fake/unit checks only; do not call a provider, perform paid/manual smoke,
run remote cleanup, migrate data, or deploy as evidence for this change.

```bash
pnpm --filter @trainers/telefun exec vitest run \
  src/realtime-webrtc/call-manager.test.ts \
  src/realtime-webrtc/http-broker.test.ts \
  src/realtime-webrtc/contracts.test.ts

pnpm --filter @trainers/api exec vitest run \
  src/__tests__/telefun-routes.test.ts \
  src/__tests__/telefun-scoring-routing.test.ts \
  src/__tests__/telefun-scoring-service.test.ts

pnpm --filter @trainers/web exec vitest run \
  src/__tests__/telefun-live-session-auth.test.ts \
  src/__tests__/telefun-transport.test.ts \
  src/__tests__/telefun-web-rtc-capability.test.ts
```

## Archived pre-retirement material

The Phase 1–7 OpenAI WebRTC/sideband/provider-start implementation notes remain
in `docs/rebuild-logs/` and the historical ADR/audit files as evidence only.
They do **not** describe a supported runtime, deployment configuration, scoring
flow, browser transport, or provider test plan. This document supersedes their
active-operation guidance.

## Simulation subject attribution

- `POST /telefun/sessions` menerima `simulationSubject` opsional (`self` | `participant` + UUID); omit → `self`. Response/list/detail memproyeksikan `simulationSubject` camelCase via `projectTelefunHistoryRow` (server wins).
- Kolom `simulation_subject_*` nullable di `telefun_history` (FK `SET NULL`, CHECK eksplisit, trigger immutable + validasi snapshot vs role). `apps/telefun/src/db.ts:createSession` menerima subject opsional (default self).
- Frontend simpan selection + snapshot di active-session config; fallback creation kirim selection (fresh lookup waktu fallback); record lokal tanpa konfirmasi bertanda `unsynced`, tidak diklaim authoritative.
