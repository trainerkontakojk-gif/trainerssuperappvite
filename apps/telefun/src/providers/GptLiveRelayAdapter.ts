import type { TelefunGender, TelefunRelayLiveModel } from "@trainers/types";
import {
  isGeminiForwardableMessage,
  type ValidatedTelefunSessionConfigure,
} from "../server-protocol.js";
import type {
  RealtimeProviderAdapter,
  RealtimeProviderLifecycleCallbacks,
} from "./RealtimeProviderAdapter.js";
import {
  geminiVoiceGender,
  readPcmRate,
  resamplePcm16,
  type RelayAdapterDiagnostic,
  type RelaySocketLike,
} from "./RealtimeRelayAdapter.js";

// Relays the browser's Gemini-shaped Telefun stream to OpenAI GPT-Live
// (`/v1/live/sessions`). GPT-Live is full duplex and has its own protocol: no
// VAD settings, no response.create/response.done per reply, and instructions
// fixed at start. So runtime cues become appended instructions, tone notes
// become quiet context, and the end of a reply is inferred from the audio
// stopping. No backend model is configured ("client" delegation), so only
// GPT-Live's per-minute voice rate applies.

const SOCKET_OPEN = 1;
const SOCKET_CONNECTING = 0;
const MAX_QUEUED_EVENTS = 256;
const MAX_QUEUED_BYTES = 4 * 1024 * 1024;
const AUDIO_RATE_HZ = 24_000;
const PING_INTERVAL_MS = 30_000;
/** No output audio for this long ends the consumer's reply. */
export const GPT_LIVE_TURN_END_MS = 700;
// GPT-Live caps one append at 500 tokens; Telefun's cues and notes are short.
const MAX_APPEND_CHARS = 1_500;

export interface GptLiveRelayAdapterCallbacks extends RealtimeProviderLifecycleCallbacks {
  /** Cumulative billed voice seconds, from `session.usage.updated`/`closed`. */
  observeVoiceSeconds(seconds: number): void;
  onDiagnostic(diagnostic: RelayAdapterDiagnostic): void;
}

export interface GptLiveRelayAdapterOptions {
  configuration: ValidatedTelefunSessionConfigure & {
    model: TelefunRelayLiveModel;
  };
  createSocket: () => RelaySocketLike;
  voices: Record<TelefunGender, string>;
  callbacks: GptLiveRelayAdapterCallbacks;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
  setInterval?: typeof setInterval;
  clearInterval?: typeof clearInterval;
  now?: () => number;
}

type GptLiveState = "connecting" | "starting" | "ready" | "closed";

export class GptLiveRelayAdapter implements RealtimeProviderAdapter {
  private readonly setTimeoutFn: typeof setTimeout;
  private readonly clearTimeoutFn: typeof clearTimeout;
  private readonly setIntervalFn: typeof setInterval;
  private readonly clearIntervalFn: typeof clearInterval;
  private readonly now: () => number;
  private state: GptLiveState = "connecting";
  private socket: RelaySocketLike | null = null;
  private queue: string[] = [];
  private queuedBytes = 0;
  private setupRequested = false;
  private setupAnswered = false;
  private aiSpeaking = false;
  private turnEndTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: GptLiveRelayAdapterOptions) {
    this.setTimeoutFn = options.setTimeout ?? setTimeout;
    this.clearTimeoutFn = options.clearTimeout ?? clearTimeout;
    this.setIntervalFn = options.setInterval ?? setInterval;
    this.clearIntervalFn = options.clearInterval ?? clearInterval;
    this.now = options.now ?? Date.now;
  }

  connect(): void {
    if (this.socket || this.state === "closed") return;
    const socket = this.options.createSocket();
    this.socket = socket;

    socket.on("open", () => {
      if (this.socket !== socket || this.state === "closed") return;
      this.state = "starting";
      this.sendNow(JSON.stringify(buildGptLiveSessionStart(this.options)));
      this.pingTimer = this.setIntervalFn(() => {
        if (this.socket?.readyState === SOCKET_OPEN) this.socket.ping();
      }, PING_INTERVAL_MS);
    });
    socket.on("message", (data) => {
      if (this.socket !== socket || this.state === "closed") return;
      this.handleProviderEvent(data.toString());
    });
    socket.on("error", () => {
      if (this.socket !== socket || this.state === "closed") return;
      this.options.callbacks.onDiagnostic({ type: "upstream_error" });
    });
    socket.on("close", (code, reason) => {
      if (this.socket !== socket || this.state === "closed") return;
      this.finish(code, reason.toString());
    });
  }

  isReady(): boolean {
    return this.state === "ready";
  }

  close(code = 1000, reason = "Session closed"): void {
    if (this.state === "closed") return;
    this.state = "closed";
    this.stopTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket?.readyState === SOCKET_OPEN) {
      socket.send(JSON.stringify({ type: "session.close" }));
    }
    if (
      socket &&
      (socket.readyState === SOCKET_OPEN ||
        socket.readyState === SOCKET_CONNECTING)
    ) {
      socket.close(code === 1000 ? 1000 : 1011, reason.slice(0, 120));
    }
  }

  handleClientMessage(message: unknown): void {
    if (this.state === "closed" || !isGeminiForwardableMessage(message)) {
      return;
    }
    const value = message as Record<string, any>;
    if (value.setup) {
      this.setupRequested = true;
      this.answerSetup();
      return;
    }

    const input = value.realtimeInput;
    if (input?.audio && typeof input.audio.data === "string") {
      const pcm = Buffer.from(input.audio.data, "base64");
      if (pcm.length < 2) return;
      const rate = readPcmRate(input.audio.mimeType);
      const audio =
        rate === AUDIO_RATE_HZ ? pcm : resamplePcm16(pcm, rate, AUDIO_RATE_HZ);
      this.send({
        type: "session.input_audio.append",
        audio: audio.toString("base64"),
      });
      return;
    }
    if (typeof input?.text === "string" && input.text.trim()) {
      // A runtime cue (hold end, agent silent, time cue) the model acts on.
      this.append("session.instructions.append", input.text);
      return;
    }

    const content = value.clientContent;
    if (content && Array.isArray(content.turns)) {
      // A final turn asks for a reaction; a non-final one (tone note) only
      // shapes the next reply, like quiet context.
      const type =
        content.turnComplete === true
          ? "session.instructions.append"
          : "session.thinking.append";
      for (const turn of content.turns) {
        for (const part of Array.isArray(turn?.parts) ? turn.parts : []) {
          if (typeof part?.text === "string" && part.text.trim()) {
            this.append(type, part.text);
          }
        }
      }
    }
    // audioStreamEnd needs no counterpart: GPT-Live listens continuously.
  }

  private handleProviderEvent(raw: string): void {
    let event: Record<string, any>;
    try {
      event = JSON.parse(raw) as Record<string, any>;
    } catch {
      return;
    }
    const observedAtMs = this.now();
    const callbacks = this.options.callbacks;

    switch (event.type) {
      case "session.started": {
        if (this.state !== "starting") return;
        this.state = "ready";
        this.flushQueue();
        this.answerSetup();
        return;
      }
      case "session.output_audio.delta": {
        if (typeof event.delta !== "string" || !event.delta) return;
        if (!this.aiSpeaking) {
          this.aiSpeaking = true;
          callbacks.startAiSpeaking();
        }
        this.forward({
          serverContent: {
            modelTurn: {
              parts: [
                {
                  inlineData: {
                    mimeType: `audio/pcm;rate=${AUDIO_RATE_HZ}`,
                    data: event.delta,
                  },
                },
              ],
            },
          },
        });
        callbacks.notifyActivity();
        this.armTurnEnd();
        return;
      }
      case "session.output_transcript.delta": {
        if (typeof event.delta !== "string" || !event.delta) return;
        this.forward({
          serverContent: { outputTranscription: { text: event.delta } },
        });
        callbacks.appendTranscript({
          speaker: "consumer",
          text: event.delta,
          observedAtMs,
        });
        callbacks.notifyActivity();
        return;
      }
      case "session.input_transcript.delta": {
        if (typeof event.delta !== "string" || !event.delta.trim()) return;
        this.forward({
          serverContent: { inputTranscription: { text: event.delta } },
        });
        callbacks.appendTranscript({
          speaker: "agent",
          text: event.delta,
          observedAtMs,
        });
        callbacks.notifyActivity();
        return;
      }
      case "session.usage.updated":
      case "session.closed": {
        const seconds = event.usage?.seconds;
        if (typeof seconds === "number" && Number.isFinite(seconds)) {
          callbacks.observeVoiceSeconds(Math.max(seconds, 0));
        }
        return;
      }
      case "error": {
        const code =
          typeof event.error?.code === "string"
            ? event.error.code.slice(0, 80)
            : null;
        callbacks.onDiagnostic({ type: "provider_error", code });
        // A rejected session.start leaves no usable call.
        if (this.state === "starting") {
          this.terminate(1011, "GPT-Live rejected the session");
        }
        return;
      }
      default:
        return;
    }
  }

  /** The consumer's reply ends once its audio has stopped for a moment. */
  private armTurnEnd(): void {
    if (this.turnEndTimer) this.clearTimeoutFn(this.turnEndTimer);
    this.turnEndTimer = this.setTimeoutFn(() => {
      this.turnEndTimer = null;
      if (this.state === "closed" || !this.aiSpeaking) return;
      this.aiSpeaking = false;
      this.forward({ serverContent: { turnComplete: true } });
      this.options.callbacks.completeTurn();
      this.options.callbacks.notifyTurnComplete();
    }, GPT_LIVE_TURN_END_MS);
  }

  private append(type: string, text: string): void {
    this.send({
      type,
      delegation_id: null,
      content: text.slice(0, MAX_APPEND_CHARS),
    });
  }

  private answerSetup(): void {
    if (!this.setupRequested || this.setupAnswered || this.state !== "ready") {
      return;
    }
    this.setupAnswered = true;
    this.forward({ setupComplete: {} });
  }

  private send(event: Record<string, unknown>): void {
    const raw = JSON.stringify(event);
    if (this.state === "ready") {
      this.sendNow(raw);
      return;
    }
    const bytes = Buffer.byteLength(raw);
    if (
      this.queue.length + 1 > MAX_QUEUED_EVENTS ||
      this.queuedBytes + bytes > MAX_QUEUED_BYTES
    ) {
      this.options.callbacks.onDiagnostic({ type: "queue_overflow" });
      this.terminate(1011, "GPT-Live message queue exceeded safe limit");
      return;
    }
    this.queue.push(raw);
    this.queuedBytes += bytes;
  }

  private flushQueue(): void {
    const queued = this.queue;
    this.queue = [];
    this.queuedBytes = 0;
    for (const raw of queued) this.sendNow(raw);
  }

  private sendNow(raw: string): void {
    const socket = this.socket;
    if (!socket || socket.readyState !== SOCKET_OPEN) return;
    socket.send(raw);
  }

  private forward(message: Record<string, unknown>): void {
    this.options.callbacks.forwardToClient(JSON.stringify(message));
  }

  private stopTimers(): void {
    if (this.turnEndTimer) this.clearTimeoutFn(this.turnEndTimer);
    if (this.pingTimer) this.clearIntervalFn(this.pingTimer);
    this.turnEndTimer = null;
    this.pingTimer = null;
  }

  private terminate(code: number, reason: string): void {
    if (this.state === "closed") return;
    this.close(code, reason);
    this.options.callbacks.onFinalClose(code, reason);
  }

  private finish(code: number, reason: string): void {
    if (this.state === "closed") return;
    this.state = "closed";
    this.stopTimers();
    this.socket = null;
    this.options.callbacks.onFinalClose(code === 1000 ? 1000 : 1011, reason);
  }
}

/** GPT-Live's session config is strict: unknown fields are rejected. */
export function buildGptLiveSessionStart(
  options: Pick<GptLiveRelayAdapterOptions, "configuration" | "voices">,
) {
  const { model, configure } = options.configuration;
  return {
    type: "session.start",
    session: {
      model: model.realtime.relay.providerModelId,
      instructions: configure.instructions,
      audio: {
        format: { type: "audio/pcm", rate: AUDIO_RATE_HZ },
        output: { voice: options.voices[geminiVoiceGender(configure.voice)] },
      },
      delegation: { type: "client" },
    },
  };
}
