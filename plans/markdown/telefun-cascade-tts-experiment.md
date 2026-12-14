# Telefun — uji coba mesin suara "LLM teks + TTS ber-tag" vs native audio

Status: **BERHENTI di Task 0 (2026-12-06): gerbang latensi D4 gagal; tidak ada kode produk.** D1, D2, D4 diputuskan Fajar 2026-12-06; D3 tidak lagi relevan selama gerbang gagal. Lane **D** saat eksekusi: jalur provider AI baru di backend `apps/telefun`, perubahan kontrak pilihan model/transport (`packages/types`, `apps/api`), jalur biaya AI baru, dan perubahan UI Pengaturan. Disusun 2026-12-06.

## Cara membaca plan ini (worker)

1. Baca dulu, berurutan: `AGENTS.md`, `docs/AGENT_WORKFLOW.md` (§3 Lane D, §4 changelog, §5 Graphify/Context7, §7 verifikasi), `.claude/skills/trainers-superapp-tdd/SKILL.md`, lalu plan pendahulu `docs/archive/plans/telefun-tone-direction.md` (arahan nada + klip nonverbal) karena plan ini membangun di atasnya.
2. Kerjakan task **berurutan**. Setiap task punya titik **STOP**: kalau syaratnya tidak terpenuhi, berhenti dan laporkan bukti ke Fajar. Jangan mengarang jalan lain.
3. TDD: E2E Playwright RED dulu, GREEN, lalu rapikan. **Jangan menambah atau menjalankan unit test (Vitest)** tanpa izin Fajar; jangan sentuh `scripts/test-core.json` / `scripts/test-fast.json`.
4. Satu test run pada satu waktu (Mac Fajar tidak kuat paralel). E2E terfokus dari `apps/web`: `pnpm exec playwright test e2e/<spec>.spec.ts -g "<judul test>"`.
5. Setiap commit menambah satu baris `- type(scope): ringkasan` di `CHANGELOG.md` di bawah tanggal hari ini, plus trailer `Verified:`.
6. **Push ke `main` = deploy otomatis ke produksi** (Railway API; Coolify `telefun-image`/`web-image` setelah CI hijau; Vercel web). Karena itu fitur ini wajib mati secara default di server (lihat "Gerbang kemampuan"); menyalakan flag di produksi adalah perubahan sistem remote dan **butuh izin eksplisit Fajar**.
7. Jangan pernah mencetak, menulis, atau meng-commit `GEMINI_API_KEY`. E2E tidak pernah diarahkan ke produksi.

## Requirement

Konsumen AI Telefun memakai Gemini Live native audio (`gemini-3.8-live`, `gemini-4-live`). Kontrol emosinya terbatas pada pilihan suara, prompt, catatan `[TELEFUN_CONTROL:TONE]` per giliran, dan klip nonverbal TTS pra-buat di awal giliran (plan `telefun-tone-direction`). Spike 2026-10-28 menunjukkan Gemini TTS jauh lebih ekspresif (bisa menangis, menghela napas, terisak), tetapi cascade waktu itu ditolak karena audio pertama 10,9 dtk (Flash-Lite TTS) dan 18,7 dtk (Flash TTS), dibanding 0,88 dtk untuk Live.

Fajar ingin **menguji** apakah pipeline terpisah **STT → LLM teks → TTS dengan style/acting tag** memberi kontrol emosi paling tajam dibanding native audio, dan ingin **pilihan mesin suara ini tersedia di Pengaturan Telefun**.

- **R1 — Pilihan mesin suara di Pengaturan.** Tab "Sesi & AI" (`TelefunSystemTab`) punya pilihan **Mesin suara konsumen**:
  - **Native audio (Gemini Live)**: default, perilaku sekarang tidak berubah.
  - **Teks + TTS ekspresif (eksperimen)**: pipeline baru. Diberi label "Eksperimen" dan keterangan singkat (lebih ekspresif, jeda jawab lebih panjang).
    Pilihan tersimpan seperti pilihan model sekarang (pasangan model + transport), terbaca ulang setelah reload, dan tercatat di sesi (`telefun_model_id`, `telefun_transport`) supaya riwayat dan hasil uji bisa dibedakan.
- **R2 — Kontrol emosi eksplisit.** Di mode eksperimen, setiap jawaban konsumen dibuat sebagai teks oleh LLM, lengkap dengan **style** (arahan akting per kalimat atau per giliran) dan **tag inline** dari daftar yang diizinkan (mis. `<sigh>`, `<sniffle>`, `<sob>`, `<short pause>`), lalu diucapkan oleh Gemini TTS dengan suara yang sama seperti pilihan identitas sekarang.
- **R3 — Arahan nada tetap satu sumber.** Pengarah nada berbasis aturan yang sudah ada (catatan TONE, fase panggilan, event hold, tipe konsumen) tetap menjadi sumber arahan. Di mode eksperimen arahan itu dipetakan ke style TTS, bukan diulang di tempat lain. Klip nonverbal pra-buat **tidak** diputar di mode eksperimen (tag TTS menggantikannya; jangan sampai dobel).
- **R4 — Perilaku panggilan setara.** Hold, cue waktu, `HOLD_END`, tagihan saat agen diam, akhir panggilan otomatis, rekaman penuh, transkrip, penilaian, dan Telaah tetap berjalan. Agen boleh memotong konsumen (barge-in): audio konsumen berhenti cepat dan LLM/TTS yang sedang berjalan dibatalkan.
- **R5 — Gerbang latensi.** Mode eksperimen hanya layak dirilis bila jeda "agen selesai bicara → audio konsumen pertama terdengar" memenuhi ambang D4 (usulan: p50 ≤ 2,0 dtk, p90 ≤ 3,5 dtk pada ≥ 20 giliran). Kalau tidak tercapai, eksperimen berhenti di Task 0 dan hasilnya dilaporkan, tanpa kode produk.
- **R6 — Uji banding terukur.** Ada protokol A/B yang membandingkan native audio dan mode eksperimen pada input agen yang **sama**, dinilai buta oleh Fajar, dengan metrik objektif (latensi, kebocoran tag, kegagalan suara). Hasilnya ditulis di plan ini sebagai keputusan.
- **R7 — Biaya tercatat.** Ketiga panggilan AI (STT, LLM, TTS) tercatat di `ai_usage_logs` dengan konteks Telefun, `userId`, dan sesi; bila harga model belum ada, catat token dengan biaya nol.
- **R8 — Gagal jujur.** Bila salah satu tahap gagal di tengah panggilan, panggilan diakhiri dengan pesan yang manusiawi ("Mode suara eksperimen bermasalah. Pilih Native audio di Pengaturan lalu coba lagi."). **Tidak** ada pindah diam-diam ke native audio, dan tidak ada jawaban konsumen palsu.
- **Bukan scope:** vendor TTS di luar Gemini sampai D3 diputuskan, model AI pengarah nada, perubahan skema/RLS, perubahan prompt konsumen di luar kontrak output, mengganti default produksi ke mode eksperimen.

## Keputusan Fajar

| ID  | Pertanyaan                                            | Keputusan                                                                                                                                                  |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Siapa yang melihat pilihan "Teks + TTS (eksperimen)"? | **Hanya `admin`** (2026-12-06). Role lain tetap native audio; API menolak transport cascade untuk non-admin.                                               |
| D2  | LLM teks mana?                                        | **`gemini-4-neon`** (2026-12-06), thinking level terendah yang didukung (`LOW`).                                                                           |
| D3  | Fallback TTS non-Gemini?                              | **Menunggu.** Fajar menanyakan kandidat sebagai fallback (2026-12-06); kandidat dan usulan di bawah.                                                       |
| D4  | Ambang latensi rilis (R5).                            | **Disetujui** (2026-12-06): p50 ≤ 2,0 dtk, p90 ≤ 3,5 dtk "akhir ucapan agen → audio konsumen pertama", ≥ 20 giliran, jaringan rumah Fajar ke server lokal. |

**Catatan D2.** Di registri, `gemini-4-neon` adalah model "penalaran mendalam" dengan thinking minimum `LOW` (tidak bisa dimatikan) dan timeout 180 dtk; harganya di `apps/api/src/lib/ai-usage.ts` masih `0`. Ini risiko latensi terbesar setelah TTS. Task 0 mengukur waktu token pertama Neon pada `LOW`; bila Neon sendiri membuat D4 gagal → **STOP** dan laporkan angka ke Fajar. Jangan mengganti model diam-diam.

### Kandidat fallback TTS non-Gemini (D3, riset 2026-12-06)

| Vendor / model                                  | Kontrol emosi                                                   | Bahasa Indonesia                                               | Real-time                                       | Catatan                                                                  |
| ----------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| ElevenLabs Eleven v3 Conversational             | Audio tag inline `[sighs]`, `[crying]`, `[whispers]`, dst.      | Tercantum (70+ bahasa), kualitas Indonesia belum terverifikasi | Ya, GA 2026-08-19, dioptimalkan untuk real-time | Kandidat terkuat; `eleven_v3` biasa tidak cocok real-time                |
| OpenAI `gpt-4o-mini-tts`                        | Parameter `instructions` (nada, tempo, emosi), tanpa tag inline | Multibahasa, Indonesia tidak dikonfirmasi                      | Streaming                                       | Telefun pernah memakai OpenAI (sudah dipensiunkan)                       |
| Cartesia Sonic 3.6                              | Tag emosi **hanya bahasa Inggris** (beta); `[laughter]`         | Ya, tetapi baru 2 suara dan dilaporkan kaku                    | Sangat cepat (< 90 ms model)                    | Cepat, tetapi kehilangan tujuan utama (kontrol emosi)                    |
| Azure AI Speech (`id-ID` Gadis/Ardi/Sari/Cahya) | Tidak ada style `express-as` untuk suara `id-ID`; hanya prosodi | Ya                                                             | Ya                                              | Tidak memberi kontrol emosi                                              |
| Hume Octave                                     | Acting instructions (Octave 1, Inggris/Spanyol)                 | Tidak                                                          | —                                               | Satu sumber pesaing menyebut API ditutup 2026-11-13 (belum dikonfirmasi) |

Usulan untuk D3:

1. Masukkan **ElevenLabs v3 Conversational** sebagai lengan ketiga di A/B Task 0 (hanya skrip dev lokal, kunci API di `.env` lokal). Bentuk fallback baru diputuskan setelah Fajar mendengar kualitas bahasa Indonesianya.
2. Bila dipakai sebagai fallback, bentuknya **per sesi saat setup**, bukan di tengah panggilan: bila Gemini TTS gagal di pemeriksaan awal, seluruh sesi memakai vendor fallback. Pindah di tengah panggilan mengganti suara konsumen dan merusak simulasi; kegagalan di tengah panggilan tetap mengikuti R8. Ini menjaga aturan "satu fallback terbatas" di AGENTS.md.
3. Kontrak output LLM memakai tag netral (`<sigh>`, `<sob>`, …); adapter memetakan ke sintaks vendor (`<sigh>` Gemini, `[sighs]` ElevenLabs). Suara dipetakan per gender/tipe konsumen di satu tabel.
4. Konsekuensi: secret baru (`ELEVENLABS_API_KEY`) di server (di produksi butuh izin), teks ucapan konsumen buatan AI dikirim ke pihak ketiga (bukan rekaman atau transkrip agen), pencatatan biaya dan harga baru, dan halaman `telefun-module` di wiki tidak lagi "Gemini-only".

## Design

### Fakta kode saat ini (diverifikasi 2026-12-06; drift-check ulang sebelum Task 1)

- Registri model/transport: `packages/types/src/ai-models.ts`. `TELEFUN_TRANSPORTS` hanya berisi `"gemini-live"`; `TELEFUN_LIVE_MODELS` = Gemini 3.8 Live (default), Gemini 4 Live, Gemini 3.1 Flash Live. Validasi pasangan: `isValidTelefunModelTransportPair`, normalisasi `normalizeTelefunLiveModelSelection`.
- Pengaturan: UI `apps/web/src/routes/telefun/components/settings/TelefunSystemTab.tsx` (radio model dari `TELEFUN_LIVE_MODELS`); state `apps/web/src/routes/telefun/telefunSettings.ts` (`telefunModelId`, `telefunTransport`); API `apps/api/src/routes/telefun/settings.ts` (model dan transport wajib dikirim bersama, divalidasi pasangan) dan `apps/api/src/routes/telefun/sessions.ts` (menyimpan model + transport sesi).
- Kolom `telefun_transport` bertipe `TEXT` tanpa constraint (`supabase/migrations/20260525000500_telefun_history_add_metadata_columns.sql`). **Perkiraan: tidak perlu migrasi.** Task 1 wajib memastikan tidak ada CHECK/trigger/RLS yang membatasi nilainya; kalau ada → STOP dan pindah ke skill `supabase-migration`.
- Backend Live: `apps/telefun/src/providers/provider-router.ts` hanya mengembalikan `GeminiLiveAdapter` untuk `provider === "gemini"` + transport `gemini-live`, lain itu `unsupported_provider`. Kontrak adapter: `RealtimeProviderAdapter` (`connect`, `handleClientMessage`, `close`, `isReady`) + `RealtimeProviderLifecycleCallbacks` (`forwardToClient`, `appendTranscript`, `startAiSpeaking`, `completeTurn`, `interruptTurn`, `notifyTurnComplete`, `notifyInterrupted`, …).
- Klien: `apps/web/src/routes/telefun/services/liveSession.ts` membaca pesan berbentuk Gemini Live (`setupComplete`, `serverContent.modelTurn.parts[].inlineData`, `turnComplete`, `interrupted`, transkripsi), memutar PCM lewat `playPcm()` ke speaker dan `recordingDestination`. Cue: `liveControlCues.ts`, `agentSilenceCueTimer.ts`; klip nonverbal: `nonverbalClipDirector.ts`, `nonverbalClips.ts`.
- Pencatatan biaya `apps/telefun`: `apps/telefun/src/usage.ts` menulis langsung ke `ai_usage_logs` (bukan `logAiUsage()` dari `apps/api`); harga dari `ai_pricing_settings`/`ai_pricing_schedule` lewat `usage-store.ts`; Live dihitung di `usage-live.ts`.
- E2E: panggilan Live ditiru `mockTelefunVoiceServer()` (`apps/web/e2e/helpers/telefunFixtures.ts`); pola menjalankan `apps/telefun` lokal dengan env uji ada di `apps/web/e2e/telefun-hydrogen-audio-api.spec.ts` dan `gemini-egress-proxy-api.spec.ts`.

### Fakta provider (Context7, dokumentasi Gemini API, 2026-12-06)

- Model Live native audio **hanya** mendukung modalitas output `AUDIO`. Jadi `gemini-3.8-live` tidak bisa dipakai sebagai "otak teks"; perlu STT terpisah.
- STT: `gemini-3.5-transcribe-live` lewat Live API (`responseModalities: ["TEXT"]`, `inputAudioTranscription`), dengan **speech biasing (`custom_vocabulary`)**, deteksi bahasa, dan VAD manual/hybrid. Bonus: bisa diberi kosakata OJK, IASC, `iasj.ojk.go.id`, nama bank, nama konsumen, istilah yang selama ini salah ditulis oleh Live.
- TTS: `gemini-3.8-flash-tts` lewat `POST /v1beta/interactions`, `stream: true`, keluaran PCM16 LE 24 kHz mono (`step.delta`, `delta.type === "audio"`). Kontrol: `annotations: [{ type: "speech_metadata", style }]` per bagian teks + tag inline bersudut (`<sigh>`, `<short pause>`, `<gasp>`, `<laugh>`; dari spike: `<cry>`, `<sob>`, `<whimper>`, `<sniffle>` juga jalan walau tidak semua terdokumentasi).
- Gotcha dari spike lama (berlaku lagi): WebSocket Node perlu `binaryType = "arraybuffer"`; PCM `audio/l16` dari endpoint ini sudah little-endian, jangan di-byte-swap; jangan menambah system instruction ke permintaan TTS (400); batasi TTS ≤ 10 permintaan/menit saat spike.

### Arsitektur yang dipilih: adapter cascade di `apps/telefun`, bentuk pesan Live dipertahankan

```
Mic agen (PCM) ─► apps/telefun GeminiCascadeAdapter
                     ├─ STT  : gemini-3.5-transcribe-live (Live WS, custom_vocabulary, VAD) ──► akhir giliran agen + teks agen
                     ├─ LLM  : gemini-4-neon, thinking LOW (stream teks) ──► baris STYLE + teks bertag
                     ├─ Parser: validasi style & tag (whitelist), potong per klausa
                     └─ TTS  : gemini-3.8-flash-tts (stream, voice + style per potongan)
                                 └─► pesan berbentuk Gemini Live ke klien
                                     (serverContent.modelTurn inlineData PCM 24 kHz, outputTranscription,
                                      inputTranscription, turnComplete, interrupted)
```

Alasan:

- **Backend-first** (AGENTS.md): kunci API, orkestrasi AI, dan pencatatan biaya tetap di server.
- **Klien hampir tidak berubah.** Karena adapter memancarkan pesan berbentuk Live, `LiveSession`, pemutaran, rekaman penuh, hold, dan Telaah memakai jalur yang sama. Perubahan klien hanya: mematikan klip nonverbal di mode ini dan menampilkan label mode.
- **Satu jalur utama.** Router memilih adapter dari transport sesi; tidak ada fallback otomatis antarmesin (R8).

### Kontrak output LLM (inti kontrol emosi)

System prompt konsumen tetap dari `buildTelefunLiveSystemInstruction()`, ditambah blok kontrak output khusus mode ini (hanya saat transport cascade):

```
FORMAT JAWABAN (wajib):
Baris pertama: STYLE: <arahan akting singkat dalam bahasa Indonesia, tanpa tanda kutip>
Baris berikutnya: ucapanmu sebagai konsumen. Boleh memakai tag suara dari daftar ini saja: <sigh> <sniffle> <sob> <whimper> <short pause> <long pause> <exhale>.
Jangan menulis tag lain, jangan menulis narasi, jangan menyebut kata STYLE atau tag dengan kata-kata.
```

- `toneDirector`/catatan TONE yang sudah ada dimasukkan sebagai konteks LLM dan **juga** menjadi batas bawah style: parser menggabungkan `STYLE` dari LLM dengan arahan aturan (aturan menang bila LLM melunak sebelum tangga kesabaran mengizinkan; konsisten dengan R2 plan tone-direction).
- Whitelist tag **per tipe konsumen**: `marah`/`hardcomplain` → `<sigh>`, `<exhale>`, `<short pause>`; `pasrah` → `<sniffle>`, `<sob>`, `<whimper>`, `<long pause>`; tipe lain → hanya jeda. Daftar final diambil dari hasil dengar Task 0.
- Parser **membuang** tag di luar whitelist dan teks dalam kurung siku/sudut lain sebelum TTS, serta mencatat jumlahnya (`[Telefun Cascade] stripped_tags`). Tujuannya agar TTS tidak pernah membacakan tag atau arahan.
- Transkrip konsumen yang disimpan = teks **tanpa** tag dan tanpa baris STYLE (Telaah dan penilaian tidak boleh melihat arahan).

### Strategi latensi (R5)

1. Semua tahap streaming. TTS dimulai pada **klausa pertama** (tanda baca `, . ? !` atau ≥ 8 kata), bukan menunggu jawaban penuh; potongan berikutnya diantre dan disambung tanpa celah.
2. Prompt membatasi jawaban konsumen 1–3 kalimat pendek (memang realistis untuk telepon).
3. LLM tanpa/minim thinking (cek opsi thinking level model terpilih saat Task 0).
4. Koneksi HTTP keep-alive ke endpoint TTS; sesi STT dibuka saat setup, bukan saat giliran pertama.
5. VAD STT dipasang agresif tetapi tidak memotong agen yang berhenti sejenak; nilai awal diambil dari pengaturan VAD Live sekarang, disetel di Task 0.
6. **Opsional, butuh persetujuan Fajar setelah Task 0:** bila p50 masih di atas ambang, putar klip nonverbal pra-buat (aset yang sudah ada) sesaat setelah akhir giliran agen untuk menutup jeda. Ini penutup jeda, bukan fallback kegagalan.

### State giliran adapter (aturan "no new implicit state machines")

Satu union status eksplisit di adapter dengan satu fungsi transisi:

```ts
type CascadeTurnStatus =
  | { kind: "listening" } // menunggu/merekam ucapan agen
  | { kind: "thinking"; turnId: number; abort: AbortController } // LLM berjalan
  | { kind: "speaking"; turnId: number; abort: AbortController } // TTS mengalir ke klien
  | { kind: "held" } // agen menekan hold
  | { kind: "closed"; reason: string };

function transition(
  state: CascadeTurnStatus,
  event: CascadeEvent,
): CascadeTurnStatus;
```

- Event: `agent_turn_end`, `agent_speech_start` (barge-in), `llm_first_chunk`, `tts_done`, `hold`, `unhold`, `control_text` (TIME_CUE/HOLD_END/silence cue), `stage_error`, `close`.
- Barge-in di `thinking`/`speaking`: `abort()` LLM dan TTS, kirim `serverContent.interrupted` ke klien, kembali ke `listening`. Setiap potongan audio membawa `turnId`; potongan dari giliran yang sudah dibatalkan dibuang.
- `stage_error` di mana pun → `closed` + pesan R8.

### Gerbang kemampuan (karena push = deploy produksi)

- Env baru `TELEFUN_CASCADE_TTS_ENABLED` (default `false`) di `apps/telefun` (`env-schema.ts`, `.env.example`).
- Saat flag mati: router menolak transport cascade dengan alasan yang jelas, dan endpoint kesiapan provider (drift-check `useTelefunProviderReadiness`) melaporkan `cascadeTts: false` sehingga UI menyembunyikan/menonaktifkan opsi dengan keterangan "belum tersedia di server ini".
- Lokal dan uji coba: flag dinyalakan di `.env` lokal saja. Menyalakan di Railway/Coolify produksi = izin eksplisit Fajar.

### Registri dan pengaturan

- `packages/types/src/ai-models.ts`: tambah transport `"gemini-cascade-tts"` dan satu preset `TELEFUN_CASCADE_PRESETS` (id mis. `telefun-cascade-flash-tts`, nama "Teks + TTS ekspresif (eksperimen)") berisi `{ sttModelId, llmModelId, ttsModelId }`. Preset **tidak** dimasukkan ke `TELEFUN_LIVE_MODELS` supaya daftar model Live tidak tercampur; `isValidTelefunModelTransportPair` dan normalisasi diperluas untuk pasangan preset ↔ transport cascade.
- `TelefunSystemTab`: bagian baru **Mesin suara konsumen** di atas daftar model. Pilih "Native audio" → daftar model Live seperti sekarang. Pilih "Teks + TTS (eksperimen)" → daftar model Live disembunyikan, tampil keterangan preset dan peringatan jeda. Role di luar D1 tidak melihat bagian ini.
- API `settings.ts` dan `sessions.ts` menerima pasangan baru; API menolak transport cascade untuk role di luar D1 (validasi di backend, bukan hanya UI).
- Riwayat/Telaah: tampilkan label mode ("Native audio" / "Teks + TTS eksperimen") dari `telefun_transport` sesi.

### Biaya (R7)

Ikuti pola `apps/telefun/src/usage.ts`: satu baris `ai_usage_logs` per tahap per sesi (atau per giliran bila pola sekarang begitu; drift-check), `module = telefun`, `userId`, id sesi, model masing-masing (`gemini-3.5-transcribe-live`, LLM terpilih, `gemini-3.8-flash-tts`), token/detik dari respons provider. Harga belum ada di `ai_pricing_settings` → catat token dengan biaya nol dan laporkan ke Fajar (menambah harga = perubahan data remote, butuh izin).

### Protokol uji banding (R6)

1. **Input tetap.** 3 skenario × 3 tipe konsumen (`marah`, `pasrah`, `hardcomplain`) × 6 giliran agen. Ucapan agen direkam sekali sebagai WAV (suara Fajar atau trainer), termasuk satu giliran hold dan satu giliran agen yang menjawab template.
2. **Harness** `scripts/telefun/cascade-ab.ts` (skrip dev lokal, tidak dipanggil build/CI/runtime) memutar WAV agen yang sama ke (a) Live native dengan catatan TONE + klip nonverbal seperti produksi, dan (b) pipeline cascade. Simpan WAV per giliran, transkrip, dan timing.
3. **Penilaian buta.** Harness mengacak label A/B per pasangan; Fajar menilai 1–5 untuk: ketepatan emosi terhadap target, ketajaman perubahan intensitas antar-giliran (mengikuti arahan), kealamian, pelafalan Indonesia; plus catatan bebas. Kunci label baru dibuka setelah semua nilai masuk.
4. **Metrik objektif:** latensi per tahap (akhir ucapan agen → teks STT final → token LLM pertama → audio TTS pertama), kebocoran tag (tag/arahan yang terdengar diucapkan, dicek dengan mentranskripsi ulang audio konsumen), suara hilang/terputus, jumlah tag yang dibuang parser.
5. **Kriteria menang cascade (usulan):** rata-rata ketepatan emosi ≥ +1,0 dan ketajaman intensitas ≥ +1,0 di atas native, kealamian tidak turun > 0,5, kebocoran tag 0, dan ambang D4 terpenuhi. Hasil + keputusan ditulis di bagian "Hasil" plan ini.

## Tasklist

### Task 0 — Spike latensi dan kualitas (tanpa kode produk)

- [x] Fajar menjawab D1, D2, D4 (2026-12-06).
- [ ] Fajar memutuskan D3 (fallback TTS non-Gemini dan bentuknya). _Tidak dijalankan: gerbang D4 gagal di lengan Gemini._
- [x] Context7: konfirmasi ulang parameter `gemini-3.5-transcribe-live` (sinyal akhir giliran/VAD, `custom_vocabulary`), opsi thinking LLM terpilih, dan batas rate TTS. Simpan kesimpulan singkat di plan.
- [x] Tulis `scripts/telefun/cascade-ab.ts` (simpan di repo, bukan scratchpad, karena scratchpad pernah terhapus). Jalankan pipeline cascade lokal ke API Gemini nyata dengan WAV agen tetap; ukur latensi per tahap dengan LLM `gemini-4-neon` thinking `LOW`, ≥ 20 giliran. Bila D3 menyetujui lengan ElevenLabs, ukur juga TTS itu dengan teks LLM yang sama.
- [ ] Uji whitelist tag per tipe konsumen; catat tag yang terbaca sebagai kata atau merusak suara.
- [ ] Jalankan protokol A/B, kirim paket dengar ke Fajar (folder `~/Downloads/Telefun Sampel Suara/10 Cascade vs Live/`), kumpulkan nilai.
- [x] **STOP** bila ambang D4 tidak tercapai atau cascade tidak memenuhi kriteria menang: tulis hasil di plan, laporkan, jangan lanjut ke Task 1. Kalau lolos: Fajar menetapkan whitelist tag final dan keputusan akhir D3.

### Task 1 — Kontrak tipe dan registri

- [ ] Muat `trainers-superapp-tdd`; Graphify query untuk `isValidTelefunModelTransportPair`, `normalizeTelefunLiveModelSelection`, `TELEFUN_TRANSPORTS` (pemanggil dan dampak).
- [ ] Pastikan `telefun_transport`/`telefun_model_id` tidak dibatasi CHECK/trigger/RLS (baca migrasi + replay lokal). Ada batasan → **STOP**, pindah ke `supabase-migration`.
- [ ] RED E2E: simpan pengaturan dengan pasangan preset cascade lewat API lokal → diterima untuk `admin`, ditolak untuk `trainer` dan role lain; pasangan preset + transport Live ditolak.
- [ ] GREEN: transport, preset, validasi pasangan, normalisasi, validasi role di API.

### Task 2 — Pengaturan Telefun (R1)

- [ ] Muat `ui-ux-pro-max` sebelum mengubah UI; ikuti `docs/design.md`.
- [ ] RED E2E: di tab "Sesi & AI", pilih "Teks + TTS (eksperimen)" → simpan → reload → pilihan bertahan; sesi baru membawa transport cascade; `trainer` dan role lain tidak melihat bagian ini; flag server mati → opsi nonaktif dengan keterangan.
- [ ] GREEN: bagian Mesin suara konsumen, state `telefunSettings.ts`, kesiapan provider `cascadeTts`.

### Task 3 — `GeminiCascadeAdapter` di `apps/telefun` (R2–R4, R8)

- [ ] Context7 untuk SDK/protokol yang dipakai adapter (Live WS transcribe, interactions streaming).
- [ ] RED E2E (`-api.spec` dengan `apps/telefun` lokal + upstream Gemini palsu, pola `telefun-hydrogen-audio-api.spec.ts`): satu panggilan lengkap menghasilkan pesan berbentuk Live (setupComplete, audio, outputTranscription tanpa tag/STYLE, turnComplete); barge-in menghasilkan `interrupted` dan tidak ada audio giliran lama sesudahnya; tag di luar whitelist tidak sampai ke permintaan TTS; TTS gagal → panggilan ditutup dengan pesan R8, tidak ada audio konsumen palsu; flag mati → `unsupported_provider` dengan alasan jelas.
- [ ] GREEN: adapter dengan `CascadeTurnStatus` + satu `transition()`, parser STYLE/tag, pemotong klausa, router branch, env flag.
- [ ] Bila parser/pemotong butuh uji di luar E2E (mis. kasus tag pecah antar-chunk stream), **minta izin Fajar dulu** dengan kontrak yang tidak bisa dibuktikan E2E dan alternatif terkecil.

### Task 4 — Penyesuaian klien (R3, R4)

- [ ] RED E2E dengan `mockTelefunVoiceServer()`: sesi transport cascade tidak memutar klip nonverbal (`nonverbal_clip_played` tidak muncul), catatan TONE tetap terkirim, hold/cue waktu/tagihan diam tetap terkirim, rekaman penuh berisi audio konsumen, label mode tampil di riwayat.
- [ ] GREEN: matikan klip nonverbal untuk transport cascade, label mode di riwayat/Telaah.

### Task 5 — Biaya (R7)

- [ ] RED E2E (`-api.spec`): satu panggilan cascade lokal menulis baris usage untuk STT, LLM, dan TTS dengan `userId`, sesi, dan model yang benar; harga tidak ada → biaya 0, token tetap tercatat.
- [ ] GREEN: perluas `apps/telefun/src/usage.ts` mengikuti pola yang ada; label tahap di Monitoring usage bila totals memerlukannya.

### Task 6 — Uji coba di aplikasi (lokal)

- [ ] Fajar menjalankan ≥ 5 panggilan per tipe konsumen per mode di server lokal (flag menyala lokal), menilai dengan rubrik yang sama.
- [ ] Ekspor sesi uji (read-only): latensi per giliran dari timeline, tag dibuang, error. Tulis hasil + keputusan di bagian "Hasil".
- [ ] Keputusan Fajar: (a) hentikan eksperimen, (b) biarkan tersedia untuk D1 di produksi (butuh izin menyalakan flag), atau (c) jadikan opsi untuk semua role (plan lanjutan).

### Task 7 — Gate akhir

- [ ] `thermo-nuclear` review, `impeccable` audit untuk UI Pengaturan.
- [ ] Root typecheck, lint, build; E2E terfokus semua task (satu per satu); `graphify update .` sekali setelah batch.
- [ ] `push-ready` → commit per perubahan tak terkait, `Verified:` trailer, CHANGELOG. Flag produksi tetap mati sampai Fajar mengizinkan.

## Risiko

- **Latensi** tetap jauh di atas Live (risiko terbesar; sudah gagal sekali pada 2026-10-28). Task 0 sengaja jadi gerbang murah sebelum kode produk.
- **Kebocoran arahan**: LLM menulis tag/STYLE yang lalu dibacakan TTS. Dimitigasi parser whitelist + asersi E2E + metrik kebocoran di A/B.
- **Barge-in terasa lambat** karena pembatalan melewati tiga tahap. Diukur di Task 0 dan Task 6.
- **Biaya**: tiga panggilan AI per giliran, TTS dihitung per audio. Dicatat penuh (R7); angka per menit dilaporkan di Hasil.
- **Kualitas STT** bisa lebih baik dari Live berkat `custom_vocabulary`, atau lebih buruk untuk filler ("ee"). Bandingkan dengan `scripts/telefun/transcript-wer.ts` bila perlu.

## Hasil

### Task 0 — 2026-12-06: gerbang D4 GAGAL, eksperimen berhenti

Run: `pnpm exec tsx scripts/telefun/cascade-ab.ts` (21 giliran = 3 percakapan × 7 giliran agen; marah/pinjol suara Orus, pasrah/asuransi Kore, kritis/kartu-kredit Aoede). Ucapan agen = TTS Puck yang diputar real-time (belum ada rekaman suara asli). Prompt konsumen = `buildTelefunLiveSystemInstruction()` (cue runtime mati) + kontrak output STYLE/tag. Data mentah dan WAV: `~/Downloads/Telefun Sampel Suara/12 Cascade vs Live/` (`results-2026-12-06T14-04-42-479Z.json`, `agent/`, `cascade/`, `live/`; folder `10 …` di plan sudah dipakai spike TONE, jadi dipakai `12`).

"Akhir ucapan agen → audio konsumen pertama", n = 21 per lengan, 0 error:

| Lengan                                                                   | p50       | p90       | min      | max       |
| ------------------------------------------------------------------------ | --------- | --------- | -------- | --------- |
| Cascade (transcribe-live → `gemini-4-neon` LOW → `gemini-3.8-flash-tts`) | 11,28 dtk | 17,76 dtk | 7,50 dtk | 34,00 dtk |
| Live `gemini-3.8-live` (VAD produk 950 ms)                               | 1,18 dtk  | 1,27 dtk  | 0,90 dtk | 2,04 dtk  |
| Ambang D4                                                                | ≤ 2,0 dtk | ≤ 3,5 dtk |          |           |

Rincian tahap cascade:

- **STT** (`gemini-3.5-transcribe-live`, hybrid VAD, hangover klien 500 ms + `audioStreamEnd`): p50 0,84 dtk, p90 0,96 dtk. Akurat untuk "Kontak OJK 157", "iasj.ojk.go.id" berkat `customVocabulary`. Tahap ini layak.
- **LLM `gemini-4-neon` thinking `LOW`**: token pertama p50 6,82 dtk, p90 13,52 dtk, maks 29,93 dtk sejak request; thinking tetap berjalan (p50 393, maks 846 token pikir). Neon sendiri sudah membuat D4 gagal.
- **TTS `gemini-3.8-flash-tts` klausa pertama**: audio pertama p50 2,97 dtk, p90 3,65 dtk, min 2,60 dtk sejak request. **TTS saja sudah di atas p50 2,0 dtk**, jadi mengganti LLM ke model tercepat pun tidak bisa meloloskan D4 dengan TTS ini.
- 0 giliran di bawah 3,5 dtk. Tag yang dibuang parser: 0; underrun potongan kedua: 0; 0 error.
- Kualitas teks: STYLE sesuai tipe dan berubah antar-giliran (marah melunak di t7, kritis menekan saat pertanyaan tidak dijawab); tag hanya dari whitelist (`<exhale>`, `<sigh>`, `<sniffle>`, `<short pause>`).

Belum dilakukan (karena gerbang gagal, sesuai titik STOP): penilaian buta A/B oleh Fajar, cek kebocoran tag dengan transkripsi ulang, lengan ElevenLabs (D3). WAV `cascade/` dan `live/` per giliran tersedia bila Fajar tetap ingin mendengar perbedaan ekspresinya.

Kuota: 63 permintaan TTS (21 audio agen + 42 cascade) + 6 saat smoke = 69 dari batas harian 100.

**Keputusan:** Task 1–7 tidak dikerjakan. Membuka lagi eksperimen ini butuh salah satu: (a) TTS ekspresif dengan audio pertama < ~1 dtk (kandidat D3 diukur dulu dengan skrip ini), plus LLM teks non-thinking; atau (b) Fajar melonggarkan D4 secara eksplisit.
