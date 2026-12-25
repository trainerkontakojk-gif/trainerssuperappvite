import { useCallback, useEffect, useRef } from "react";
import {
  LIVE_PDKT_HEARTBEAT_MS,
  LIVE_PDKT_MAX_REPLY,
  type LivePdktActivity,
  type LivePdktStep,
} from "@trainers/types";
import { liveRoomsApi } from "@/lib/live-rooms";

const REPORT_MS = 1_500;
/** How soon a room opened later than this email is noticed. */
const ASK_MS = 15_000;
const TYPING_MS = 4_000;
const REREADING_MS = 6_000;

export interface LivePdktSignals {
  /** Paragraph on screen, from 1; null when the whole email fits. */
  section?: number | null;
  text?: string;
  confirming?: boolean;
}

/**
 * Tells a live viewing room what happens on this screen
 * (plans/markdown/ruang-nonton-live.md, tahap 2). The draft leaves the device
 * only after the server said a room is showing this email.
 */
export function useLivePdktReport({
  mailboxId,
  participantId,
  replying,
}: {
  /** null when nothing here can be watched. */
  mailboxId: string | null;
  participantId: string | null;
  replying: boolean;
}): (signals: LivePdktSignals) => void {
  const now = useRef({
    replying,
    section: null as number | null,
    text: "",
    confirming: false,
    typedAt: 0,
    scrolledAt: 0,
  });

  useEffect(() => {
    // Opening or leaving the editor is neither typing nor rereading.
    Object.assign(now.current, {
      replying,
      section: null,
      confirming: false,
      typedAt: 0,
      scrolledAt: 0,
      ...(replying ? {} : { text: "" }),
    });
  }, [replying, mailboxId]);

  useEffect(() => {
    if (!mailboxId) return;
    let stopped = false;
    let live = false;
    let sent = "";
    let sentAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const current = (): LivePdktActivity => {
      const state = now.current;
      const recent = (at: number, ms: number) => Date.now() - at < ms;
      const step: LivePdktStep = !state.replying
        ? "membaca"
        : state.confirming
          ? "memeriksa"
          : recent(state.typedAt, TYPING_MS)
            ? "menulis"
            : recent(state.scrolledAt, REREADING_MS)
              ? "membaca-ulang"
              : state.text.trim()
                ? "jeda"
                : "memikirkan";
      return {
        step,
        section:
          step === "membaca" || step === "membaca-ulang" ? state.section : null,
        text: state.text.slice(0, LIVE_PDKT_MAX_REPLY),
      };
    };
    const tick = async () => {
      let delay = live ? REPORT_MS : ASK_MS;
      if (!document.hidden) {
        const activity = live ? current() : null;
        const next = JSON.stringify(activity);
        if (
          !live ||
          next !== sent ||
          Date.now() - sentAt >= LIVE_PDKT_HEARTBEAT_MS
        ) {
          try {
            const before = live;
            ({ live } = await liveRoomsApi.reportPdkt({
              mailboxId,
              participantId,
              activity,
            }));
            sent = next;
            sentAt = Date.now();
            // Just found out a room is watching: show it right away.
            delay = live ? (before ? REPORT_MS : 0) : ASK_MS;
          } catch {
            // Only the audience notices; the practice itself goes on.
            delay = ASK_MS;
          }
        }
      }
      if (!stopped) timer = setTimeout(() => void tick(), delay);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [mailboxId, participantId]);

  return useCallback((signals: LivePdktSignals) => {
    const state = now.current;
    if (signals.text !== undefined && signals.text !== state.text) {
      state.text = signals.text;
      state.typedAt = Date.now();
    }
    if (signals.section !== undefined && signals.section !== state.section) {
      state.section = signals.section;
      state.scrolledAt = Date.now();
    }
    if (signals.confirming !== undefined) state.confirming = signals.confirming;
  }, []);
}

/** The paragraph being read in a scrolling email, or null when it all fits. */
export function sectionOnScreen(scroller: HTMLElement): number | null {
  const { scrollHeight, clientHeight, scrollTop } = scroller;
  if (scrollHeight - clientHeight < 8) return null;
  const parts = [...scroller.querySelectorAll<HTMLElement>("[data-bagian]")];
  if (parts.length === 0) return null;
  // The reading line moves from the top edge to the bottom edge with the
  // scroll, so the first and the last paragraph can both be reached.
  const box = scroller.getBoundingClientRect();
  const line =
    box.top + clientHeight * (scrollTop / (scrollHeight - clientHeight));
  const index = parts.findIndex(
    (part) => part.getBoundingClientRect().bottom >= line,
  );
  return index === -1 ? parts.length : index + 1;
}
