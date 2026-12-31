# Telefun: rekaman, penilaian, dan relay suara

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Rekaman yang bisa digeser

Kode: `apps/api/src/lib/telefun-ffmpeg.ts`

FFmpeg utility for remuxing WebM recordings to make them seekable.

Problem: MediaRecorder with timeslice (start(1000)) produces WebM chunks
that when concatenated lose seek metadata (cue points, duration, cluster layout).

Solution: Download the broken WebM from Supabase → remux with FFmpeg → re-upload.

Requirements: FFmpeg must be installed in the API container. `Dockerfile.render` installs it.

## Pekerja penilaian: runtime

Kode: `apps/api/src/workers/telefun-scoring-worker-runtime.ts`

Telefun Scoring Worker — production runtime

Reusable scoring worker runtime. Owns everything the pure batch processor
(`telefun-scoring-worker.ts`) must not:

- fail-fast environment validation (disabled/invalid config exits non-zero
  with a structured log line; the old code silently no-oped);
- the poll loop (one batch at a time — batches never overlap);
- graceful shutdown (stop admission, abort the analysis boundary with a
  bounded deadline = claim timeout, then atomically release/reschedule the
  active claim to retryable state BEFORE exit; no late write, no double AI
  call — the reclaim guard in `complete_telefun_scoring` +
  `checkCachedAssessment` keep that invariant);

The standalone process/health adapter lives in
`telefun-scoring-worker-entrypoint.ts`; embedded API startup imports this
file without acquiring process ownership, signal handlers, or a port.

Env rules (exact names, fail-fast):

```text
  TELEFUN_SCORING_WORKER_ENABLED            "true" enables; anything else exits non-zero
  TELEFUN_SCORING_WORKER_INTERVAL_MS        positive integer in 1000..600000 (required)
  TELEFUN_SCORING_WORKER_BATCH_SIZE         positive integer in 1..50 (required)
  TELEFUN_SCORING_WORKER_CLAIM_TIMEOUT_SECONDS  positive integer (optional, default 600);
                                             also the shutdown deadline for an in-flight job
  TELEFUN_SCORING_WORKER_HEALTH_PORT        integer in 1024..65535 (optional; enables health)
  TELEFUN_INTERNAL_TOKEN                    required when the health server is enabled
```

This file intentionally does NOT import `apps/api/src/lib/env.ts`; worker
env is parsed here only.

## Pekerja penilaian: pemroses batch

Kode: `apps/api/src/workers/telefun-scoring-worker.ts`

Telefun Scoring Worker — pure batch processor

Fetches pending scoring jobs, administratively retires terminal historical
OpenAI rows without a claim, and claims/processes the remaining batch. This
module stays free of environment parsing, process signals, HTTP
and shutdown logic so it can be unit-tested directly; the executable
production runtime (env validation, poll loop, graceful shutdown, internal
health endpoint) lives in telefun-scoring-worker-runtime.ts and is started
via `pnpm start:telefun-scoring-worker`.

Usage programmatically:

```text
  import { processNextBatch } from "./workers/telefun-scoring-worker";
  await processNextBatch();
```

Defaults (unit-harness only): batch size 5, claim timeout from the service
default. The runtime validates and supplies interval/batch/claim-timeout
from the environment instead.

## Relay GPT-Live

Kode: `apps/telefun/src/providers/GptLiveRelayAdapter.ts`

Relays the browser's Gemini-shaped Telefun stream to OpenAI GPT-Live
(`/v1/live/sessions`). GPT-Live is full duplex and has its own protocol: no
VAD settings, no response.create/response.done per reply, and instructions
fixed at start. So runtime cues become appended instructions, tone notes
become quiet context, and the end of a reply is inferred from the audio
stopping. No backend model is configured ("client" delegation), so only
GPT-Live's per-minute voice rate applies.

## Deploy tanpa memutus panggilan

Kode: `apps/telefun/src/rolling-drain.ts`

Rolling-deploy drain for Telefun.

Lifecycle (one explicit union, transitions only here):

```text
  serving  --SIGTERM-->  draining  --idle | deadline | skip-->  stopping
```

While "draining", /health answers 503 so the proxy stops sending new calls,
but the server keeps listening: a call that still arrives is accepted and
handled like any other. The drain first waits `delayMs` (time for the
proxy to notice the failing health check), then waits for open calls to
end, up to `sessionTimeoutMs` more. "stopping" hands over to the existing
graceful shutdown, which closes whatever is still open.

## Batas durasi dan jumlah panggilan

Kode: `apps/telefun/src/call-lines.ts`, `apps/telefun/src/server.ts`

- Durasi: browser mengakhiri panggilan pada durasi yang dipilih (paling lama `TELEFUN_MAX_CALL_MINUTES`). Server punya batas sendiri, `TELEFUN_MAX_CALL_SECONDS`, untuk browser yang tidak melakukannya. Server menutup dengan kode 1000, sehingga browser menyimpan rekaman dan membuka Telaah seperti panggilan yang selesai biasa.
- Jumlah: tiap panggilan memegang satu jalur sejak login diterima sampai sambungannya tertutup. Jalur penuh ditutup dengan kode 4004: sesi ditandai `failed`, baru kemudian jatah latihan dikembalikan. Urutannya penting, supaya sesi yang sudah dikembalikan jatahnya tidak bisa dipakai lagi.
- Sesi yang sama tidak bisa dipakai dua sambungan sekaligus (kode 4005). Penolakan ini tidak mengubah sesi, karena panggilan aslinya masih berjalan.
- Sambungan yang tidak menjawab ping selama 30 detik diputus, supaya laptop yang kehilangan jaringan tidak memegang jalur.
- Hitungan jalur ada di memori satu container. Selama rolling deploy, container lama dan baru menghitung sendiri-sendiri, jadi jumlah sesaat bisa melebihi batas. Kalau Telefun kelak memakai lebih dari satu container, hitungannya harus pindah ke database.

## Batas panjang instruksi

Kode: `apps/telefun/src/server-protocol.ts`

Bound untrusted prompt text before it is ever handed to a provider adapter.
The limit is measured in JavaScript string code units and intentionally keeps
normal Telefun prompts while rejecting unexpectedly large control frames.

Evidence (2026-07, production bug 4002 invalid_instructions on Railway):

- A realistic maximum-size scenario (300-line script, all challenge types,
  realistic pacing) measures 27,032 chars (orchestrator fixture) and
  34,717 chars (re-verified in apps/web telefun-prompt-builder.test.ts).
- The stale 16,000-char limit predated builder growth (commits 16a9510,
  4f70945, 86c3ab5) and rejected real Gemini sessions server-side.
- No provider-side instruction limit for Gemini Live / OpenAI Realtime is
  documented in-repo; 48,000 is our own untrusted-input bound, chosen ~38%
  above the measured realistic maximum to absorb longer scripts and future
  builder growth without another production outage.

## Pemutar rekaman Telaah

Kode: `apps/web/src/routes/telefun/components/TelefunCallPlayer.tsx`

Pemutar rekaman Telaah. Garis waktunya hanya memuat data nyata: gelombang
dari rekaman itu sendiri, posisi putar, jeda hold dari metrik sesi, dan
catatan trainer. Rekaman disenyapkan selama hold: sesi lama ikut merekam
suara agen saat itu, padahal konsumen tidak mendengarnya. Mute tidak
disenyapkan: hanya mikrofon agen yang mati, suara konsumen tetap terekam.

## Memantau status penilaian

Kode: `apps/web/src/routes/telefun/sessionReconciler.ts`

Session-scoped scoring reconciliation after WebRTC finalization.

State machine (plan §C):

```text
  idle
    -> waiting_for_scoring (pending / scoring not started)
    -> processing
    -> completed          -- upsert score+feedback+assessment; stop
    -> failed_retryable   -- show scheduled retry; stop current poll
    -> failed_final       -- explicit retry only; stop
    -> timed_out          -- keep pending truth; allow explicit refresh
```

Polling: immediate fetch, then backoff 2s/5s/10s/15s capped at 15s, with a
120s maximum total active wait (the baseline from plan §C; no adjustment was
needed because the worker claim timeout is also 120s).

Calling `watch` again for the same session refreshes a live or timed-out run
once. After a terminal status it starts a new bounded run, because a new
scoring attempt (for example Telaah ulang) may be in progress.

Polling stops on: unmount (dispose), session deleted (server 404 or explicit
stop), a new session replacing the run, terminal status, or timeout. An
AbortController plus a run token ensure late responses can never resurrect a
deleted row, overwrite another session in Review, write local storage after
unmount, or mutate a new call's state. Polling pauses while offline/hidden
and resumes with a single refetch on online/visible.

## Mencari awal ucapan

Kode: `apps/web/src/routes/telefun/utils/recordingAudio.ts`

Awal ucapan tiap baris transkrip (kunci: `startMs` tercatat). Ucapan agen
dibaca dari rekaman agen saja; ucapan konsumen adalah bunyi rekaman gabungan
saat agen diam. Ucapan dikelompokkan per giliran (jeda di tengah kalimat
tidak memecah giliran), lalu tiap baris mengambil giliran terakhir
pembicaranya yang mulai sebelum waktu tercatat. Baris lanjutan pembicara
yang sama mengambil potongan berikutnya di giliran itu. Tanpa giliran yang
cocok, waktu tercatat dipakai apa adanya.
