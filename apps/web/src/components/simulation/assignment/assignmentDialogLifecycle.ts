import type {
  AssignableParticipant,
  SimulationAssignmentSummary,
} from "@trainers/types";

/**
 * Loading and saving in the Penugasan dialogs; one status at a time. `A` is
 * what each participant already has.
 */
export type AssignmentDialogState<A = SimulationAssignmentSummary[]> =
  | { status: "loading" }
  | { status: "load-failed" }
  | {
      status: "ready" | "saving";
      participants: AssignableParticipant[];
      assignments: A;
      /** Result of the last action, cleared by the next choice. */
      notice: {
        tone: "info" | "error";
        text: string;
        /** The action can be finished with this token instead of redone. */
        retryToken?: string;
      } | null;
    };

export type AssignmentDialogEvent<A = SimulationAssignmentSummary[]> =
  | { type: "reload" }
  | {
      type: "loaded";
      participants: AssignableParticipant[];
      assignments: A;
    }
  | { type: "load-failed" }
  | { type: "choose" }
  | { type: "save" }
  | {
      type: "saved";
      text: string;
      tone?: "info" | "error";
      /** Omitted when the new state could not be read back. */
      assignments?: A;
    }
  | { type: "save-failed"; text: string; retryToken?: string };

export function assignmentDialogReducer<A = SimulationAssignmentSummary[]>(
  state: AssignmentDialogState<A>,
  event: AssignmentDialogEvent<A>,
): AssignmentDialogState<A> {
  switch (event.type) {
    case "reload":
      return state.status === "load-failed" ? { status: "loading" } : state;
    case "loaded":
      return state.status === "loading"
        ? {
            status: "ready",
            participants: event.participants,
            assignments: event.assignments,
            notice: null,
          }
        : state;
    case "load-failed":
      return state.status === "loading" ? { status: "load-failed" } : state;
    case "choose":
      return state.status === "ready" && state.notice
        ? { ...state, notice: null }
        : state;
    case "save":
      return state.status === "ready"
        ? { ...state, status: "saving", notice: null }
        : state;
    case "saved":
      return state.status === "saving"
        ? {
            ...state,
            status: "ready",
            assignments: event.assignments ?? state.assignments,
            notice: { tone: event.tone ?? "info", text: event.text },
          }
        : state;
    case "save-failed":
      return state.status === "saving"
        ? {
            ...state,
            status: "ready",
            notice: {
              tone: "error",
              text: event.text,
              retryToken: event.retryToken,
            },
          }
        : state;
  }
}
