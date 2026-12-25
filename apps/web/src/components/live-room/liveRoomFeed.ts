import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  LIVE_ROOM_POLL_MS,
  type LiveRoomUpdate,
  type LiveRoomView,
} from "@trainers/types";
import { ApiError } from "@/lib/api";

const RETRY_MS = 5_000;

export type LiveRoomFeed<T extends LiveRoomUpdate> =
  | { status: "memuat" }
  /** Nothing to show yet and the server did not answer; still retrying. */
  | { status: "gagal" }
  /** The server said no; polling stops until `retry`. */
  | { status: "ditolak"; code: string; message: string }
  | {
      status: "tampil" | "terputus";
      data: T;
      view: LiveRoomView;
      /** Device clock minus server clock, in ms. */
      clockOffset: number;
    };

type FeedEvent<T extends LiveRoomUpdate> =
  | { type: "restart" }
  | { type: "update"; data: T; at: number }
  | { type: "lost" }
  | { type: "refused"; code: string; message: string };

export function liveRoomFeedReducer<T extends LiveRoomUpdate>(
  state: LiveRoomFeed<T>,
  event: FeedEvent<T>,
): LiveRoomFeed<T> {
  switch (event.type) {
    case "restart":
      return { status: "memuat" };
    case "refused":
      return { status: "ditolak", code: event.code, message: event.message };
    case "lost":
      return "view" in state
        ? { ...state, status: "terputus" }
        : { status: "gagal" };
    case "update": {
      const view = event.data.view ?? ("view" in state ? state.view : null);
      return view
        ? {
            status: "tampil",
            data: event.data,
            view,
            clockOffset: event.at - Date.parse(event.data.now),
          }
        : state;
    }
  }
}

/** A refusal the person must act on, not a hiccup to retry quietly. */
function isRefusal(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.code.startsWith("LIVE_ROOM_") &&
    !error.code.endsWith("_FAILED")
  );
}

/** Polls one room while the tab is visible. `load` must be stable. */
export function useLiveRoomFeed<T extends LiveRoomUpdate>(
  load: (version?: string) => Promise<T>,
) {
  const [state, dispatch] = useReducer(liveRoomFeedReducer<T>, {
    status: "memuat",
  });
  const pollNow = useRef<() => void>(() => {});

  const start = useCallback(() => {
    let stopped = false;
    let busy = false;
    let again = false;
    let version: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      clearTimeout(timer);
      if (stopped || document.hidden) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      let delay = LIVE_ROOM_POLL_MS;
      try {
        const data = await load(version);
        if (stopped) return;
        version = data.version;
        dispatch({ type: "update", data, at: Date.now() });
        if (data.view?.status === "ditutup") stopped = true;
      } catch (error) {
        if (stopped) return;
        if (isRefusal(error)) {
          stopped = true;
          dispatch({
            type: "refused",
            code: error.code,
            message: error.message,
          });
        } else {
          dispatch({ type: "lost" });
          delay = RETRY_MS;
        }
      } finally {
        busy = false;
      }
      if (stopped) return;
      timer = setTimeout(() => void poll(), again ? 0 : delay);
      again = false;
    };

    const onVisible = () => void poll();
    pollNow.current = onVisible;
    document.addEventListener("visibilitychange", onVisible);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const stop = useRef<() => void>(() => {});
  const retry = useCallback(() => {
    stop.current();
    dispatch({ type: "restart" });
    stop.current = start();
  }, [start]);
  useEffect(() => {
    dispatch({ type: "restart" });
    stop.current = start();
    return () => stop.current();
  }, [start]);

  /** After an action, show its result without waiting for the next poll. */
  const refresh = useCallback(() => pollNow.current(), []);
  return { state, retry, refresh };
}
