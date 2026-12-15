import { useCallback, useRef, useState } from "react";

export const CLEANUP_PENDING_MESSAGE =
  "Panggilan belum tersimpan. Coba lagi untuk mengakhiri.";

/** What a call carries once it is no longer a plain ringing/live call. */
interface CallTrouble {
  /** The transport reported a terminal failure; the call ends as "failed". */
  terminal: boolean;
  /** Alert text; null falls back to the transport's default failure text. */
  message: string | null;
  /** The ringtone finished, so the screen left its ringing look. */
  pickedUp: boolean;
}

/**
 * Lifecycle of one call screen:
 *
 *   ringing ──picked-up──▶ live
 *   ringing | live ──failed──▶ failed
 *   any but ending/ended ──cleanup-pending──▶ end-retry
 *   any but ending/ended ──end-started──▶ ending
 *   ending ──end-failed──▶ end-retry ──end-started──▶ ending
 *   ending ──end-succeeded──▶ ended
 */
export type PhoneCall =
  | { status: "ringing" }
  | { status: "live" }
  | ({ status: "failed" } & CallTrouble & { terminal: true })
  | ({ status: "ending" } & CallTrouble)
  | ({ status: "end-retry" } & CallTrouble)
  | ({ status: "ended" } & CallTrouble);

export type PhoneCallEvent =
  | { type: "started" }
  | { type: "picked-up" }
  /**
   * The transport reported a terminal failure. A null message keeps the
   * current one; `ifFirst` ignores the event once a failure is recorded.
   */
  | { type: "failed"; message: string | null; ifFirst?: boolean }
  /** Release is still pending server-side: retryable, not a capture failure. */
  | { type: "cleanup-pending" }
  | { type: "end-started" }
  | { type: "end-failed" }
  | { type: "end-succeeded" };

export const INITIAL_PHONE_CALL: PhoneCall = { status: "ringing" };

export function callTrouble(call: PhoneCall): CallTrouble {
  switch (call.status) {
    case "ringing":
      return { terminal: false, message: null, pickedUp: false };
    case "live":
      return { terminal: false, message: null, pickedUp: true };
    default:
      return {
        terminal: call.terminal,
        message: call.message,
        pickedUp: call.pickedUp,
      };
  }
}

export function isEndingCall(call: PhoneCall): boolean {
  return call.status === "ending" || call.status === "ended";
}

export function phoneCallReducer(
  call: PhoneCall,
  event: PhoneCallEvent,
): PhoneCall {
  const trouble = callTrouble(call);
  switch (event.type) {
    case "started":
      return INITIAL_PHONE_CALL;
    case "picked-up":
      if (call.status === "ringing") return { status: "live" };
      if (
        (call.status === "failed" || call.status === "end-retry") &&
        !call.pickedUp
      ) {
        return { ...call, pickedUp: true };
      }
      return call;
    case "failed": {
      if (event.ifFirst && trouble.terminal) return call;
      const message = event.message ?? trouble.message;
      if (call.status === "ringing" || call.status === "live") {
        return {
          status: "failed",
          terminal: true,
          message,
          pickedUp: trouble.pickedUp,
        };
      }
      if (call.terminal && call.message === message) return call;
      return { ...call, terminal: true, message };
    }
    case "cleanup-pending":
      if (call.status === "ending" || call.status === "ended") {
        // Disconnect is still awaited; its own result picks the next status.
        return { ...call, message: CLEANUP_PENDING_MESSAGE };
      }
      return {
        status: "end-retry",
        ...trouble,
        message: CLEANUP_PENDING_MESSAGE,
      };
    case "end-started":
      return isEndingCall(call) ? call : { status: "ending", ...trouble };
    case "end-failed":
      return call.status === "ending"
        ? { ...call, status: "end-retry", message: CLEANUP_PENDING_MESSAGE }
        : call;
    case "end-succeeded":
      return call.status === "ending" ? { ...call, status: "ended" } : call;
  }
}

/**
 * The call status for rendering plus a synchronous view of it. Transport
 * callbacks and the end-call guard run between renders, so `dispatch` applies
 * the reducer to the latest status at once and returns it.
 */
export function usePhoneCallLifecycle() {
  const callRef = useRef<PhoneCall>(INITIAL_PHONE_CALL);
  const [call, setCall] = useState<PhoneCall>(INITIAL_PHONE_CALL);
  const dispatch = useCallback((event: PhoneCallEvent) => {
    const next = phoneCallReducer(callRef.current, event);
    if (next !== callRef.current) {
      callRef.current = next;
      setCall(next);
    }
    return next;
  }, []);
  return { call, callRef, dispatch };
}
