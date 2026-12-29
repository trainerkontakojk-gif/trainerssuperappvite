import type { KlasikRejectionReason, KlasikReview } from "@trainers/types";

/** Satu pengerjaan permohonan; semua transisinya ada di `attemptReducer`. */
export interface RejectionEntry {
  reason: KlasikRejectionReason;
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
    | { status: "confirming-approval"; error?: string }
    | { status: "saving"; choice: "approved" | "rejected" }
    | { status: "rejecting" }
    | { status: "confirming-rejection"; error?: string }
    | SubmittedState
  );

/** Kunci jawaban baru diminta dari server saat pembahasan dibuka. */
type SubmittedState = { decision: "approved" | "rejected" } & (
  | { status: "submitted"; error?: string }
  | { status: "opening-discussion" }
  | { status: "discussing"; review: KlasikReview }
);
export type SubmittedAttempt = AttemptWork & SubmittedState;

export type AttemptEvent =
  | { type: "check-dukcapil" }
  | { type: "approve" }
  | { type: "open-rejection" }
  | { type: "close-rejection" }
  | { type: "add-rejection"; entry: RejectionEntry }
  | { type: "remove-rejection"; reason: KlasikRejectionReason }
  | { type: "reject" }
  | { type: "confirm" }
  | { type: "saved" }
  | { type: "save-failed"; message: string }
  | { type: "cancel-confirmation" }
  | { type: "open-discussion" }
  | { type: "discussion-opened"; review: KlasikReview }
  | { type: "discussion-failed"; message: string };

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
        return {
          dukcapilChecked: state.dukcapilChecked,
          rejections: state.rejections,
          status: "saving",
          choice: "approved",
        };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "checking" };
      return state;
    case "rejecting":
      return rejectingReducer(state, event);
    case "confirming-rejection":
      if (event.type === "confirm")
        return {
          dukcapilChecked: state.dukcapilChecked,
          rejections: state.rejections,
          status: "saving",
          choice: "rejected",
        };
      if (event.type === "cancel-confirmation")
        return { ...state, status: "rejecting" };
      return state;
    case "saving": {
      const work = {
        dukcapilChecked: state.dukcapilChecked,
        rejections: state.rejections,
      };
      if (event.type === "saved")
        return { ...work, status: "submitted", decision: state.choice };
      if (event.type === "save-failed")
        return {
          ...work,
          status:
            state.choice === "approved"
              ? "confirming-approval"
              : "confirming-rejection",
          error: event.message,
        };
      return state;
    }
    case "submitted":
      return event.type === "open-discussion"
        ? { ...state, status: "opening-discussion" }
        : state;
    case "opening-discussion":
      if (event.type === "discussion-opened")
        return { ...state, status: "discussing", review: event.review };
      if (event.type === "discussion-failed")
        return { ...state, status: "submitted", error: event.message };
      return state;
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
