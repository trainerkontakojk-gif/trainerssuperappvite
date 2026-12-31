import { isGeminiLiveVoiceName } from "./telefun-voices";
import { AI_THINKING_LEVELS, type AiThinkingLevel } from "./ai-thinking-policy";

export interface AiModelCapabilities {
  supportsText: boolean;
  supportsImage: boolean;
  supportsAudioInput?: boolean;
  imageGenerationMode?: "native" | "none";
  /** Google bills generated-image output tokens at their own rate (USD per 1M). */
  imageOutputPriceUsdPerMillion?: number;
}

export const TELEFUN_GEMINI_LIVE_TRANSPORT = "gemini-live" as const;
export const TELEFUN_TRANSPORTS = [
  TELEFUN_GEMINI_LIVE_TRANSPORT,
  "openai-audio",
  "openai-webrtc",
] as const;
export type TelefunTransport = (typeof TELEFUN_TRANSPORTS)[number];

export interface AiModelRealtimeMetadata {
  transport: TelefunTransport;
  supportedTransports?: readonly TelefunTransport[];
  inputSampleRateHz: number;
  outputSampleRateHz: number;
  voiceProvider: Extract<AIProvider, "gemini" | "openai" | "elevenlabs">;
  maxSessionMinutes?: number;
  /**
   * Set when the Telefun server relays the browser's Gemini-shaped stream to
   * another vendor's realtime WebSocket. `providerModelId` is the vendor's own
   * model name; the registry id stays distinct from retired `gpt-realtime-*`.
   * `protocol` names the vendor's wire protocol: the OpenAI Realtime one
   * (OpenAI Realtime, Eleven Realtime) or OpenAI's separate GPT-Live one.
   */
  relay?: {
    protocol: "realtime" | "gpt-live";
    providerModelId: string;
    transcriptionModelId?: string;
  };
  supportsAudio: true;
  supportedThinkingLevels?: readonly AiThinkingLevel[];
}

export interface AiModelInfo {
  id: string;
  name: string;
  description: string;
  provider: AIProvider;
  timeoutMs?: number;
  capabilities?: AiModelCapabilities;
  availableModules?: readonly AiModelModule[];
  realtime?: AiModelRealtimeMetadata;
  /**
   * The vendor's own model name, when the registry id must differ from it
   * (two providers serve the same name). Sent on the wire; `id` stays the key
   * for pricing, policy and usage logs.
   */
  providerModelId?: string;
  /** False when the vendor API rejects or does not honor temperature. */
  supportsTemperature?: boolean;
  /**
   * Levels verified for this model: Gemini GenerateContent thinking levels, or
   * OpenAI reasoning efforts (MINIMAL is sent as "none").
   */
  supportedThinkingLevels?: readonly AiThinkingLevel[];
  /**
   * True when GenerateContent should send `cacheControl: { mode: "OFF" }`.
   * From 2027-01-12 Google bills Gemini 4 cache writes at 1.25x the input
   * rate; our calls get no cache reads, so writes would only add cost.
   */
  disableCacheWrites?: boolean;
  /**
   * True for OpenAI models (GPT-5.6 and later) that accept
   * `prompt_cache_options`. Cache writes cost 1.25x the input rate there, so
   * the API sends explicit mode and writes only where a caller asks for it.
   */
  explicitPromptCache?: boolean;
}

export type AIProvider = "gemini" | "openai" | "sumopod" | "elevenlabs";
export type AiModelModule =
  "ketik" | "pdkt" | "qa-analyzer" | "telefun" | "default";

export const DEFAULT_AI_MODEL_ID = "gemini-3.8-flash";
export const DEFAULT_IMAGE_GENERATION_MODEL_ID = "gemini-3.1-flash-image";
export const DEFAULT_TELEFUN_LIVE_MODEL_ID = "gemini-3.8-live";

const GEMINI_38_LIVE_MODEL = {
  id: DEFAULT_TELEFUN_LIVE_MODEL_ID,
  name: "Gemini 3.8 Live",
  description:
    "Default voice agent berlatensi rendah untuk dialog real-time yang natural.",
  provider: "gemini",
  timeoutMs: 300_000,
  capabilities: {
    supportsText: true,
    supportsImage: false,
  },
  availableModules: ["default", "telefun"],
  realtime: {
    transport: TELEFUN_GEMINI_LIVE_TRANSPORT,
    inputSampleRateHz: 16_000,
    outputSampleRateHz: 24_000,
    voiceProvider: "gemini",
    supportsAudio: true,
  },
} as const satisfies AiModelInfo;

const GEMINI_31_FLASH_LIVE_MODEL = {
  id: "gemini-3.1-flash-live-preview",
  name: "Gemini 3.1 Flash Live",
  description: "Model Gemini Flash untuk simulasi suara real-time.",
  provider: "gemini",
  timeoutMs: 300_000,
  capabilities: {
    supportsText: true,
    supportsImage: false,
  },
  availableModules: ["default", "telefun"],
  realtime: {
    transport: TELEFUN_GEMINI_LIVE_TRANSPORT,
    inputSampleRateHz: 16_000,
    outputSampleRateHz: 24_000,
    voiceProvider: "gemini",
    supportsAudio: true,
  },
} as const satisfies AiModelInfo;

export const TELEFUN_GEMINI_4_LIVE_MODEL_ID = "gemini-4-live";

const GEMINI_4_LIVE_MODEL = {
  ...GEMINI_38_LIVE_MODEL,
  id: TELEFUN_GEMINI_4_LIVE_MODEL_ID,
  name: "Gemini 4 Live",
  description:
    "Model preview untuk percakapan suara real-time berlatensi rendah.",
  realtime: {
    ...GEMINI_38_LIVE_MODEL.realtime,
    supportedThinkingLevels: AI_THINKING_LEVELS,
  },
} as const satisfies AiModelInfo;

function relayLiveModel<
  const Id extends string,
  const Provider extends "openai" | "elevenlabs",
>(input: {
  id: Id;
  name: string;
  description: string;
  provider: Provider;
  providerModelId: string;
  transcriptionModelId?: string;
  protocol?: "realtime" | "gpt-live";
}) {
  return {
    id: input.id,
    name: input.name,
    description: input.description,
    provider: input.provider,
    timeoutMs: 300_000,
    capabilities: { supportsText: true, supportsImage: false },
    availableModules: ["telefun"],
    realtime: {
      // The browser keeps the Gemini-shaped stream; the Telefun server relays.
      transport: TELEFUN_GEMINI_LIVE_TRANSPORT,
      inputSampleRateHz: 16_000,
      outputSampleRateHz: 24_000,
      voiceProvider: input.provider,
      supportsAudio: true,
      relay: {
        protocol: input.protocol ?? "realtime",
        providerModelId: input.providerModelId,
        transcriptionModelId: input.transcriptionModelId,
      },
    },
  } as const satisfies AiModelInfo;
}

/**
 * OpenAI transcription model for the agent's speech in Realtime relay calls.
 * Replaces gpt-4o-mini-transcribe (shut down 2027-02-26).
 */
export const TELEFUN_RELAY_OPENAI_TRANSCRIPTION_MODEL_ID = "gpt-live-transcribe";

/** Non-Google realtime models the Telefun server relays over WebSocket. */
export const TELEFUN_RELAY_LIVE_MODELS = [
  relayLiveModel({
    // https://developers.openai.com/api/docs/changelog (2026-12-18) and
    // pricing, checked 2026-12-19: same protocol and $0.05 per active voice
    // minute as 1.1; its extra video rate never applies, Telefun sends audio.
    id: "openai-gpt-live-1.2",
    name: "OpenAI GPT-Live 1.2",
    description:
      "Model suara OpenAI terbaru yang bisa mendengar sambil bicara (full duplex); bahasa Indonesia belum resmi didukung.",
    provider: "openai",
    providerModelId: "gpt-live-1.2",
    protocol: "gpt-live",
  }),
  relayLiveModel({
    id: "openai-gpt-live-1.1",
    name: "OpenAI GPT-Live 1.1",
    description:
      "Model suara OpenAI yang bisa mendengar sambil bicara (full duplex); bahasa Indonesia belum resmi didukung.",
    provider: "openai",
    providerModelId: "gpt-live-1.1",
    protocol: "gpt-live",
  }),
  relayLiveModel({
    id: "openai-realtime-2.1",
    name: "OpenAI Realtime 2.1",
    description:
      "Model suara OpenAI untuk simulasi real-time; biaya per menit sekitar 1,5-3x Gemini.",
    provider: "openai",
    providerModelId: "gpt-realtime-2.1",
    transcriptionModelId: TELEFUN_RELAY_OPENAI_TRANSCRIPTION_MODEL_ID,
  }),
  relayLiveModel({
    id: "openai-realtime-2.1-mini",
    name: "OpenAI Realtime 2.1 Mini",
    description: "Versi hemat OpenAI; kurang kuat untuk instruksi panjang.",
    provider: "openai",
    providerModelId: "gpt-realtime-2.1-mini",
    transcriptionModelId: TELEFUN_RELAY_OPENAI_TRANSCRIPTION_MODEL_ID,
  }),
  relayLiveModel({
    id: "elevenlabs-realtime-v1-max",
    name: "Eleven Realtime Max",
    description:
      "Model suara ElevenLabs (suara ke suara) untuk simulasi real-time.",
    provider: "elevenlabs",
    providerModelId: "eleven_realtime_v1_max",
  }),
  relayLiveModel({
    id: "elevenlabs-realtime-v1-mini",
    name: "Eleven Realtime Mini",
    description: "Versi cepat ElevenLabs untuk simulasi real-time.",
    provider: "elevenlabs",
    providerModelId: "eleven_realtime_v1_mini",
  }),
] as const;

export const TELEFUN_LIVE_MODELS = [
  GEMINI_38_LIVE_MODEL,
  GEMINI_4_LIVE_MODEL,
  GEMINI_31_FLASH_LIVE_MODEL,
  ...TELEFUN_RELAY_LIVE_MODELS,
] as const satisfies readonly AiModelInfo[];

/**
 * Gemini Live models Google has shut down (setup closes with `1008 not
 * found`). Readonly metadata for persisted pricing and usage rows; never
 * selectable and never merged into TELEFUN_LIVE_MODELS.
 */
export const TELEFUN_RETIRED_GEMINI_LIVE_MODELS = [
  {
    id: "gemini-3.0-flash-live-preview",
    name: "Gemini 3.0 Flash Live",
    description: "Sudah dihentikan Google; hanya untuk riwayat.",
    provider: "gemini",
    timeoutMs: 300_000,
    capabilities: {
      supportsText: true,
      supportsImage: false,
    },
    realtime: {
      transport: TELEFUN_GEMINI_LIVE_TRANSPORT,
      inputSampleRateHz: 16_000,
      outputSampleRateHz: 24_000,
      voiceProvider: "gemini",
      supportsAudio: true,
    },
  },
] as const satisfies readonly AiModelInfo[];

export type TelefunLiveModel = (typeof TELEFUN_LIVE_MODELS)[number];

/**
 * Readonly compatibility metadata for rows created before Telefun OpenAI
 * Realtime retirement. This registry is not selectable and is never merged
 * into the active Telefun or direct-text registries.
 */
export const TELEFUN_HISTORICAL_OPENAI_REALTIME_MODELS = [
  {
    id: "gpt-realtime-2.1",
    name: "GPT Realtime 2.1",
    description: "Metadata historis OpenAI Realtime untuk riwayat Telefun.",
    provider: "openai",
    timeoutMs: 300_000,
    capabilities: {
      supportsText: true,
      supportsImage: false,
    },
    realtime: {
      transport: "openai-audio",
      supportedTransports: ["openai-audio", "openai-webrtc"],
      inputSampleRateHz: 24_000,
      outputSampleRateHz: 24_000,
      voiceProvider: "openai",
      maxSessionMinutes: 60,
      supportsAudio: true,
    },
  },
  {
    id: "gpt-realtime-2.1-mini",
    name: "GPT Realtime 2.1 Mini",
    description: "Metadata historis OpenAI Realtime untuk riwayat Telefun.",
    provider: "openai",
    timeoutMs: 300_000,
    capabilities: {
      supportsText: true,
      supportsImage: false,
    },
    realtime: {
      transport: "openai-audio",
      supportedTransports: ["openai-audio", "openai-webrtc"],
      inputSampleRateHz: 24_000,
      outputSampleRateHz: 24_000,
      voiceProvider: "openai",
      maxSessionMinutes: 60,
      supportsAudio: true,
    },
  },
] as const satisfies readonly AiModelInfo[];

export type HistoricalTelefunOpenAiRealtimeModel =
  (typeof TELEFUN_HISTORICAL_OPENAI_REALTIME_MODELS)[number];

/** @deprecated Historical cleanup identifiers only; never use for admission. */
export type TelefunWebRtcModelId = HistoricalTelefunOpenAiRealtimeModel["id"];

/** @deprecated Historical cleanup identifiers only; never use for admission. */
export const TELEFUN_OPENAI_WEBRTC_MODEL_IDS: readonly TelefunWebRtcModelId[] =
  TELEFUN_HISTORICAL_OPENAI_REALTIME_MODELS.map((model) => model.id);

export const DEFAULT_TELEFUN_OPENAI_WEBRTC_MODEL_ID: TelefunWebRtcModelId =
  TELEFUN_HISTORICAL_OPENAI_REALTIME_MODELS[0].id;

/**
 * @deprecated Retired configuration inputs are ignored. The empty set makes
 * accidental consumers fail closed while historical cleanup retains exact IDs
 * through TELEFUN_OPENAI_WEBRTC_MODEL_IDS.
 */
export const DEFAULT_TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS: readonly TelefunWebRtcModelId[] =
  [];

/** @deprecated Retired configuration inputs are ignored and cannot admit a model. */
export function parseTelefunOpenAiWebRtcAllowedModelIds(
  _value: string | undefined,
): readonly TelefunWebRtcModelId[] {
  return DEFAULT_TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS;
}
export type TelefunLiveModelWarningReason =
  | "unknown-model"
  | "legacy-model"
  | "transport-mismatch"
  | "provider-unavailable";

export interface NormalizedTelefunLiveModelSelection {
  model: TelefunLiveModel;
  transport: TelefunTransport;
  didFallback: boolean;
  warningReason?: TelefunLiveModelWarningReason;
}

export type TelefunRelayLiveModel = (typeof TELEFUN_RELAY_LIVE_MODELS)[number];

/** True for a model the Telefun server relays to OpenAI or ElevenLabs. */
export function isRelayLiveModel(
  model: AiModelInfo | undefined,
): model is TelefunRelayLiveModel {
  return TELEFUN_RELAY_LIVE_MODELS.some((relay) => relay.id === model?.id);
}

/** True for a relay model that speaks OpenAI's GPT-Live protocol. */
export function isGptLiveModel(
  model: AiModelInfo | undefined,
): model is TelefunRelayLiveModel {
  return isRelayLiveModel(model) && model.realtime.relay.protocol === "gpt-live";
}

/** Billed per voice minute at a published rate, so it needs no pricing row. */
export function hasFixedPerMinutePrice(modelId: string): boolean {
  const model = getTelefunLiveModel(modelId);
  return model?.provider === "elevenlabs" || isGptLiveModel(model);
}

export function getTelefunLiveModel(
  modelId: string | null | undefined,
): TelefunLiveModel | undefined {
  return TELEFUN_LIVE_MODELS.find((model) => model.id === modelId);
}

/** Exact readonly lookup for persisted pre-retirement OpenAI Realtime rows. */
export function getHistoricalTelefunRealtimeModel(
  modelId: string | null | undefined,
): HistoricalTelefunOpenAiRealtimeModel | undefined {
  return TELEFUN_HISTORICAL_OPENAI_REALTIME_MODELS.find(
    (model) => model.id === modelId,
  );
}

/**
 * Readonly metadata for any retired Telefun model (OpenAI Realtime or Gemini
 * Live), for persisted rows that need a name, provider, or pricing mode.
 */
export function getRetiredTelefunModel(
  modelId: string | null | undefined,
):
  | HistoricalTelefunOpenAiRealtimeModel
  | (typeof TELEFUN_RETIRED_GEMINI_LIVE_MODELS)[number]
  | undefined {
  return (
    getHistoricalTelefunRealtimeModel(modelId) ??
    TELEFUN_RETIRED_GEMINI_LIVE_MODELS.find((model) => model.id === modelId)
  );
}

/** True only for a known historical OpenAI Realtime model identifier. */
export function isHistoricalTelefunOpenAiRealtimeModelId(
  modelId: unknown,
): modelId is TelefunWebRtcModelId {
  return (
    typeof modelId === "string" &&
    getHistoricalTelefunRealtimeModel(modelId) !== undefined
  );
}

export function isRetiredTelefunOpenAiTransport(
  transport: unknown,
): transport is Extract<TelefunTransport, "openai-audio" | "openai-webrtc"> {
  return transport === "openai-audio" || transport === "openai-webrtc";
}

/**
 * Fail-closed detector for persisted Telefun data. The exact lookup preserves
 * historical metadata semantics; the prefix guard prevents unknown old GPT
 * realtime rows from falling through to an active Gemini path.
 */
export function isRetiredTelefunOpenAiRealtimeSelection(input: {
  modelId?: unknown;
  transport?: unknown;
  selectedModel?: unknown;
}): boolean {
  return (
    isHistoricalTelefunOpenAiRealtimeModelId(input.modelId) ||
    isHistoricalTelefunOpenAiRealtimeModelId(input.selectedModel) ||
    isRetiredTelefunOpenAiTransport(input.transport) ||
    (typeof input.modelId === "string" &&
      input.modelId.startsWith("gpt-realtime-")) ||
    (typeof input.selectedModel === "string" &&
      input.selectedModel.startsWith("gpt-realtime-"))
  );
}

function getTelefunLiveModelSupportedTransports(
  model: TelefunLiveModel | undefined,
): readonly TelefunTransport[] {
  if (!model?.realtime) return [];

  const supportedTransports =
    (model.realtime as AiModelRealtimeMetadata).supportedTransports ?? [];

  return Array.from(
    new Set([model.realtime.transport, ...supportedTransports]),
  );
}

export function isValidTelefunModelTransportPair(
  modelId: string,
  transport: unknown,
): transport is TelefunTransport {
  const model = getTelefunLiveModel(modelId);
  return (
    typeof transport === "string" &&
    getTelefunLiveModelSupportedTransports(model).includes(
      transport as TelefunTransport,
    )
  );
}

export function normalizeTelefunLiveModelSelection(
  modelId?: unknown,
  transport?: unknown,
): NormalizedTelefunLiveModelSelection {
  const requestedModel =
    typeof modelId === "string" ? getTelefunLiveModel(modelId) : undefined;
  const didFallback = typeof modelId === "string" && !requestedModel;
  const model =
    requestedModel ?? getTelefunLiveModel(DEFAULT_TELEFUN_LIVE_MODEL_ID)!;
  const canonicalTransport = model.realtime.transport;
  const supportedTransports = getTelefunLiveModelSupportedTransports(model);

  let warningReason: TelefunLiveModelWarningReason | undefined;
  if (didFallback) {
    warningReason = getRetiredTelefunModel(modelId)
      ? "legacy-model"
      : "unknown-model";
  } else if (
    typeof transport === "string" &&
    supportedTransports.includes(transport as TelefunTransport)
  ) {
    return {
      model,
      transport: transport as TelefunTransport,
      didFallback,
      warningReason,
    };
  } else if (transport !== undefined && transport !== canonicalTransport) {
    warningReason = "transport-mismatch";
  }

  return {
    model,
    transport: canonicalTransport,
    didFallback,
    warningReason,
  };
}

type UnknownSettingsRecord = Record<string, unknown>;

function isSettingsRecord(value: unknown): value is UnknownSettingsRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeGeminiVoice(value: unknown): string {
  return isGeminiLiveVoiceName(value) ? value : "";
}

function normalizeIdentityVoice(value: unknown): unknown {
  if (!isSettingsRecord(value) || value.voiceName === undefined) return value;
  return { ...value, voiceName: normalizeGeminiVoice(value.voiceName) };
}

export interface TelefunPersistedSettingsNormalization<T> {
  settings: T;
  didNormalize: boolean;
}

/**
 * Projects a persisted retired Telefun selection to the active Gemini pair.
 * This is pure: callers must never write the returned object during a read.
 */
export function normalizePersistedTelefunSettings<T>(
  settings: T,
): TelefunPersistedSettingsNormalization<T> {
  if (!isSettingsRecord(settings)) {
    return { settings, didNormalize: false };
  }

  const isRetired = isRetiredTelefunOpenAiRealtimeSelection({
    modelId: settings.telefunModelId,
    transport: settings.telefunTransport,
    selectedModel: settings.selectedModel,
  });
  if (!isRetired) return { settings, didNormalize: false };

  const normalized: UnknownSettingsRecord = {
    ...settings,
    telefunModelId: DEFAULT_TELEFUN_LIVE_MODEL_ID,
    telefunTransport: TELEFUN_GEMINI_LIVE_TRANSPORT,
  };
  if (isHistoricalTelefunOpenAiRealtimeModelId(settings.selectedModel)) {
    normalized.selectedModel = DEFAULT_TELEFUN_LIVE_MODEL_ID;
  }
  if (settings.voiceName !== undefined) {
    normalized.voiceName = normalizeGeminiVoice(settings.voiceName);
  }
  if (settings.identitySettings !== undefined) {
    normalized.identitySettings = normalizeIdentityVoice(
      settings.identitySettings,
    );
  }
  if (settings.identity !== undefined) {
    normalized.identity = normalizeIdentityVoice(settings.identity);
  }

  return { settings: normalized as T, didNormalize: true };
}

export const TEXT_MODELS: AiModelInfo[] = [
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    description:
      "Model Gemini 4 untuk penalaran mendalam dan analisis multimodal.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
      supportsAudioInput: true,
    },
    supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
    supportsTemperature: false,
    disableCacheWrites: true,
  },
  {
    // https://aistudio.google.com/docs/pricing#gemini-helium, checked
    // 2026-12-19: same Standard rates as Hydrogen and "five configurable
    // thinking levels" (MINIMAL to XHIGH; XHIGH is not in AI_THINKING_LEVELS).
    // Audio input stays off until a real Telefun audio call is checked.
    id: "gemini-helium",
    name: "Gemini Helium",
    description:
      "Model Gemini pengganti Hydrogen untuk percakapan, penalaran, dan analisis multimodal.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
    },
    supportedThinkingLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
    supportsTemperature: false,
    disableCacheWrites: true,
  },
  {
    // Replaced by Gemini Helium on 2026-12-19; kept for usage history.
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    description:
      "Model Gemini 4 untuk percakapan, penalaran, dan analisis multimodal.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
      supportsAudioInput: true,
    },
    // https://aistudio.google.com/docs/thinking lists low/medium/high/xhigh;
    // XHIGH is not in AI_THINKING_LEVELS yet.
    supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
    supportsTemperature: false,
    disableCacheWrites: true,
  },
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    description: "Model Gemini cepat untuk percakapan dan analisis.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
      supportsAudioInput: true,
    },
    supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash Lite",
    description: "Model Gemini ringan dan efisien.",
    provider: "gemini",
    timeoutMs: 120_000,
    capabilities: { supportsText: true, supportsImage: true },
    supportedThinkingLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
  },
  {
    // https://developers.openai.com/api/docs/pricing, checked 2026-12-19.
    // SumoPod already owns the registry id "gpt-6-luna", so the direct
    // OpenAI entry has its own id and sends providerModelId on the wire.
    id: "openai-gpt-6-luna",
    providerModelId: "gpt-6-luna",
    name: "GPT 6 Luna (OpenAI)",
    description: "Model OpenAI hemat untuk role play dan analisis teks.",
    provider: "openai",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
    // https://developers.openai.com/api/docs/models/gpt-6-luna, checked
    // 2026-12-24: efforts none to max.
    supportedThinkingLevels: AI_THINKING_LEVELS,
    supportsTemperature: false,
    explicitPromptCache: true,
  },
  {
    id: "gpt-6.1-terra",
    name: "GPT 6.1 Terra",
    description: "Model OpenAI kelas menengah untuk analisis yang lebih dalam.",
    provider: "openai",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
    // https://developers.openai.com/api/docs/models/gpt-6.1-terra, checked
    // 2026-12-24: efforts none to max.
    supportedThinkingLevels: AI_THINKING_LEVELS,
    supportsTemperature: false,
    explicitPromptCache: true,
  },
  {
    // https://developers.openai.com/api/docs/models/gpt-6.3-astra, checked
    // 2026-12-24: the only OpenAI model that hears recordings; efforts low to
    // max (no "none").
    id: "gpt-6.3-astra",
    name: "GPT 6.3 Astra",
    description:
      "Model OpenAI terkuat, satu-satunya yang bisa mendengar rekaman.",
    provider: "openai",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: false,
      supportsAudioInput: true,
    },
    supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
    supportsTemperature: false,
    explicitPromptCache: true,
  },
  {
    // Replaced by GPT 6 Luna (OpenAI) on 2026-12-19; kept for usage history.
    id: "gpt-5.6-luna",
    name: "GPT 5.6 Luna",
    description: "Model OpenAI untuk analisis dan generasi teks.",
    provider: "openai",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
    supportsTemperature: false,
  },
  {
    id: "gpt-5.4-mini",
    name: "GPT 5.4 Mini",
    description: "Model OpenAI ringkas dan efisien.",
    provider: "openai",
    timeoutMs: 120_000,
    capabilities: { supportsText: true, supportsImage: false },
  },
  {
    id: "gemini-3.5-flash",
    name: "Gemini 3.5 Flash",
    description:
      "Model Flash terbaru untuk reasoning, coding, workflow agentic, dan analisis multimodal.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
    },
    // Not listed in https://aistudio.google.com/docs/thinking; send no level.
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash Lite",
    description: "Cepat dan efisien untuk percakapan natural.",
    provider: "gemini",
    timeoutMs: 120_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
    },
    supportedThinkingLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
  },
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash (Preview)",
    description:
      "Model Gemini 3 paling cepat untuk percakapan natural dan tugas ringan.",
    provider: "gemini",
    timeoutMs: 120_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
    },
    supportedThinkingLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
  },
  {
    id: "gemini-3.1-pro-preview",
    name: "Gemini 3.1 Pro (Preview)",
    description: "Model Gemini 3.1 paling powerful untuk tugas kompleks.",
    provider: "gemini",
    timeoutMs: 180_000,
    capabilities: {
      supportsText: true,
      supportsImage: true,
    },
    supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
  },
  GEMINI_31_FLASH_LIVE_MODEL,
  // SumoPod: OpenAI-compatible gateway (ai.sumopod.com). Text only; never a
  // Telefun model, which must stay on Gemini Live.
  {
    id: "gpt-6-luna",
    name: "GPT 6 Luna",
    description: "Model GPT 6 via SumoPod untuk role play dan analisis teks.",
    provider: "sumopod",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
  },
  {
    id: "deepseek-v4.1-flash-1017",
    name: "DeepSeek V4.1 Flash",
    description: "Model DeepSeek cepat via SumoPod untuk percakapan teks.",
    provider: "sumopod",
    timeoutMs: 120_000,
    capabilities: { supportsText: true, supportsImage: false },
  },
  {
    id: "claude-sonnet-5-5",
    name: "Claude Sonnet 5.5",
    description:
      "Model Claude Sonnet via SumoPod untuk role play dan analisis teks.",
    provider: "sumopod",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    description:
      "Model Claude Opus via SumoPod, paling teliti namun lebih lambat dan mahal.",
    provider: "sumopod",
    timeoutMs: 180_000,
    capabilities: { supportsText: true, supportsImage: false },
  },
];

/** Explicit choices for KETIK and PDKT simulations. */
export const KETIK_PDKT_MODEL_IDS = [
  "gemini-4-neon",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "openai-gpt-6-luna",
  "gpt-6.1-terra",
  "gpt-6-luna",
  "deepseek-v4.1-flash-1017",
  "claude-sonnet-5-5",
  "claude-opus-5-5",
] as const;

export const KETIK_PDKT_MODELS: AiModelInfo[] = TEXT_MODELS.filter((model) =>
  (KETIK_PDKT_MODEL_IDS as readonly string[]).includes(model.id),
);

/**
 * Maps a stored or requested KETIK/PDKT model to an allowed one. Hydrogen
 * moves to its replacement Helium, older Flash-Lite choices stay on
 * Flash-Lite, and everything else uses the default.
 */
export function coerceKetikPdktModelId(modelId: unknown): string {
  if (typeof modelId === "string") {
    if ((KETIK_PDKT_MODEL_IDS as readonly string[]).includes(modelId)) {
      return modelId;
    }
    if (modelId === "gemini-4-hydrogen") return "gemini-helium";
    if (modelId.includes("flash-lite")) return "gemini-3.5-flash-lite";
  }
  return DEFAULT_AI_MODEL_ID;
}

export const IMAGE_GENERATION_MODELS: AiModelInfo[] = [
  {
    id: "gemini-3.1-flash-image",
    name: "Gemini 3.1 Flash Image",
    description: "Model native Gemini untuk generate gambar.",
    provider: "gemini",
    timeoutMs: 120_000,
    capabilities: {
      supportsText: false,
      supportsImage: true,
      imageGenerationMode: "native",
      // ai.google.dev/gemini-api/docs/pricing, checked 2026-10-17.
      imageOutputPriceUsdPerMillion: 60,
    },
  },
];

export const AI_MODELS: AiModelInfo[] = [
  ...TEXT_MODELS,
  ...IMAGE_GENERATION_MODELS,
];

/**
 * Direct OpenAI text models that are selectable (priced and listed). KETIK and
 * PDKT accept only the ones also in KETIK_PDKT_MODEL_IDS.
 */
export const OPENAI_TEXT_MODEL_IDS = [
  "openai-gpt-6-luna",
  "gpt-6.1-terra",
  "gpt-6.3-astra",
  "gpt-5.4-mini",
] as const;

/** Active choices, not every model retained for legacy runtime metadata. */
export const SELECTABLE_MODEL_IDS: readonly string[] = [
  ...KETIK_PDKT_MODEL_IDS,
  ...OPENAI_TEXT_MODEL_IDS,
  ...TELEFUN_LIVE_MODELS.map((model) => model.id),
  ...IMAGE_GENERATION_MODELS.map((model) => model.id),
];

export const SELECTABLE_MODELS: AiModelInfo[] = [
  ...AI_MODELS,
  ...TELEFUN_LIVE_MODELS,
].filter(
  (model, index, models) =>
    SELECTABLE_MODEL_IDS.includes(model.id) &&
    models.findIndex((candidate) => candidate.id === model.id) === index,
);

export const TEXT_SIMULATION_MODELS = TEXT_MODELS.filter(
  (model) => !model.id.includes("tts"),
);

// Newest first, based on when each model became available in the app.
const MODEL_IDS_NEWEST_FIRST = [
  "gpt-6.3-astra",
  "gemini-helium",
  "openai-gpt-6-luna",
  "gpt-6.1-terra",
  "gemini-4-neon",
  "gemini-4-live",
  "claude-sonnet-5-5",
  "claude-opus-5-5",
  "gpt-6-luna",
  "deepseek-v4.1-flash-1017",
  "gemini-4-hydrogen",
  "gemini-3.8-live",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-live-preview",
  "gemini-3.1-flash-image",
];

const modelRank = new Map(MODEL_IDS_NEWEST_FIRST.map((id, rank) => [id, rank]));

export function sortModelOptionsByRecency<T extends { id: string }>(
  models: readonly T[],
): T[] {
  const unranked = modelRank.size;
  return [...models].sort(
    (a, b) =>
      (modelRank.get(a.id) ?? unranked) - (modelRank.get(b.id) ?? unranked),
  );
}
