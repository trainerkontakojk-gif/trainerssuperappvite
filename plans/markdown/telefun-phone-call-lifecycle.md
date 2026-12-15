# Telefun call screen: one explicit call lifecycle

Status: **done** (2026-12-15). Lane **C**: client lifecycle refactor in one component. No API, type contract, schema, provider or visual change.

## Requirement

`AGENTS.md` names `apps/web/src/routes/telefun/components/PhoneInterface.tsx` as the legacy boolean-flag lifecycle. The call lifecycle was spread over five state flags (`isRinging`, `terminalFailure`, `error`, `isDisconnecting`, `cleanupRetryable`) and four refs that mirrored them for async callbacks (`terminalFailureRef`, `isDisconnectingRef`, `endCallStartedRef`, `failedCleanupCompleteRef`). Replace them with one status union and one transition function, **without changing observable behaviour**.

## Design

- `apps/web/src/routes/telefun/components/phoneCallLifecycle.ts`: `PhoneCall` union `ringing | live | failed | ending | end-retry | ended`, `PhoneCallEvent` union and the pure `phoneCallReducer`.
  - `ringing` → `live` on pickup (the ringtone finished).
  - A terminal failure, or a pending-cleanup notice, leaves `ringing`/`live` for `failed` or `end-retry`. Those states still record whether the phone was picked up, because the screen keeps its ringing look until the ringtone ends.
  - `ending` is entered once (the double-end guard), returns to `end-retry` when disconnect fails, and moves to `ended` when it succeeds. A failure reported during `ending` marks it terminal so the end reason becomes `failed`.
- `usePhoneCallLifecycle()` keeps the current status in a ref next to the render state and applies every event through the same reducer. Transport callbacks and the end-call guard read the status synchronously; nothing else writes it.
- The transport's own status label (`Menghubungkan...`, `Tersambung`, `Selesai`, …) stays display data (`transportStatus`). It is shown only after pickup, as before.
- Not lifecycle, left as is: mute, hold, AI speaking, volume, playback-blocked, the greeting cue reducer, and the `retryStartedRef` re-entrancy guard for the route's retry action.

## Known differences (accepted, review P3)

- A "cleanup pending" notice that arrives while disconnect is still awaited now only updates the alert text. The old code also rendered a disabled "Coba lagi mengakhiri panggilan" button until disconnect returned; the button now appears only when disconnect actually fails (`end-retry`), as before.
- A failure reported after a non-failed call has already ended no longer holds that call's recording back forever: `ended` delivers it. The old `failedCleanupCompleteRef` was set only for calls that ended as failed.
- Callbacks from a session replaced by a StrictMode remount are ignored. After a real unmount a terminal failure is still recorded, so a failed recording stays held back as before.

## Tasklist

- [x] Baseline on unchanged code: `telefun-call.spec.ts` + `telefun-audio-fidelity-lifecycle.spec.ts` → 27 passed, 1 failed (`cancelling during audio resume cannot resurrect a WebSocket or microphone`, connection count 1 instead of 0). The same test passed alone on unchanged code, so it is flaky (it was the first test of a cold run); not part of this change.
- [x] Reducer + hook; `PhoneInterface` derives `isRinging`, `isDisconnecting`, `terminalFailure`, `error`, `cleanupRetryable` from the status.
- [x] After the refactor: the same two specs → 28 passed; `telefun-mic-device`, `telefun-agent-silence`, `telefun-nonverbal` → 13 passed.
- [x] `AGENTS.md`: drop `PhoneInterface.tsx` as the legacy example; name the reducer-behind-a-ref variant.
