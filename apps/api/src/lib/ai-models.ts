import {
  AiModelInfo,
  AIProvider,
  AI_MODELS,
  SELECTABLE_MODELS,
  AI_TASK_DEFINITIONS,
  DEFAULT_AI_MODEL_ID,
  DEFAULT_IMAGE_GENERATION_MODEL_ID,
  DEFAULT_TELEFUN_OPENAI_WEBRTC_MODEL_ID,
  KETIK_PDKT_MODELS,
  TEXT_SIMULATION_MODELS,
  TEXT_MODELS,
  IMAGE_GENERATION_MODELS,
  TELEFUN_LIVE_MODELS,
  getHistoricalTelefunRealtimeModel,
} from "@trainers/types";
import type { AiModelModule } from "@trainers/types";

export {
  AI_MODELS,
  SELECTABLE_MODELS,
  DEFAULT_AI_MODEL_ID,
  DEFAULT_IMAGE_GENERATION_MODEL_ID,
  DEFAULT_TELEFUN_OPENAI_WEBRTC_MODEL_ID,
  KETIK_PDKT_MODELS,
  TEXT_MODELS,
  IMAGE_GENERATION_MODELS,
  TEXT_SIMULATION_MODELS,
  TELEFUN_LIVE_MODELS,
  getHistoricalTelefunRealtimeModel,
};

// Central policy for KETIK coaching: one primary and one bounded fallback.
// Code defaults mirror AI_TASK_DEFINITIONS from @trainers/types.
export const KETIK_REVIEW_MODELS = {
  primary: AI_TASK_DEFINITIONS.ketik_review.codeDefault,
  fallback: AI_TASK_DEFINITIONS.ketik_review_fallback.codeDefault,
} as const;

// Telefun voice scoring, content review, and annotation assistance.
export const TELEFUN_ASSESSMENT_MODEL =
  AI_TASK_DEFINITIONS.telefun_assessment.codeDefault;

// Writes the Telefun assessment text when an OpenAI model scores the audio:
// text costs 1/8 of the audio model's rate.
export const TELEFUN_OPENAI_REPORT_MODEL = "gpt-6.1-terra";

// SIDAK dashboard forecast narration ("Perbarui Prediksi").
export const SIDAK_FORECAST_MODEL =
  AI_TASK_DEFINITIONS.sidak_forecast.codeDefault;

// Legacy OpenAI wrapper fallback; distinct from the Gemini default task policy.
export const DEFAULT_OPENAI_MODEL_ID = "gpt-5.4-mini";

const LEGACY_ALIASES: Record<string, string> = {
  "gemini-3.7-flash": "gemini-3.8-flash",
  "gemini-3.6-flash": "gemini-3.8-flash",
  "gemini-3.1-flash-lite-preview": "gemini-3.1-flash-lite",
  "google/gemini-3.1-flash-lite": "gemini-3.1-flash-lite",
  "openai/gpt-4o-mini": "gpt-5.4-mini",
};

const MODEL_REGISTRY = [...AI_MODELS];
const SUPPORTED_MODEL_IDS = new Set(MODEL_REGISTRY.map((model) => model.id));
const LEGACY_MODEL_IDS = new Set(["deepseek-v4-pro", "deepseek-v4-flash"]);

export function normalizeModelId(modelId?: string | null): string {
  if (!modelId) return DEFAULT_AI_MODEL_ID;
  if (SUPPORTED_MODEL_IDS.has(modelId)) return modelId;
  if (LEGACY_MODEL_IDS.has(modelId) || modelId.includes("/")) {
    return "gpt-5.4-mini";
  }
  return LEGACY_ALIASES[modelId] || modelId;
}

export function getProviderFromModelId(modelId: string): AIProvider {
  const normalized = normalizeModelId(modelId);
  return (
    MODEL_REGISTRY.find((model) => model.id === normalized)?.provider ??
    "gemini"
  );
}

export function resolveModelProvider(modelId?: string | null): {
  modelId: string;
  provider: AIProvider;
  isFallback: boolean;
  timeoutMs?: number;
} {
  const normalized = normalizeModelId(modelId);
  const found = MODEL_REGISTRY.find((m) => m.id === normalized);
  if (found) {
    return {
      modelId: found.id,
      provider: found.provider,
      isFallback: false,
      timeoutMs: found.timeoutMs,
    };
  }
  const fallback = MODEL_REGISTRY.find(
    (model) => model.id === DEFAULT_AI_MODEL_ID,
  )!;
  return {
    modelId: fallback.id,
    provider: fallback.provider,
    isFallback: true,
    timeoutMs: fallback.timeoutMs,
  };
}

/**
 * The model name the vendor receives. Equals the registry id unless the
 * registry sets `providerModelId` (direct OpenAI GPT 6 Luna shares its vendor
 * name with the SumoPod entry, so its registry id differs).
 */
export function getProviderModelId(modelId: string): string {
  return (
    MODEL_REGISTRY.find((model) => model.id === modelId)?.providerModelId ??
    modelId
  );
}

/** Gemini 4 GenerateContent calls turn off paid cache writes (see AiModelInfo). */
export function disablesGeminiCacheWrites(modelId?: string | null): boolean {
  const normalized = normalizeModelId(modelId);
  return (
    MODEL_REGISTRY.find((model) => model.id === normalized)
      ?.disableCacheWrites === true
  );
}

/** OpenAI calls to these models choose where the prompt cache is written. */
export function usesExplicitPromptCache(modelId: string): boolean {
  return (
    MODEL_REGISTRY.find((model) => model.id === modelId)
      ?.explicitPromptCache === true
  );
}

export function supportsTemperature(modelId?: string | null): boolean {
  const normalized = normalizeModelId(modelId);
  return (
    MODEL_REGISTRY.find((model) => model.id === normalized)
      ?.supportsTemperature ?? true
  );
}

export function supportsGeminiSystemInstruction(modelId: string): boolean {
  return !modelId.includes("gemini-3-flash-preview");
}

export function getModelsForModule(
  module: AiModelModule = "default",
): AiModelInfo[] {
  if (module === "telefun") return [...TELEFUN_LIVE_MODELS];
  if (module === "ketik" || module === "pdkt") return KETIK_PDKT_MODELS;
  if (module === "qa-analyzer")
    return SELECTABLE_MODELS.filter(
      (model) => model.capabilities?.supportsText && !model.realtime,
    );
  return SELECTABLE_MODELS;
}

export function getImageGenerationMode(modelId: string): "native" | "none" {
  return (
    IMAGE_GENERATION_MODELS.find((m) => m.id === normalizeModelId(modelId))
      ?.capabilities?.imageGenerationMode ?? "none"
  );
}
