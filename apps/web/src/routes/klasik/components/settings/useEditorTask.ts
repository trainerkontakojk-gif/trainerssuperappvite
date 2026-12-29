import { useReducer } from "react";
import { apiErrorMessage } from "../../../../lib/api";

/** Satu permintaan ke server pada satu waktu selama editor terbuka. */
export type EditorTask<Action extends string> =
  | { status: "idle" }
  | { status: "busy"; action: Action }
  | { status: "failed"; action: Action; message: string };
type TaskEvent<Action extends string> =
  | { type: "start"; action: Action }
  | { type: "done" }
  | { type: "fail"; message: string };

function taskReducer<Action extends string>(
  state: EditorTask<Action>,
  event: TaskEvent<Action>,
): EditorTask<Action> {
  if (event.type === "start")
    return state.status === "busy"
      ? state
      : { status: "busy", action: event.action };
  if (state.status !== "busy") return state;
  return event.type === "done"
    ? { status: "idle" }
    : { status: "failed", action: state.action, message: event.message };
}

export function useEditorTask<Action extends string>() {
  const [task, dispatch] = useReducer(taskReducer<Action>, { status: "idle" });
  /** Hasilnya, atau undefined bila gagal; pesannya ada di `task`. */
  const run = async <T>(
    action: Action,
    fallback: string,
    request: () => Promise<T>,
  ): Promise<T | undefined> => {
    dispatch({ type: "start", action });
    try {
      const result = await request();
      dispatch({ type: "done" });
      return result;
    } catch (error) {
      dispatch({ type: "fail", message: apiErrorMessage(error, fallback) });
      return undefined;
    }
  };
  return { task, run };
}
