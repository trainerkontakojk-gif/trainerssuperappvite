/**
 * Rolling-deploy drain for Telefun.
 *
 * Lifecycle (one explicit union, transitions only here):
 *   serving  --SIGTERM-->  draining  --idle | deadline | skip-->  stopping
 *
 * While "draining", /health answers 503 so the proxy stops sending new calls,
 * but the server keeps listening: a call that still arrives is accepted and
 * handled like any other. The drain first waits `delayMs` (time for the
 * proxy to notice the failing health check), then waits for open calls to
 * end, up to `sessionTimeoutMs` more. "stopping" hands over to the existing
 * graceful shutdown, which closes whatever is still open.
 */
export type TelefunLifecycle = "serving" | "draining" | "stopping";
export type DrainEnd = "disabled" | "idle" | "deadline" | "skipped";

export interface RollingDrainOptions {
  delayMs: number;
  sessionTimeoutMs: number;
  activeCalls: () => number;
  log?: (line: string) => void;
  pollMs?: number;
  now?: () => number;
  setTimeout?: (handler: () => void, ms: number) => unknown;
  clearTimeout?: (timer: unknown) => void;
}

export interface RollingDrain {
  state: () => TelefunLifecycle;
  /** Starts the drain once; resolves when shutdown should run. */
  drain: () => Promise<DrainEnd>;
  /** Ends a running drain at once (a second signal); no-op otherwise. */
  skip: () => void;
}

export function createRollingDrain(options: RollingDrainOptions): RollingDrain {
  const log = options.log ?? ((line: string) => console.log(line));
  const pollMs = options.pollMs ?? 500;
  const now = options.now ?? (() => Date.now());
  const setTimer =
    options.setTimeout ?? ((handler, ms) => setTimeout(handler, ms));
  const clearTimer =
    options.clearTimeout ??
    ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));

  let lifecycle: TelefunLifecycle = "serving";
  let running: Promise<DrainEnd> | null = null;
  let finish: ((end: DrainEnd) => void) | null = null;

  function transition(to: TelefunLifecycle): void {
    const allowed =
      (lifecycle === "serving" && to === "draining") ||
      (lifecycle === "serving" && to === "stopping") ||
      (lifecycle === "draining" && to === "stopping");
    if (!allowed) return;
    lifecycle = to;
  }

  function drain(): Promise<DrainEnd> {
    if (running) return running;
    if (options.delayMs <= 0 && options.sessionTimeoutMs <= 0) {
      transition("stopping");
      running = Promise.resolve("disabled");
      return running;
    }
    transition("draining");
    const startedAt = now();
    const deadline = startedAt + options.delayMs + options.sessionTimeoutMs;
    log(
      `[Telefun] Draining: health now 503, ${options.activeCalls()} open call(s), ` +
        `delay ${options.delayMs} ms, wait for calls up to ${options.sessionTimeoutMs} ms`,
    );

    running = new Promise<DrainEnd>((resolve) => {
      let timer: unknown = null;
      finish = (end) => {
        if (lifecycle === "stopping") return;
        if (timer !== null) clearTimer(timer);
        transition("stopping");
        resolve(end);
      };
      const check = () => {
        const elapsed = now() - startedAt;
        const open = options.activeCalls();
        if (elapsed >= options.delayMs && open === 0) {
          log("[Telefun] Drain finished: all calls ended");
          finish?.("idle");
          return;
        }
        if (now() >= deadline) {
          log(`[Telefun] Drain ended: drain deadline reached with ${open} open call(s)`);
          finish?.("deadline");
          return;
        }
        const untilDelay = options.delayMs - elapsed;
        timer = setTimer(
          check,
          Math.max(1, Math.min(pollMs, untilDelay > 0 ? untilDelay : pollMs)),
        );
      };
      check();
    });
    return running;
  }

  return {
    state: () => lifecycle,
    drain,
    skip: () => {
      if (lifecycle !== "draining") return;
      log("[Telefun] Drain skipped by a second signal");
      finish?.("skipped");
    },
  };
}
