# Telefun

> **Runtime status:** Telefun runs on Gemini Live by default, plus the
> server-relayed OpenAI/ElevenLabs models described below. The default
> selectable model is `gemini-3.8-live`. Select Gemini 4 Live (preview) or Gemini 3.1
> Flash Live under **Pengaturan → Sesi & AI → Model AI**.
> `gemini-3.0-flash-live-preview` was shut down by Google
> (setup closes with `1008 not found`); it is readonly history in
> `TELEFUN_RETIRED_GEMINI_LIVE_MODELS`, and a saved 3.0 choice falls back to
> 3.8 with the "legacy model" warning.
> The legacy GPT/OpenAI Realtime path (browser WebRTC, `gpt-realtime-*`
> registry ids, `openai-audio`/`openai-webrtc` transports) stays retired: no
> configuration, cohort, cached browser bundle, or request can start it.
>
> Since 2026-12-10 the Telefun server can instead **relay** a call to OpenAI
> Realtime (`openai-realtime-2.1`, `openai-realtime-2.1-mini`) or Eleven
> Realtime (`elevenlabs-realtime-v1-max`, `elevenlabs-realtime-v1-mini`). The
> browser keeps the same Gemini-shaped WebSocket stream to Telefun;
> `apps/telefun/src/providers/RealtimeRelayAdapter.ts` translates it to the
> vendor's OpenAI-Realtime-protocol WebSocket and back (audio resampled
> 16→24 kHz for OpenAI, cues become user text items, vendor audio and
> transcripts become `serverContent`). OpenAI transcribes the agent's speech
> with `gpt-live-transcribe` (`languages: ["id"]`;
> `gpt-4o-mini-transcribe` shuts down 2027-02-26). Keys stay on the server
> (`OPENAI_API_KEY`, `ELEVENLABS_API_KEY`); without one, configuration closes
> with 4002 `provider_api_key_missing` before any vendor connection and the
> call screen explains it. Usage: OpenAI from `response.done` tokens
> (published rates in `OPENAI_REALTIME_FALLBACK_PRICING` when
> `ai_pricing_settings` has no row); ElevenLabs reports no tokens, so calls are
> logged at $0.08 per connected minute with `token_cost_included: false`.
> Optional `ELEVENLABS_REALTIME_VOICE_MALE`/`_FEMALE` pick the voice ids.
>
> OpenAI GPT-Live (`openai-gpt-live-1.2` and `openai-gpt-live-1.1`, full
> duplex; 1.2 added 2026-12-19 with the same protocol and audio rate) uses the same
> `OPENAI_API_KEY` but its own protocol at `/v1/live/sessions`, handled by
> `GptLiveRelayAdapter.ts`: a strict `session.start` (model, instructions,
> 24 kHz PCM, voice, `delegation: client` = no backend model), runtime cues
> as `session.instructions.append`, tone notes as `session.thinking.append`.
> GPT-Live sends no end-of-reply event, so the relay ends the consumer's turn
> after 700 ms without output audio, and it has no barge-in event. Usage is
> $0.05 per voice minute: the longer of GPT-Live's reported seconds and the
> connected time. Voices: `OPENAI_GPT_LIVE_VOICE_MALE`/`_FEMALE` (defaults
> `meridian`/`marin`; GPT-Live publishes no preset genders). Indonesian is
> not officially listed for GPT-Live as of 2026-12-10.
> E2E: `apps/web/e2e/telefun-relay-providers-api.spec.ts`.

Telefun is a voice-simulation module for every signed-in account (the `/telefun`
route uses `requireAuth`). Admin and trainer accounts also set up scenarios and
assign them to official participants (`docs/architecture.md`, "Penugasan melekat
ke peserta"). It uses a React browser client, the Hono API for
settings/history/recordings, and the Telefun WebSocket service for the live call.

Recordings are scored in the API, not in the Telefun service. Since 2026-12-24
the default scorer is GPT 6.3 Astra with GPT 6.1 Terra writing the report, and
Gemini stays selectable under Monitoring → Model; the flow and score contract
are in [`TELEFUN_ASSESSMENT_CONTRACT.md`](TELEFUN_ASSESSMENT_CONTRACT.md).

The call model has a shared default, set by admin or trainer under Monitoring →
Model ("Panggilan Telefun", task `telefun_live`). A user may pick another model
for their own account until the default changes again; `GET /telefun/settings`
resolves this with `telefunModelDefaultRevision`. Existing assignments keep the
model saved with them.

## Pemeriksaan transkrip dengan TinyASR

Pengukuran tambahan, mati secara bawaan. Sakelarnya ada di **Pengaturan Telefun → Sesi & AI** dan hanya bisa diubah akun dengan izin `monitoring.models.write`. Hasilnya tidak mengubah nilai, transkrip, atau telaah.

- Pilihan berlaku untuk sesi baru. Trigger menyalin pilihan terbaru ke `telefun_history.tinyasr_enabled` saat sesi dibuat; sesi lama memakai pilihan semula.
- `GET` dan `PUT /api/v1/ai/monitoring/telefun-tinyasr-policy` membaca dan mengubah pilihan. Setiap perubahan menambah satu baris di `telefun_tinyasr_policy` (pengubah dan waktu); tabel ini hanya bisa dibuka `service_role`.
- Setelah penilaian berhasil, API mentranskrip suara agen dengan TinyASR di server sendiri dan membandingkannya dengan transkrip panggilan (`apps/api/src/lib/telefun-tinyasr.ts`). Satu proses API menjalankan satu pembanding; sesi dilewati saat pembanding sibuk, dan pembanding dihentikan setelah 90 detik.
- Hasilnya hanya jumlah kata di log API. Angka itu tidak mengukur ketepatan transkrip.
- Programnya ikut di image backend (`/opt/tinyasr/run`; `TELEFUN_TINYASR_BIN` untuk lokasi lain). `.github/workflows/telefun-tinyasr.yml` menguji image Linux-nya.

Rancangan dan syarat sebelum dinyalakan: `plans/markdown/telefun-tinyasr.md`.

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

## Prompt konsumen

Semua panggilan memakai prompt ringkas (`compactPromptBuilder.ts`). Prompt lama (`promptBuilder.ts`) disimpan sebagai jalan kembali: admin dan trainer bisa memakainya untuk satu panggilan lewat `/telefun?prompt=lama`. Tiap sesi baru menyimpan versinya di `persona_config.promptVariant` (`ringkas` atau `lama`). Untuk kembali ke prompt lama di semua panggilan, revert PR yang menjadikan prompt ringkas bawaan.
