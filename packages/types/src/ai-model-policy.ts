import {
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  SELECTABLE_MODELS,
  TELEFUN_LIVE_MODELS,
  AiModelInfo,
  AIProvider,
  DEFAULT_AI_MODEL_ID,
  KETIK_PDKT_MODEL_IDS,
} from "./ai-models";

/** Provider model used only by the retired Telefun WebRTC session contract. */
export const TELEFUN_OPENAI_WEBRTC_TRANSCRIPTION_MODEL_ID =
  "gpt-4o-mini-transcribe";

export const AI_TASKS = [
  "ketik_review",
  "ketik_review_fallback",
  "pdkt_evaluation",
  "telefun_live",
  "telefun_assessment",
  "telefun_coaching",
  "sidak_forecast",
  "default_text",
] as const;

export type AiTask = (typeof AI_TASKS)[number];

export interface AiTaskDefinition {
  task: AiTask;
  label: string;
  description: string;
  codeDefault: string;
  requires: {
    supportsText?: boolean;
    supportsImage?: boolean;
    supportsAudioInput?: boolean;
  };
  providers?: readonly AIProvider[];
  /** Limits the task to these models, e.g. the ones KETIK and PDKT accept. */
  modelIds?: readonly string[];
}

export const AI_TASK_DEFINITIONS: Record<AiTask, AiTaskDefinition> = {
  ketik_review: {
    task: "ketik_review",
    modelIds: KETIK_PDKT_MODEL_IDS,
    label: "Review KETIK (Utama)",
    description: "Evaluasi coaching simulasi percakapan teks KETIK.",
    codeDefault: "gemini-3.8-flash",
    requires: { supportsText: true },
  },
  ketik_review_fallback: {
    task: "ketik_review_fallback",
    modelIds: KETIK_PDKT_MODEL_IDS,
    label: "Review KETIK (Fallback)",
    description:
      "Model cadangan bila model utama KETIK mengalami timeout atau kegagalan provider.",
    codeDefault: "gemini-3.5-flash-lite",
    requires: { supportsText: true },
  },
  pdkt_evaluation: {
    task: "pdkt_evaluation",
    modelIds: KETIK_PDKT_MODEL_IDS,
    label: "Penilaian PDKT",
    description:
      "Evaluasi balasan email agen. Selama belum diatur di sini, penilaian mengikuti model yang dipilih di pengaturan PDKT.",
    codeDefault: DEFAULT_AI_MODEL_ID,
    requires: { supportsText: true },
  },
  telefun_live: {
    task: "telefun_live",
    label: "Panggilan Telefun",
    description:
      "Model suara yang memerankan konsumen. Menjadi bawaan semua user.",
    codeDefault: DEFAULT_TELEFUN_LIVE_MODEL_ID,
    requires: {},
  },
  telefun_assessment: {
    task: "telefun_assessment",
    label: "Penilaian Telefun",
    description: "Scoring audio, content review, dan anotasi Telefun.",
    codeDefault: "gpt-6.3-astra",
    requires: { supportsText: true, supportsAudioInput: true },
    providers: ["gemini", "openai"],
  },
  telefun_coaching: {
    task: "telefun_coaching",
    providers: ["gemini", "openai", "sumopod"],
    label: "Coaching Telefun",
    description:
      "Rekomendasi coaching dari hasil penilaian Telefun (teks saja, tanpa audio).",
    codeDefault: "gpt-6.1-terra",
    requires: { supportsText: true },
  },
  sidak_forecast: {
    task: "sidak_forecast",
    label: "Prediksi Dashboard SIDAK",
    description: "Narasi ringkasan forecast dan insight performa SIDAK.",
    codeDefault: "gemini-3.8-flash",
    requires: { supportsText: true },
  },
  default_text: {
    task: "default_text",
    modelIds: KETIK_PDKT_MODEL_IDS,
    label: "Model Teks Default",
    description:
      "Fallback umum untuk simulasi KETIK dan PDKT saat opsi selectedModel kosong.",
    codeDefault: DEFAULT_AI_MODEL_ID,
    requires: { supportsText: true },
  },
};

export function isAiTask(task: unknown): task is AiTask {
  return (
    typeof task === "string" && (AI_TASKS as readonly string[]).includes(task)
  );
}

export function eligibleModelsForTask(task: AiTask): AiModelInfo[] {
  const def = AI_TASK_DEFINITIONS[task];
  if (!def) return [];
  // The live call is the only task on the realtime transport.
  if (task === "telefun_live") return [...TELEFUN_LIVE_MODELS];

  return SELECTABLE_MODELS.filter((model) => {
    // System tasks use GenerateContent, not the realtime Live transport.
    if (model.realtime) return false;
    const caps = model.capabilities;
    if (!caps) return false;

    if (def.requires.supportsText && !caps.supportsText) return false;
    if (def.requires.supportsImage && !caps.supportsImage) return false;
    if (def.requires.supportsAudioInput && !caps.supportsAudioInput)
      return false;

    if (def.providers && !def.providers.includes(model.provider)) return false;
    if (def.modelIds && !def.modelIds.includes(model.id)) return false;

    return true;
  });
}

export interface AiModelPolicyItem {
  task: AiTask;
  label: string;
  description: string;
  modelId: string;
  source: "policy" | "code";
  codeDefault: string;
  eligible: Array<{
    id: string;
    name: string;
    provider: AIProvider;
    hasPricing: boolean;
  }>;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface AiModelPolicyAuditEntry {
  id: string;
  task: AiTask;
  oldModelId: string | null;
  newModelId: string;
  changedBy: string | null;
  changedByName?: string | null;
  changedAt: string;
}

export interface AiModelPolicyListResponse {
  items: AiModelPolicyItem[];
}

export interface AiModelPolicyAuditListResponse {
  items: AiModelPolicyAuditEntry[];
}
