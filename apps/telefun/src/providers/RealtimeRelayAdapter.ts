import {
  GEMINI_LIVE_VOICES_BY_GENDER,
  OPENAI_REALTIME_VOICES_BY_GENDER,
  type TelefunGender,
  type TelefunRelayLiveModel,
} from "@trainers/types";
import {
  isGeminiForwardableMessage,
  type ValidatedTelefunSessionConfigure,
} from "../server-protocol.js";
import type {
  RealtimeProviderAdapter,
  RealtimeProviderLifecycleCallbacks,
} from "./RealtimeProviderAdapter.js";

// Relays the browser's Gemini-shaped Telefun stream to a vendor that speaks
// the OpenAI Realtime WebSocket protocol (OpenAI itself, or Eleven Realtime),
// and turns the vendor's events back into the Gemini shapes the browser
// already plays and transcribes. The vendor key never leaves the server.

const SOCKET_OPEN = 1;
const SOCKET_CONNECTING = 0;
const MAX_QUEUED_EVENTS = 256;
const MAX_QUEUED_BYTES = 4 * 1024 * 1024;
const OPENAI_INPUT_RATE_HZ = 24_000;
const OUTPUT_RATE_HZ = 24_000;
const VAD_SILENCE_MS = 950;
// ElevenLabs ends a session after 60 s without a client message (pings do not
// count), e.g. while the agent holds. An empty append keeps it open.
const ELEVENLABS_KEEPALIVE_MS = 40_000;
const ELEVENLABS_KEEPALIVE_EVENT = JSON.stringify({
  type: "input_audio_buffer.append",
  audio: "",
});
// Above Telefun's own 15-minute cap, which ends the call first.
const ELEVENLABS_MAX_DURATION_SECONDS = 1_200;
const PING_INTERVAL_MS = 30_000;

export type RelayProvider = TelefunRelayLiveModel["provider"];

export interface RelaySocketLike {
  readyState: number;
  send(message: string): void;
  close(code?: number, reason?: string): void;
  ping(): void;
  on(event: "open", listener: () => void): this;
  on(event: "message", listener: (data: { toString(): string }) => void): this;
  on(event: "error", listener: (error: unknown) => void): this;
  on(
    event: "close",
    listener: (code: number, reason: { toString(): string }) => void,
  ): this;
}

export type RelayAdapterDiagnostic =
  | { type: "upstream_error" }
  | { type: "provider_error"; code: string | null }
  | { type: "queue_overflow" };

export interface RealtimeRelayAdapterCallbacks extends RealtimeProviderLifecycleCallbacks {
  /** `response.done` usage; null when the vendor reports none (ElevenLabs). */
  observeUsage(responseId: string, usage: unknown, observedAtMs: number): void;
  onDiagnostic(diagnostic: RelayAdapterDiagnostic): void;
}

export interface RealtimeRelayAdapterOptions {
  configuration: ValidatedTelefunSessionConfigure & {
    model: TelefunRelayLiveModel;
  };
  createSocket: () => RelaySocketLike;
  /** ElevenLabs voice id per consumer gender. */
  elevenLabsVoices: Record<TelefunGender, string>;
  callbacks: RealtimeRelayAdapterCallbacks;
  setInterval?: typeof setInterval;
  clearInterval?: typeof clearInterval;
  now?: () => number;
}

type RelayState = "connecting" | "configuring" | "ready" | "closed";

export class RealtimeRelayAdapter implements RealtimeProviderAdapter {
  private readonly provider: RelayProvider;
  private readonly setIntervalFn: typeof setInterval;
  private readonly clearIntervalFn: typeof clearInterval;
  private readonly now: () => number;
  private state: RelayState = "connecting";
  private socket: RelaySocketLike | null = null;
  private queue: string[] = [];
  private queuedBytes = 0;
  private setupRequested = false;
  private setupAnswered = false;
  private aiSpeaking = false;
  private lastClientEventAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly transcribedItems = new Set<string>();
  private readonly transcribedResponses = new Set<string>();

  constructor(private readonly options: RealtimeRelayAdapterOptions) {
    this.provider = options.configuration.model.provider;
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
      this.state = "configuring";
      this.sendNow(JSON.stringify(buildRelaySessionUpdate(this.options)));
      this.startTimer();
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
    this.stopTimer();
    const socket = this.socket;
    this.socket = null;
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
      const audio = this.encodeInputAudio(
        input.audio.data,
        readPcmRate(input.audio.mimeType),
      );
      if (audio) {
        this.send({ type: "input_audio_buffer.append", audio });
      }
      return;
    }
    if (typeof input?.text === "string" && input.text.trim()) {
      // A runtime cue (hold end, agent silent, time cue) asks for a reply.
      this.send(userTextItem(input.text));
      this.send({ type: "response.create" });
      return;
    }

    const content = value.clientContent;
    if (content && Array.isArray(content.turns)) {
      for (const turn of content.turns) {
        for (const part of Array.isArray(turn?.parts) ? turn.parts : []) {
          if (typeof part?.text === "string" && part.text.trim()) {
            this.send(userTextItem(part.text));
          }
        }
      }
      if (content.turnComplete === true) this.send({ type: "response.create" });
    }
    // audioStreamEnd needs no counterpart: the vendor's VAD ends the turn.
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
      case "session.updated": {
        if (this.state !== "configuring") return;
        this.state = "ready";
        this.flushQueue();
        this.answerSetup();
        return;
      }
      case "response.output_audio.delta": {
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
                    mimeType: `audio/pcm;rate=${OUTPUT_RATE_HZ}`,
                    data: event.delta,
                  },
                },
              ],
            },
          },
        });
        callbacks.notifyActivity();
        return;
      }
      case "response.output_audio_transcript.delta": {
        if (typeof event.delta !== "string") return;
        if (typeof event.response_id === "string") {
          this.transcribedResponses.add(event.response_id);
        }
        this.consumerText(event.delta, observedAtMs);
        return;
      }
      case "response.output_audio_transcript.done": {
        // Only when no delta arrived for this response.
        if (
          typeof event.transcript !== "string" ||
          this.transcribedResponses.has(event.response_id)
        ) {
          return;
        }
        this.consumerText(event.transcript, observedAtMs);
        return;
      }
      case "conversation.item.input_audio_transcription.delta": {
        if (typeof event.delta !== "string") return;
        if (typeof event.item_id === "string") {
          this.transcribedItems.add(event.item_id);
        }
        this.agentText(event.delta, observedAtMs);
        return;
      }
      case "conversation.item.input_audio_transcription.completed": {
        // ElevenLabs sends only whole-turn transcripts; OpenAI sends deltas too.
        if (
          typeof event.transcript !== "string" ||
          this.transcribedItems.has(event.item_id)
        ) {
          return;
        }
        this.agentText(` ${event.transcript}`, observedAtMs);
        return;
      }
      case "input_audio_buffer.speech_started": {
        callbacks.notifyActivity();
        if (!this.aiSpeaking) return;
        this.aiSpeaking = false;
        this.forward({ serverContent: { interrupted: true } });
        callbacks.interruptTurn();
        callbacks.notifyInterrupted();
        return;
      }
      case "response.done": {
        const response = event.response ?? {};
        if (typeof response.id === "string") {
          callbacks.observeUsage(
            response.id,
            response.usage ?? null,
            observedAtMs,
          );
          this.transcribedResponses.delete(response.id);
        }
        this.aiSpeaking = false;
        this.forward({ serverContent: { turnComplete: true } });
        callbacks.completeTurn();
        callbacks.notifyTurnComplete();
        return;
      }
      case "error": {
        const code =
          typeof event.error?.code === "string"
            ? event.error.code.slice(0, 80)
            : null;
        callbacks.onDiagnostic({ type: "provider_error", code });
        // A rejected session.update leaves no usable call.
        if (this.state === "configuring") {
          this.terminate(1011, "Realtime provider rejected the session");
        }
        return;
      }
      default:
        return;
    }
  }

  private consumerText(text: string, observedAtMs: number): void {
    if (!text) return;
    this.forward({ serverContent: { outputTranscription: { text } } });
    this.options.callbacks.appendTranscript({
      speaker: "consumer",
      text,
      observedAtMs,
    });
    this.options.callbacks.notifyActivity();
  }

  private agentText(text: string, observedAtMs: number): void {
    if (!text.trim()) return;
    this.forward({ serverContent: { inputTranscription: { text } } });
    this.options.callbacks.appendTranscript({
      speaker: "agent",
      text,
      observedAtMs,
    });
    this.options.callbacks.notifyActivity();
  }

  private encodeInputAudio(data: string, rateHz: number): string | null {
    const pcm = Buffer.from(data, "base64");
    if (pcm.length < 2) return null;
    if (this.provider !== "openai" || rateHz === OPENAI_INPUT_RATE_HZ) {
      return pcm.toString("base64");
    }
    return resamplePcm16(pcm, rateHz, OPENAI_INPUT_RATE_HZ).toString("base64");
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
      this.terminate(
        1011,
        "Realtime provider message queue exceeded safe limit",
      );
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
    this.lastClientEventAt = this.now();
  }

  private forward(message: Record<string, unknown>): void {
    this.options.callbacks.forwardToClient(JSON.stringify(message));
  }

  private startTimer(): void {
    this.lastClientEventAt = this.now();
    const interval =
      this.provider === "elevenlabs"
        ? ELEVENLABS_KEEPALIVE_MS / 4
        : PING_INTERVAL_MS;
    this.timer = this.setIntervalFn(() => {
      const socket = this.socket;
      if (!socket || socket.readyState !== SOCKET_OPEN) return;
      if (this.provider !== "elevenlabs") {
        socket.ping();
        return;
      }
      if (this.now() - this.lastClientEventAt >= ELEVENLABS_KEEPALIVE_MS) {
        this.sendNow(ELEVENLABS_KEEPALIVE_EVENT);
      }
    }, interval);
  }

  private stopTimer(): void {
    if (!this.timer) return;
    this.clearIntervalFn(this.timer);
    this.timer = null;
  }

  private terminate(code: number, reason: string): void {
    if (this.state === "closed") return;
    this.close(code, reason);
    this.options.callbacks.onFinalClose(code, reason);
  }

  private finish(code: number, reason: string): void {
    if (this.state === "closed") return;
    this.state = "closed";
    this.stopTimer();
    this.socket = null;
    this.options.callbacks.onFinalClose(code === 1000 ? 1000 : 1011, reason);
  }
}

export function buildRelaySessionUpdate(
  options: Pick<
    RealtimeRelayAdapterOptions,
    "configuration" | "elevenLabsVoices"
  >,
) {
  const { model, configure } = options.configuration;
  const gender = geminiVoiceGender(configure.voice);
  const base = {
    type: "realtime",
    model: model.realtime.relay.providerModelId,
    instructions: configure.instructions,
    output_modalities: ["audio"],
  };
  if (model.provider === "openai") {
    return {
      type: "session.update",
      session: {
        ...base,
        audio: {
          input: {
            format: { type: "audio/pcm", rate: OPENAI_INPUT_RATE_HZ },
            transcription: {
              model: model.realtime.relay.transcriptionModelId,
              languages: ["id"],
            },
            turn_detection: {
              type: "server_vad",
              create_response: true,
              interrupt_response: true,
              prefix_padding_ms: 300,
              silence_duration_ms: VAD_SILENCE_MS,
            },
          },
          output: {
            format: { type: "audio/pcm", rate: OUTPUT_RATE_HZ },
            voice: mapVoice(configure.voice, gender),
          },
        },
      },
    };
  }
  return {
    type: "session.update",
    session: {
      ...base,
      audio: {
        input: {
          format: { type: "audio/pcm", rate: configure.inputAudio.sampleRate },
          // Transcription takes only a language, which also sets the reply's.
          transcription: { language: "id" },
          turn_detection: {
            type: "semantic_vad",
            create_response: true,
            interrupt_response: true,
          },
        },
        // Output is always 24 kHz; the format takes no rate.
        output: {
          format: { type: "audio/pcm" },
          voice: options.elevenLabsVoices[gender],
        },
      },
      max_duration_seconds: ELEVENLABS_MAX_DURATION_SECONDS,
    },
  };
}

export function geminiVoiceGender(voice: string): TelefunGender {
  return (GEMINI_LIVE_VOICES_BY_GENDER.male as readonly string[]).includes(
    voice,
  )
    ? "male"
    : "female";
}

/** Same gender, and the same Gemini voice always maps to the same OpenAI one. */
function mapVoice(voice: string, gender: TelefunGender): string {
  const source = GEMINI_LIVE_VOICES_BY_GENDER[gender] as readonly string[];
  const target = OPENAI_REALTIME_VOICES_BY_GENDER[gender];
  const index = Math.max(source.indexOf(voice), 0);
  return target[index % target.length]!;
}

function userTextItem(text: string) {
  return {
    type: "conversation.item.create",
    item: {
      type: "message",
      role: "user",
      content: [{ type: "input_text", text }],
    },
  };
}

export function readPcmRate(mimeType: unknown): number {
  const match =
    typeof mimeType === "string" ? mimeType.match(/rate=(\d+)/i) : null;
  const rate = match ? Number(match[1]) : NaN;
  return Number.isFinite(rate) && rate > 0 ? rate : 16_000;
}

/** Linear-interpolation resampler for mono little-endian PCM16. */
export function resamplePcm16(
  input: Buffer,
  fromRateHz: number,
  toRateHz: number,
): Buffer {
  const inSamples = Math.floor(input.length / 2);
  const outSamples = Math.floor((inSamples * toRateHz) / fromRateHz);
  const output = Buffer.alloc(outSamples * 2);
  const step = fromRateHz / toRateHz;
  for (let i = 0; i < outSamples; i += 1) {
    const position = i * step;
    const left = Math.floor(position);
    const right = Math.min(left + 1, inSamples - 1);
    const fraction = position - left;
    const a = input.readInt16LE(left * 2);
    const b = input.readInt16LE(right * 2);
    output.writeInt16LE(Math.round(a + (b - a) * fraction), i * 2);
  }
  return output;
}
