# Telefun: OpenAI Realtime and Eleven Realtime behind the Telefun server

Lane D (cross-module architecture, provider secrets, AI billing). Requested by Fajar on 2026-12-10 after the backup-provider study: "tambahkan dulu modelnya saja dulu. Untuk API key nanti ditambah", over WebSocket rather than WebRTC.

## Requirement

1. Admins can pick four more Telefun models: OpenAI Realtime 2.1, OpenAI Realtime 2.1 Mini, Eleven Realtime Mini and Eleven Realtime Max. Gemini 3.8 Live stays the default.
2. The browser keeps one path: it talks to the Telefun server exactly as it does for Gemini. The Telefun server holds the provider key and talks to the provider over a server-side WebSocket. No provider key ever reaches the browser. No WebRTC.
3. Without a key on the server, a call on one of these models is refused before any provider connection, with a clear Indonesian message in the call screen. Gemini calls are unaffected.
4. Same consumer prompt, same transcript cleanup, same 15-minute cap, same hold and silence cues as Gemini.
5. Usage is logged to `ai_usage_logs` per call. OpenAI: from `response.done` token usage at the model's rates (DB pricing row if present, otherwise the published rates in `packages/types/src/ai-pricing.ts`). ElevenLabs: its WebSocket reports no usage, so cost is the published $0.08 per connected minute, marked as such in `raw_usage_metadata`; token cost is not included and the row says so.
6. Historical OpenAI Realtime rows (`gpt-realtime-*` ids, `openai-audio`/`openai-webrtc` transports) stay retired: new models use new registry ids (`openai-realtime-2.1`, ...), mapped to the vendor model id on the server.

## Design

- `packages/types`: `AIProvider` gains `elevenlabs`. Four registry entries in `TELEFUN_LIVE_MODELS` with `realtime.transport = "gemini-live"` (the browser-to-Telefun wire protocol) and `realtime.relay = { providerModelId }`. Fallback rates in `ai-pricing.ts`.
- `apps/telefun/src/providers/RealtimeRelayAdapter.ts`: one adapter for both vendors (Eleven Realtime speaks the OpenAI Realtime protocol). It
  - opens `wss://api.openai.com/v1/realtime?model=<id>` (Bearer) or `wss://api.elevenlabs.io/v1/convai/realtime` (`xi-api-key`, model in `session.update`);
  - sends one `session.update` built from the validated configure message (instructions, Indonesian transcription, VAD: `server_vad` for OpenAI, `semantic_vad` for ElevenLabs, voice mapped from the Gemini voice's gender, `max_duration_seconds` 1200 for ElevenLabs);
  - translates browser Gemini messages: audio chunks (16 kHz; resampled to 24 kHz for OpenAI) to `input_audio_buffer.append`; control cues (`realtimeInput.text`) to a user text item plus `response.create`; tone notes (`clientContent`, turnComplete false) to a user text item only; `setup` is answered with `setupComplete` once `session.updated` arrives;
  - translates provider events back to Gemini shapes the browser already plays: audio deltas to `serverContent.modelTurn` inline audio, transcripts to `inputTranscription`/`outputTranscription`, `speech_started` during AI speech to `interrupted`, `response.done` to `turnComplete`;
  - strips ElevenLabs audio tags (`[sigh]`) from transcripts; sends an empty audio append every 40 s of client silence to ElevenLabs (it closes idle sessions after 60 s, e.g. during hold);
  - no reconnect: a provider drop ends the call with 1011, like the Gemini adapter after its retries.
- `provider-router.ts`: routes `gemini` to the Gemini adapter, `openai`/`elevenlabs` to the relay adapter, and returns `provider_api_key_missing` when the key is not configured.
- `server.ts`: per-provider usage accumulator; OpenAI usage via `usage-openai.ts` (`flushOpenAIRealtimeUsage`, now with fallback rates); ElevenLabs via a new per-minute writer.
- `env-schema.ts`: `ELEVENLABS_API_KEY`, optional `ELEVENLABS_REALTIME_VOICE_MALE`/`_FEMALE` (premade voice ids by default), and test-only `OPENAI_REALTIME_URL`/`ELEVENLABS_REALTIME_URL` overrides that accept `wss://` or loopback `ws://` only.
- Web: the Model AI list shows all Telefun models; the close reason `provider_api_key_missing` becomes a readable message.

## Tasklist

1. RED: `apps/web/e2e/telefun-relay-providers-api.spec.ts` (real Telefun server, fake OpenAI and ElevenLabs WebSocket servers on loopback, Supabase stub): session setup, audio resampling, cue translation, transcript, usage row, missing-key refusal.
2. Types + pricing.
3. Relay adapter + router + server wiring + env.
4. Web model list + close message.
5. Docs (`docs/telefun.md`), CHANGELOG, CI project list.
6. Gates: focused E2E, telefun/web/types typecheck + lint, root typecheck/lint/build, thermo-nuclear review.

## Out of scope

Setting the keys in Render (Fajar adds them later), pricing rows in the prod DB (fallback rates cover it), blind quality testing.
