/**
 * The calls this process is carrying, one line per practice session.
 * Counts only this container: during a rolling deploy the old and the new one
 * each have their own lines (docs/catatan-teknis/telefun.md).
 */
export type CallLineResult =
  | { ok: true; release: () => void }
  | { ok: false; reason: "full" | "already_connected" };

export function createCallLines(maxCalls: number) {
  const sessions = new Set<string>();
  return {
    claim(sessionId: string): CallLineResult {
      if (sessions.has(sessionId)) {
        return { ok: false, reason: "already_connected" };
      }
      if (sessions.size >= maxCalls) return { ok: false, reason: "full" };
      sessions.add(sessionId);
      let released = false;
      return {
        ok: true,
        release: () => {
          if (released) return;
          released = true;
          sessions.delete(sessionId);
        },
      };
    },
    count: () => sessions.size,
  };
}
