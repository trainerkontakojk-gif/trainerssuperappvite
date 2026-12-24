import type {
  AssignableParticipant,
  SimulationAssignmentSummary,
} from "@trainers/types";

/** Loading and saving in the Penugasan dialog; one status at a time. */
export type AssignmentDialogState =
  | { status: "loading" }
  | { status: "load-failed" }
  | {
      status: "ready" | "saving";
      participants: AssignableParticipant[];
      assignments: SimulationAssignmentSummary[];
      /** Result of the last action, cleared by the next choice. */
      notice: { tone: "info" | "error"; text: string } | null;
    };

export type AssignmentDialogEvent =
  | { type: "reload" }
  | {
      type: "loaded";
      participants: AssignableParticipant[];
      assignments: SimulationAssignmentSummary[];
    }
  | { type: "load-failed" }
  | { type: "choose" }
  | { type: "save" }
  | {
      type: "saved";
      text: string;
      assignments: SimulationAssignmentSummary[];
    }
  | { type: "save-failed"; text: string };

export function assignmentDialogReducer(
  state: AssignmentDialogState,
  event: AssignmentDialogEvent,
): AssignmentDialogState {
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
            assignments: event.assignments,
            notice: { tone: "info", text: event.text },
          }
        : state;
    case "save-failed":
      return state.status === "saving"
        ? {
            ...state,
            status: "ready",
            notice: { tone: "error", text: event.text },
          }
        : state;
  }
}
