import type { RejectionReason, VerificationCase } from "./cases";

/** Satu pengerjaan permohonan; semua transisinya ada di `attemptReducer`. */
export interface RejectionEntry {
  reason: RejectionReason;
  note: string;
}

interface AttemptWork {
  dukcapilChecked: boolean;
  /** Disimpan saat formulir penolakan ditutup, supaya tidak perlu diketik lagi. */
  rejections: readonly RejectionEntry[];
}

export type AttemptState = AttemptWork &
  (
    | { status: "checking" }
    | { status: "confirming-approval" }
    | { status: "rejecting" }
    | { status: "confirming-rejection" }
    | { status: "reviewed"; decision: "approved" | "rejected" }
  );

export type AttemptEvent =
  | { type: "check-dukcapil" }
  | { type: "approve" }
  | { type: "open-rejection" }
  | { type: "close-rejection" }
  | { type: "add-rejection"; entry: RejectionEntry }
  | { type: "remove-rejection"; reason: RejectionReason }
  | { type: "reject" }
  | { type: "confirm" }
  | { type: "cancel-confirmation" }
  | { type: "retry" };

export const NEW_ATTEMPT: AttemptState = {
  status: "checking",
  dukcapilChecked: false,
  rejections: [],
};

export function attemptReducer(
  state: AttemptState,
  event: AttemptEvent,
): AttemptState {
  switch (state.status) {
    case "checking":
      if (event.type === "check-dukcapil")
        return { ...state, dukcapilChecked: true };
      if (event.type === "approve")
        return { ...state, status: "confirming-approval" };
      if (event.type === "open-rejection")
        return { ...state, status: "rejecting" };
      return state;
    case "confirming-approval":
      if (event.type === "confirm")
        return { ...state, status: "reviewed", decision: "approved" };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "checking" };
      return state;
    case "rejecting":
      return rejectingReducer(state, event);
    case "confirming-rejection":
      if (event.type === "confirm")
        return { ...state, status: "reviewed", decision: "rejected" };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "rejecting" };
      return state;
    case "reviewed":
      return event.type === "retry" ? NEW_ATTEMPT : state;
  }
}

function rejectingReducer(
  state: Extract<AttemptState, { status: "rejecting" }>,
  event: AttemptEvent,
): AttemptState {
  switch (event.type) {
    case "check-dukcapil":
      return { ...state, dukcapilChecked: true };
    case "close-rejection":
      return { ...state, status: "checking" };
    case "add-rejection":
      return {
        ...state,
        rejections: [
          ...state.rejections.filter(
            ({ reason }) => reason !== event.entry.reason,
          ),
          event.entry,
        ],
      };
    case "remove-rejection":
      return {
        ...state,
        rejections: state.rejections.filter(
          ({ reason }) => reason !== event.reason,
        ),
      };
    case "reject":
      return state.rejections.length > 0
        ? { ...state, status: "confirming-rejection" }
        : state;
    default:
      return state;
  }
}

export interface AttemptReview {
  passed: boolean;
  points: readonly { ok: boolean; text: string }[];
}

/** Bandingkan pengerjaan dengan kunci jawaban permohonan. */
export function reviewAttempt(
  attempt: Extract<AttemptState, { status: "reviewed" }>,
  { answer, dukcapil }: VerificationCase,
): AttemptReview {
  const expected = answer.reason ? "rejected" : "approved";
  const points = [
    {
      ok: attempt.decision === expected,
      text: answer.reason
        ? "Permohonan ini seharusnya ditolak."
        : "Permohonan ini seharusnya disetujui.",
    },
  ];
  if (dukcapil)
    points.push({
      ok: attempt.dukcapilChecked,
      text: attempt.dukcapilChecked
        ? "Verifikasi Dukcapil sudah dijalankan."
        : "Verifikasi Dukcapil belum dijalankan sebelum memutuskan.",
    });
  if (answer.reason)
    points.push({
      ok:
        attempt.decision === "rejected" &&
        attempt.rejections.length === 1 &&
        attempt.rejections[0].reason === answer.reason,
      text: `Alasan yang tepat: ${answer.reason}.`,
    });
  return { passed: points.every(({ ok }) => ok), points };
}
