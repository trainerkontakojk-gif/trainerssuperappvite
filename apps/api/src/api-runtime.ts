/**
 * API server plus the embedded Telefun scoring and KETIK review workers, one
 * process. HTTP listens before the workers start; on shutdown the workers stop
 * before HTTP closes.
 * Detail: docs/catatan-teknis/platform.md#proses-api-dan-pekerja-latar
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
