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
    | SubmittedState
  );

interface SubmittedState {
  /** `discussing` membuka kunci jawaban; sebelum itu kuncinya tidak tampil. */
  status: "submitted" | "discussing";
  decision: "approved" | "rejected";
}
export type SubmittedAttempt = AttemptWork & SubmittedState;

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
  | { type: "open-discussion" };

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
        return { ...state, status: "submitted", decision: "approved" };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "checking" };
      return state;
    case "rejecting":
      return rejectingReducer(state, event);
    case "confirming-rejection":
      if (event.type === "confirm")
        return { ...state, status: "submitted", decision: "rejected" };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "rejecting" };
      return state;
    case "submitted":
      return event.type === "open-discussion"
        ? { ...state, status: "discussing" }
        : state;
    case "discussing":
      return state;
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
  attempt: SubmittedAttempt,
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
  if (answer.reason) {
    const given = attempt.rejections.map(({ reason }) => reason);
    const accepted = [answer.reason, ...(answer.alsoAccepted ?? [])];
    points.push({
      ok:
        attempt.decision === "rejected" &&
        given.includes(answer.reason) &&
        given.every((reason) => accepted.includes(reason)),
      text: `Alasan yang tepat: ${answer.reason}.${
        answer.alsoAccepted
          ? ` Boleh ditambah: ${answer.alsoAccepted.join(", ")}.`
          : ""
      }`,
    });
  }
  return { passed: points.every(({ ok }) => ok), points };
}
