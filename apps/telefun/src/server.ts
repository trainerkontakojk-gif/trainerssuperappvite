import { createServer, type IncomingMessage, type ServerResponse } from "http";
import { randomUUID } from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  CLOUDFLARE_WORKER_BLOCKED_BODY,
  CLOUDFLARE_WORKER_HEADER,
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  isCloudflareWorkerRequest,
  getTelefunLiveModel,
  isGptLiveModel,
  TELEFUN_ALREADY_CONNECTED_CLOSE_CODE,
  TELEFUN_FULL_CLOSE_CODE,
  TELEFUN_GEMINI_4_LIVE_MODEL_ID,
  type TelefunRelayLiveModel,
} from "@trainers/types";
import { env } from "./env.js";
import { getGeminiProxyOptions } from "./gemini-proxy.js";
import { verifyToken } from "./auth.js";
import {
  flushLiveUsage,
  createLiveUsageAccumulator,
  observeLiveUsageMetadata,
  commitPendingLiveUsageTurn,
  summarizeLiveUsageAccumulator,
  createOpenAIUsageAccumulator,
  observeOpenAIUsage,
  summarizeOpenAIUsageAccumulator,
  flushOpenAIRealtimeUsage,
} from "./usage.js";
import { flushPerMinuteRealtimeUsage } from "./usage-per-minute.js";
import { createCallLines } from "./call-lines.js";
import {
  cancelRefusedSession,
  updateSession,
  readLiveContextCompressionEnabled,
  readLiveThinkingLevel,
  createTelefunWebRtcDb,
  getOwnedSessionId,
  getWebRtcProfile,
  getWebRtcSession,
} from "./db.js";
import { TurnManager } from "./turn-taking.js";
import { TranscriptCollector } from "./transcript.js";
import {
  parseControlMessage,
  isSessionEndRequest,
  isTelefunControlEnvelope,
  parseTelefunAuthMessage,
} from "./server-protocol.js";
import { DrainCoordinator, type DrainOutcome } from "./session-drain.js";
import { buildSafeCloseMetadata } from "./server-close.js";
import { TelefunAuthGate } from "./server-auth.js";
import { GeminiLiveAdapter } from "./providers/GeminiLiveAdapter.js";
import type { RealtimeProviderAdapter } from "./providers/RealtimeProviderAdapter.js";
import { createRealtimeProviderAdapter } from "./providers/provider-router.js";
import {
  RealtimeRelayAdapter,
  type RelayAdapterDiagnostic,
  type RelayProvider,
} from "./providers/RealtimeRelayAdapter.js";
import { GptLiveRelayAdapter } from "./providers/GptLiveRelayAdapter.js";
import {
  TELEFUN_WEBSOCKET_SERVER_OPTIONS,
  TelefunProviderConfigurationGate,
} from "./server-configuration.js";
import {
  buildTelefunHealthPayload,
  normalizeTelefunOrigin,
  resolveTelefunHealthCors,
} from "./health.js";
import { retryUsageAfterInFlight } from "./usage-flush-retry.js";
import {
  handleInternalScoringRequest,
  INTERNAL_SCORING_PATH,
} from "./internal-scoring-http.js";
import {
  createOpenAIWebRtcHttpHandler,
  isOpenAIWebRtcRequest,
} from "./realtime-webrtc/http-broker.js";
import { createWebRtcCleanupManager } from "./realtime-webrtc/call-manager.js";
import { createOpenAiCallCleanupClient } from "./realtime-webrtc/openai-calls-client.js";
import { decryptProviderCallReference } from "./realtime-webrtc/provider-reference.js";
import { redactProviderDiagnostic } from "./realtime-webrtc/observability.js";
import { createShutdownCoordinator } from "./shutdown-coordinator.js";
import { createRollingDrain } from "./rolling-drain.js";

process.on("uncaughtException", () =>
  console.error("[Telefun] Uncaught:", redactProviderDiagnostic(undefined)),
);
process.on("unhandledRejection", () =>
  console.error(
    "[Telefun] Unhandled Rejection:",
    redactProviderDiagnostic(undefined),
  ),
);

const openAIWebRtcDb = createTelefunWebRtcDb();
const WEBRTC_SHUTDOWN_TIMEOUT_MS = 30_000;
const openAiCleanupClient = createOpenAiCallCleanupClient({
  apiKey: env.OPENAI_API_KEY ?? "",
  timeoutMs: env.TELEFUN_OPENAI_WEBRTC_PROVIDER_TIMEOUT_MS,
});

/** Server-only decryptor for an already-bound historical provider call. */
const decryptHistoricalProviderCallReference = (
  encryptedReference: string,
): string | null => {
  const key = env.TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY;
  return key ? decryptProviderCallReference(encryptedReference, key) : null;
};

// The broker receives only this facade: no HTTP route can call startCall,
// construct a provider session, or create a sideband.
const openAIWebRtcManager = createWebRtcCleanupManager({
  db: openAIWebRtcDb,
  callsClient: openAiCleanupClient,
  decryptProviderCallReference: decryptHistoricalProviderCallReference,
  providerHangupTimeoutMs: env.TELEFUN_OPENAI_WEBRTC_PROVIDER_TIMEOUT_MS,
  shutdownTimeoutMs: WEBRTC_SHUTDOWN_TIMEOUT_MS,
});

const openAIWebRtcHandler = createOpenAIWebRtcHttpHandler({
  allowedOrigins: env.ALLOWED_ORIGINS,
  verifyToken,
  getProfile: getWebRtcProfile,
  getSession: getWebRtcSession,
  manager: openAIWebRtcManager,
});

const server = createServer((req, res) => {
  // A request forwarded by a Cloudflare Worker is refused before any route
  // (packages/types cloudflare-worker-guard.ts); the WebSocket upgrade is
  // refused the same way in verifyClient below.
  if (isCloudflareWorkerRequest(req.headers[CLOUDFLARE_WORKER_HEADER])) {
    res.writeHead(403, {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(JSON.stringify(CLOUDFLARE_WORKER_BLOCKED_BODY));
    return;
  }
  if (isOpenAIWebRtcRequest(req)) {
    runHttpHandler(openAIWebRtcHandler, req, res);
    return;
  }
  if (
    new URL(req.url ?? "/", "http://telefun.internal").pathname ===
    INTERNAL_SCORING_PATH
  ) {
    runHttpHandler(handleInternalScoringRequest, req, res);
    return;
  }
  if (req.url === "/health") {
    const cors = resolveTelefunHealthCors({
      allowedOrigins: env.ALLOWED_ORIGINS,
      requestOrigin: req.headers.origin,
    });
    if (!cors.allowed) {
      res.writeHead(403, cors.headers);
      res.end();
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors.headers);
      res.end();
      return;
    }
    if (req.method !== "GET") {
      res.writeHead(405, { ...cors.headers, Allow: "GET, OPTIONS" });
      res.end();
      return;
    }
    if (rollingDrain.state() !== "serving") {
      // Rolling deploy: the proxy stops routing new calls here.
      res.writeHead(503, {
        ...cors.headers,
        "Content-Type": "application/json",
      });
      res.end(JSON.stringify({ status: "draining" }));
      return;
    }
    res.writeHead(200, {
      ...cors.headers,
      "Content-Type": "application/json",
    });
    res.end(
      JSON.stringify(
        buildTelefunHealthPayload(
          { geminiConfigured: Boolean(env.GEMINI_API_KEY) },
          {
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
          },
        ),
      ),
    );
    return;
  }
  if (req.url === "/robots.txt") {
    // The Telefun host has no crawlable content.
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    res.end("User-agent: *\nDisallow: /\n");
    return;
  }
  res.writeHead(404);
  res.end();
});

function runHttpHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  void handler(req, res).catch(() => {
    if (res.headersSent || res.writableEnded) return;
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  });
}

const wss = new WebSocketServer({
  server,
  ...TELEFUN_WEBSOCKET_SERVER_OPTIONS,
  verifyClient: (info, done) => {
    if (isCloudflareWorkerRequest(info.req.headers[CLOUDFLARE_WORKER_HEADER])) {
      done(false, 403, "Forbidden", { "Content-Type": "text/plain" });
      return;
    }
    done(true);
  },
});

// Rolling deploys (SHUTDOWN_DRAIN_DELAY_MS, TELEFUN_DRAIN_TIMEOUT_MS): every
// open client WebSocket counts as a call that the drain waits for.
const rollingDrain = createRollingDrain({
  delayMs: env.SHUTDOWN_DRAIN_DELAY_MS,
  sessionTimeoutMs: env.TELEFUN_DRAIN_TIMEOUT_MS,
  activeCalls: () => wss.clients.size,
});

const callLines = createCallLines(env.TELEFUN_MAX_CONCURRENT_CALLS);

const allowedOrigins =
  env.ALLOWED_ORIGINS === "*"
    ? []
    : env.ALLOWED_ORIGINS.split(",")
        .map((o) => normalizeTelefunOrigin(o.trim()))
        .filter(Boolean);

function connectGemini(): WebSocket {
  const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${env.GEMINI_API_KEY}`;
  const options = getGeminiProxyOptions();
  return options ? new WebSocket(geminiUrl, options) : new WebSocket(geminiUrl);
}

// Premade ElevenLabs voices; override with Indonesian-sounding voice ids.
const ELEVENLABS_VOICES = {
  male: env.ELEVENLABS_REALTIME_VOICE_MALE ?? "nPczCjzI2devNBz1zQrb",
  female: env.ELEVENLABS_REALTIME_VOICE_FEMALE ?? "EXAVITQu4vr4xnSDxMaL",
} as const;

// GPT-Live presets publish no gender; override if a preset sounds wrong.
const GPT_LIVE_VOICES = {
  male: env.OPENAI_GPT_LIVE_VOICE_MALE ?? "meridian",
  female: env.OPENAI_GPT_LIVE_VOICE_FEMALE ?? "marin",
} as const;

function relayKey(provider: RelayProvider): string | undefined {
  return provider === "openai" ? env.OPENAI_API_KEY : env.ELEVENLABS_API_KEY;
}

function connectRelay(model: TelefunRelayLiveModel): WebSocket {
  const key = relayKey(model.provider) ?? "";
  if (model.realtime.relay.protocol === "gpt-live") {
    // GPT-Live takes the model in session.start, not in the URL.
    const url = env.OPENAI_LIVE_URL ?? "wss://api.openai.com/v1/live/sessions";
    return new WebSocket(url, { headers: { Authorization: `Bearer ${key}` } });
  }
  if (model.provider === "openai") {
    const base = env.OPENAI_REALTIME_URL ?? "wss://api.openai.com/v1/realtime";
    const url = `${base}?model=${encodeURIComponent(model.realtime.relay.providerModelId)}`;
    return new WebSocket(url, { headers: { Authorization: `Bearer ${key}` } });
  }
  // ElevenLabs takes the model in session.update and the key as xi-api-key.
  const url =
    env.ELEVENLABS_REALTIME_URL ?? "wss://api.elevenlabs.io/v1/convai/realtime";
  return new WebSocket(url, { headers: { "xi-api-key": key } });
}

wss.on("connection", async (ws, req) => {
  const callStartedAt = Date.now();
  const requestId = `telefun-live-${randomUUID()}`;
  // Counts only: transcript text never reaches the log.
  const transcriptCollector = new TranscriptCollector(
    callStartedAt,
    (speaker, removed) => {
      console.warn("[Telefun] Transcript sanitized", {
        requestId,
        speaker,
        ...removed,
      });
    },
  );
  let providerAdapter: RealtimeProviderAdapter | null = null;
  let authed = false;
  let authTimeout: ReturnType<typeof setTimeout> | null = null;
  let userId = "";
  let sessionId = "";
  const url = new URL(
    req.url || "/",
    `http://${req.headers.host || "localhost"}`,
  );
  const usageAccumulator = createLiveUsageAccumulator();
  const relayUsageAccumulator = createOpenAIUsageAccumulator();
  let relayResponseCount = 0;
  let gptLiveVoiceSeconds = 0;
  let usageFlushed = false;
  let usageFlushPromise: Promise<void> | null = null;
  let activeModelId = DEFAULT_TELEFUN_LIVE_MODEL_ID;
  let finalized = false;
  let drainCoordinator: DrainCoordinator | null = null;
  let callLimitTimer: ReturnType<typeof setTimeout> | null = null;
  let releaseLine: (() => void) | null = null;

  // A connection that lost its network never closes by itself. Without a
  // pong between two pings it is dropped, so it stops holding a line.
  let answeredPing = true;
  ws.on("pong", () => {
    answeredPing = true;
  });
  const keepaliveTimer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (!answeredPing) {
      console.warn("[Telefun] Connection lost, no pong", { requestId });
      ws.terminate();
      return;
    }
    answeredPing = false;
    ws.ping();
  }, 30_000);

  const turnManager = new TurnManager();

  const clearAuthTimeout = () => {
    if (authTimeout) {
      clearTimeout(authTimeout);
      authTimeout = null;
    }
  };

  const authGate = new TelefunAuthGate({
    verifyToken,
    getOwnedSessionId,
  });

  const flushUsage = (sessionDurationMs?: number): Promise<void> => {
    if (usageFlushed || !authed) return Promise.resolve();
    if (usageFlushPromise) return usageFlushPromise;

    const attempt = async () => {
      const model = getTelefunLiveModel(activeModelId);
      const provider = model?.provider;
      const perMinute = provider === "elevenlabs" || isGptLiveModel(model);
      if (perMinute) {
        // Billed per voice minute, so only a finished call has a cost.
        // Exact milliseconds: the session row's duration is whole seconds.
        // GPT-Live's own count can lag by up to a minute, so the longer of it
        // and the connected time is billed.
        if (sessionDurationMs === undefined) return;
        usageFlushed = true;
        await flushPerMinuteRealtimeUsage(
          requestId,
          userId,
          activeModelId,
          Math.max(Date.now() - callStartedAt, gptLiveVoiceSeconds * 1000),
          relayResponseCount,
        );
        return;
      }
      if (provider === "openai") {
        const aggregate = summarizeOpenAIUsageAccumulator(
          relayUsageAccumulator,
        );
        if (!aggregate) return;
        usageFlushed = true;
        await flushOpenAIRealtimeUsage(
          requestId,
          userId,
          aggregate,
          activeModelId,
          sessionDurationMs,
        );
        return;
      }
      commitPendingLiveUsageTurn(usageAccumulator, "session_flush");
      const usageAggregate = summarizeLiveUsageAccumulator(usageAccumulator);
      if (!usageAggregate) return;
      usageFlushed = true;
      await flushLiveUsage(
        requestId,
        userId,
        usageAggregate,
        activeModelId,
        sessionDurationMs,
      );
    };

    usageFlushPromise = attempt().finally(() => {
      usageFlushPromise = null;
    });
    return usageFlushPromise;
  };

  const scheduleUsageRetry = (sessionDurationMs?: number) => {
    setTimeout(() => {
      void retryUsageAfterInFlight(
        () => flushUsage(sessionDurationMs),
        () => usageFlushed,
      );
    }, 2_000);
  };

  const finalizeSessionOnce = async (
    status: string,
    outcome?: DrainOutcome,
  ) => {
    if (finalized) return;
    finalized = true;
    if (callLimitTimer) clearTimeout(callLimitTimer);

    const duration = Math.floor((Date.now() - callStartedAt) / 1000);
    transcriptCollector.flush(Date.now());
    if (sessionId) {
      await updateSession(sessionId, {
        status,
        duration_seconds: duration,
        messages: transcriptCollector.snapshot(),
      });
    }
    void flushUsage(duration * 1000);

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: "session_end_complete",
          outcome: outcome || "hard_timeout",
        }),
      );
    }
    providerAdapter?.close(1000, "Session finalized");
    if (ws.readyState === WebSocket.OPEN) {
      ws.close(1000, "Session finalized");
    }
  };

  const createGeminiAdapter = (
    configuration: Parameters<typeof createRealtimeProviderAdapter>[0],
  ) =>
    new GeminiLiveAdapter({
      configuration,
      createSocket: connectGemini,
      loadContextCompression: readLiveContextCompressionEnabled,
      loadThinkingLevel:
        configuration.model.id === TELEFUN_GEMINI_4_LIVE_MODEL_ID
          ? readLiveThinkingLevel
          : undefined,
      callbacks: {
        forwardToClient: (raw) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(raw);
        },
        observeUsage: (metadata, observedAtMs) => {
          observeLiveUsageMetadata(usageAccumulator, metadata, observedAtMs);
        },
        appendTranscript: (entry) => transcriptCollector.appendDelta(entry),
        startAiSpeaking: () => turnManager.startAiSpeaking(),
        completeTurn: () => {
          transcriptCollector.completeTurn("consumer");
          turnManager.endAiSpeaking();
          commitPendingLiveUsageTurn(usageAccumulator, "turnComplete");
        },
        interruptTurn: () => {
          transcriptCollector.interruptTurn();
          turnManager.endAiSpeaking();
          commitPendingLiveUsageTurn(usageAccumulator, "interrupted");
        },
        notifyActivity: () => drainCoordinator?.notifyActivity(),
        notifyTurnComplete: () => drainCoordinator?.notifyTurnComplete(),
        notifyInterrupted: () => drainCoordinator?.notifyInterrupted(),
        onFinalClose: (code, reason) => {
          void flushUsage();
          const closeMeta = buildSafeCloseMetadata(code, reason);
          if (ws.readyState === WebSocket.OPEN) {
            ws.close(closeMeta.code, closeMeta.reason);
          }
        },
        onDiagnostic: (diagnostic) => {
          console.warn("[Telefun] Gemini adapter diagnostic", {
            requestId,
            ...diagnostic,
          });
        },
      },
    });

  const relayLifecycle = {
    forwardToClient: (raw: string) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    },
    appendTranscript: (
      entry: Parameters<TranscriptCollector["appendDelta"]>[0],
    ) => transcriptCollector.appendDelta(entry),
    startAiSpeaking: () => turnManager.startAiSpeaking(),
    completeTurn: () => {
      transcriptCollector.completeTurn("consumer");
      turnManager.endAiSpeaking();
    },
    interruptTurn: () => {
      transcriptCollector.interruptTurn();
      turnManager.endAiSpeaking();
    },
    notifyActivity: () => drainCoordinator?.notifyActivity(),
    notifyTurnComplete: () => drainCoordinator?.notifyTurnComplete(),
    notifyInterrupted: () => drainCoordinator?.notifyInterrupted(),
    onFinalClose: (code: number, reason: string) => {
      void flushUsage(Date.now() - callStartedAt);
      const closeMeta = buildSafeCloseMetadata(code, reason);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(closeMeta.code, closeMeta.reason);
      }
    },
    onDiagnostic: (diagnostic: RelayAdapterDiagnostic) => {
      console.warn("[Telefun] Relay adapter diagnostic", {
        requestId,
        ...diagnostic,
      });
    },
  };

  const createRelayAdapter = (
    configuration: Parameters<typeof createRealtimeProviderAdapter>[0] & {
      model: TelefunRelayLiveModel;
    },
  ): RealtimeProviderAdapter => {
    if (configuration.model.realtime.relay.protocol === "gpt-live") {
      return new GptLiveRelayAdapter({
        configuration,
        createSocket: () => connectRelay(configuration.model),
        voices: GPT_LIVE_VOICES,
        callbacks: {
          ...relayLifecycle,
          completeTurn: () => {
            relayResponseCount += 1;
            relayLifecycle.completeTurn();
          },
          observeVoiceSeconds: (seconds) => {
            gptLiveVoiceSeconds = Math.max(gptLiveVoiceSeconds, seconds);
          },
        },
      });
    }
    return new RealtimeRelayAdapter({
      configuration,
      createSocket: () => connectRelay(configuration.model),
      elevenLabsVoices: ELEVENLABS_VOICES,
      callbacks: {
        ...relayLifecycle,
        observeUsage: (responseId, usage, observedAtMs) => {
          relayResponseCount += 1;
          if (usage !== null) {
            observeOpenAIUsage(
              relayUsageAccumulator,
              { source: "openai_realtime_response", id: responseId, usage },
              observedAtMs,
            );
          }
        },
      },
    });
  };

  const configurationGate = new TelefunProviderConfigurationGate({
    createAdapter: (configuration) =>
      createRealtimeProviderAdapter(configuration, {
        createGeminiAdapter,
        createRelayAdapter,
        hasRelayKey: (provider) => Boolean(relayKey(provider)),
      }),
    onConfigured: (configuration, adapter) => {
      providerAdapter = adapter;
      activeModelId = configuration.model.id;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "telefun_session_configured",
            modelId: configuration.model.id,
            transport: configuration.model.realtime.transport,
          }),
        );
      }
    },
    onClose: (code, reason) => {
      if (ws.readyState === WebSocket.OPEN) ws.close(code, reason);
    },
  });

  const authenticateClient = async (
    message: ReturnType<typeof parseTelefunAuthMessage>,
  ) => {
    if (!message) {
      ws.close(4001, "Authentication Required");
      return;
    }

    const authResult = await authGate.authenticate(message);
    if (!authResult.ok) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(authResult.closeCode, authResult.reason);
      }
      return;
    }

    if (ws.readyState !== WebSocket.OPEN) return;

    const line = callLines.claim(authResult.sessionId);
    if (!line.ok) {
      // sessionId stays empty, so closing this socket never touches the call
      // that may be running under the same session.
      console.warn("[Telefun] Call refused", {
        requestId,
        reason: line.reason,
        activeCalls: callLines.count(),
      });
      if (line.reason === "already_connected") {
        ws.close(
          TELEFUN_ALREADY_CONNECTED_CLOSE_CODE,
          "Session Already Connected",
        );
        return;
      }
      await cancelRefusedSession(authResult.sessionId, authResult.userId);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(TELEFUN_FULL_CLOSE_CODE, "All Lines Busy");
      }
      return;
    }
    releaseLine = line.release;

    userId = authResult.userId;
    sessionId = authResult.sessionId;
    authed = true;
    clearAuthTimeout();
    console.log("[Telefun] User authenticated", {
      requestId,
      activeCalls: callLines.count(),
    });
    callLimitTimer = setTimeout(() => {
      console.warn("[Telefun] Call reached the server time limit", {
        requestId,
      });
      configurationGate.dispose();
      // Before the session is saved: a slow database must not keep the paid
      // provider connection open.
      providerAdapter?.close(1000, "Call time limit");
      void finalizeSessionOnce("completed", "hard_timeout");
    }, env.TELEFUN_MAX_CALL_SECONDS * 1000);
    ws.send(JSON.stringify({ type: "auth_ok", sessionId }));
    configurationGate.start();
  };

  // Message handler: authenticate, configure once, then delegate provider data.
  ws.on("message", (data) => {
    if (typeof data !== "string" && !Buffer.isBuffer(data)) {
      console.warn("[Telefun] Unsupported binary message type");
      return;
    }

    const raw = data.toString();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      if (authed && !configurationGate.isConfigured()) {
        configurationGate.rejectClientMessage("invalid_envelope");
        return;
      }
      console.warn("[Telefun] Dropping non-JSON client message");
      return;
    }

    if (!authed) {
      const authMessage = parseTelefunAuthMessage(parsed);
      if (!authMessage) {
        ws.close(4001, "Authentication Required");
        return;
      }
      void authenticateClient(authMessage);
      return;
    }

    if (parseTelefunAuthMessage(parsed)) {
      ws.close(4001, "Duplicate Authentication");
      return;
    }

    if (isTelefunControlEnvelope(parsed)) {
      const controlMsg = parseControlMessage(parsed);
      if (controlMsg && isSessionEndRequest(controlMsg)) {
        configurationGate.dispose();
        if (!drainCoordinator) {
          drainCoordinator = new DrainCoordinator({
            onFinalize: (outcome: DrainOutcome) => {
              void finalizeSessionOnce("completed", outcome);
            },
          });
        }
        drainCoordinator.startDrain();
      } else {
        configurationGate.rejectClientMessage("unexpected_control_message");
      }
      return;
    }

    if (configurationGate.handleMessage(parsed)) return;
    providerAdapter?.handleClientMessage(parsed);
  });

  ws.on("close", async (code, reason) => {
    releaseLine?.();
    console.log(
      `[Telefun] Client closed: ${code} ${reason.toString() || "(no reason)"}`,
    );
    clearAuthTimeout();
    configurationGate.dispose();
    clearInterval(keepaliveTimer);
    providerAdapter?.close(1000, "Client disconnected");
    await finalizeSessionOnce("completed");
    scheduleUsageRetry(Math.floor((Date.now() - callStartedAt) / 1000) * 1000);
  });

  ws.on("error", async () => {
    clearAuthTimeout();
    configurationGate.dispose();
    clearInterval(keepaliveTimer);
    providerAdapter?.close(1011, "Client WebSocket error");
    await finalizeSessionOnce("failed");
    scheduleUsageRetry(Math.floor((Date.now() - callStartedAt) / 1000) * 1000);
  });

  const origin = req.headers.origin;
  if (
    env.ALLOWED_ORIGINS !== "*" &&
    origin &&
    !allowedOrigins.includes(normalizeTelefunOrigin(origin))
  ) {
    ws.close(4003, "Forbidden Origin");
    return;
  }

  if (url.pathname !== "/" && url.pathname !== "/ws") {
    ws.close(4000, "Invalid Path");
    return;
  }

  authTimeout = setTimeout(() => {
    if (!authed && ws.readyState === WebSocket.OPEN) {
      ws.close(4001, "Authentication Timeout");
    }
  }, 10_000);
});

server.listen(env.PORT, "0.0.0.0", () => {
  console.log(`[Telefun] Server running on http://0.0.0.0:${env.PORT}`);
  console.log(
    `[Telefun] Gemini API Key: ${env.GEMINI_API_KEY ? "configured" : "missing"}`,
  );
  console.log(
    `[Telefun] Relay keys: OpenAI ${env.OPENAI_API_KEY ? "configured" : "missing"}, ElevenLabs ${env.ELEVENLABS_API_KEY ? "configured" : "missing"}`,
  );
});

function closeHttpServer(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    try {
      server.close((error?: Error) => {
        if (error) {
          reject(error);
          return;
        }
        console.log("[Telefun] HTTP server closed");
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
}

const gracefulShutdown = createShutdownCoordinator({
  timeoutMs: WEBRTC_SHUTDOWN_TIMEOUT_MS,
  stopAccepting: () => {
    console.log("[Telefun] Stopping new HTTP/WebSocket work");
    wss.close(() => {
      console.log("[Telefun] WebSocket server closed");
    });
    for (const ws of wss.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1001, "Server shutting down");
      }
    }
  },
  closeHttp: closeHttpServer,
  shutdownManager: () => openAIWebRtcManager.shutdown(),
  exit: (code) => process.exit(code),
  logFailure: (metadata) => {
    if (metadata.reason === "deadline") {
      console.error("[Telefun] Graceful shutdown timeout", metadata);
    } else {
      console.error("[Telefun] Graceful shutdown failed", metadata);
    }
  },
});

process.on("SIGTERM", () => {
  if (rollingDrain.state() === "draining") {
    rollingDrain.skip();
    return;
  }
  console.log("\n[Telefun] Received SIGTERM. Starting graceful shutdown...");
  void rollingDrain.drain().then(() => gracefulShutdown("SIGTERM"));
});
process.on("SIGINT", () => {
  if (rollingDrain.state() === "draining") {
    rollingDrain.skip();
    return;
  }
  console.log("\n[Telefun] Received SIGINT. Starting graceful shutdown...");
  void gracefulShutdown("SIGINT");
});
