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
