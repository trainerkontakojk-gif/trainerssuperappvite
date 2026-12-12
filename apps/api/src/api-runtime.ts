/**
 * API runtime — owns the HTTP server AND the embedded Telefun scoring and
 * KETIK review workers in a single process (no standalone worker services).
 *
 * Startup order: HTTP listen first (after `env` was validated by the
 * entrypoint), then each embedded worker once iff its
 * TELEFUN_SCORING_WORKER_ENABLED / KETIK_REVIEW_WORKER_ENABLED === "true".
 * Disabled/unset worker config keeps the API alive and only logs.
 * Explicitly-enabled-but-invalid worker config throws before traffic is
 * accepted.
 *
 * Shutdown order: both workers shut down (in parallel), then HTTP close, then
 * exit code 0 — or 1 when the KETIK worker could not fence its active claim
 * (lease expiry then recovers it). A second signal never double-shuts-down.
 *
 * Rolling deploys: on SIGTERM with drainDelayMs > 0, the process first moves
 * to "draining" (/api/health answers 503) and keeps serving for drainDelayMs,
 * so the proxy stops routing here before the listener closes. SIGINT, or a
 * second signal during the drain, skips the rest of the wait.
 */

import { serve } from "@hono/node-server";
import {
  startEmbeddedTelefunScoringWorker,
  parseWorkerConfig,
  type ScoringWorkerBoundary,
  type ScoringWorkerRuntime,
} from "./workers/telefun-scoring-worker-runtime";
import { prepareEmbeddedKetikReviewWorker } from "./workers/ketik-review-worker-runtime";
import {
  startPdktMailboxSubjectIntentCleanup,
  type PdktMailboxSubjectIntentCleanupHandle,
} from "./services/pdkt/mailbox-subject-intent-cleanup";
import type { ApiUsageFlusherHandle } from "./lib/usage-meter";
import { markApiDraining } from "./lib/drain-state";

type ServeFetch = Parameters<typeof serve>[0]["fetch"];

export interface ApiRuntimeOptions {
  app: { fetch: ServeFetch };
  port: number;
  processEnv?: Record<string, string | undefined>;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  boundary?: ScoringWorkerBoundary;
  listen?: (
    fetch: ServeFetch,
    port: number,
    onListening: (info: { port: number }) => void,
  ) => { close: (cb?: (err?: Error) => void) => void };
  onSignal?: (signal: "SIGTERM" | "SIGINT", handler: () => void) => void;
  setExitCode?: (code: number) => void;
  subjectIntentCleanup?: PdktMailboxSubjectIntentCleanupHandle;
  /** Periodic Monitoring > Pemakaian akun flush; its last flush runs on shutdown. */
  usageFlusher?: ApiUsageFlusherHandle;
  /** SHUTDOWN_DRAIN_DELAY_MS: keep serving this long after SIGTERM. */
  drainDelayMs?: number;
  /** Moves the process to "draining"; defaults to the shared health state. */
  markDraining?: () => void;
}

export interface ApiRuntime {
  worker: ScoringWorkerRuntime | null;
  /** Resolves immediately when no shutdown was triggered, else when the
   *  triggered shutdown fully settles. */
  shutdownSettled: () => Promise<void>;
}

export function startApiRuntime(options: ApiRuntimeOptions): ApiRuntime {
  const log = options.log ?? ((line: string) => console.log(line));
  const processEnv = options.processEnv ?? (process.env as Record<string, string | undefined>);
  const workerConfig = parseWorkerConfig(processEnv);
  if (!workerConfig.ok && workerConfig.code !== "DISABLED") {
    throw new Error(
      `telefun_scoring_worker.config_rejected: ${workerConfig.code} — ${workerConfig.detail}`,
    );
  }
  const ketikWorkerHost = prepareEmbeddedKetikReviewWorker(processEnv, log);
  const listen =
    options.listen ??
    ((fetch: ServeFetch, port: number, onListening: (info: { port: number }) => void) =>
      serve({ fetch, port }, onListening));

  const server = listen(options.app.fetch, options.port, (info) => {
    log(`[API] Server running on http://localhost:${info.port}`);
  });

  const subjectIntentCleanup =
    options.subjectIntentCleanup ?? startPdktMailboxSubjectIntentCleanup();

  const handle = startEmbeddedTelefunScoringWorker({
    env: processEnv,
    boundary: options.boundary,
    log,
    sleep: options.sleep,
    now: options.now,
  });
  const worker = handle.started ? handle.runtime : null;
  const ketikWorker = ketikWorkerHost.start();

  const setExitCode =
    options.setExitCode ??
    ((code: number) => {
      process.exitCode = code;
    });

  let shutdownPromise: Promise<void> | null = null;
  async function shutdown(): Promise<void> {
    subjectIntentCleanup.stop();
    let exitCode = 0;
    await Promise.all([
      worker?.shutdown(),
      ketikWorker?.shutdown().catch(() => {
        log(JSON.stringify({ event: "ketik_review_worker.shutdown_recovery_deferred" }));
        exitCode = 1;
      }),
    ]);
    await options.usageFlusher?.stop();
    await new Promise<void>((resolve, reject) => {
      server.close((err?: Error) => {
        if (err) reject(err);
        else resolve();
      });
    });
    setExitCode(exitCode);
  }
  function trigger(): Promise<void> {
    return (shutdownPromise ??= shutdown());
  }

  const drainDelayMs = options.drainDelayMs ?? 0;
  const markDraining = options.markDraining ?? markApiDraining;
  let endDrain: (() => void) | null = null;
  function drainThenTrigger(): void {
    if (shutdownPromise) return;
    if (endDrain) {
      // Second signal during the drain: stop waiting.
      endDrain();
      return;
    }
    markDraining();
    log(JSON.stringify({ event: "api.drain_started", drain_delay_ms: drainDelayMs }));
    void new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, drainDelayMs);
      endDrain = () => {
        clearTimeout(timer);
        resolve();
      };
    }).then(() => void trigger());
  }

  const onSignal =
    options.onSignal ??
    ((signal: "SIGTERM" | "SIGINT", handler: () => void) => {
      process.on(signal, handler);
    });
  onSignal("SIGTERM", () => {
    if (drainDelayMs > 0) drainThenTrigger();
    else void trigger();
  });
  onSignal("SIGINT", () => {
    if (endDrain) endDrain();
    else void trigger();
  });

  return {
    worker,
    shutdownSettled: () => shutdownPromise ?? Promise.resolve(),
  };
}
