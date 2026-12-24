import { randomUUID } from "crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { AiThinkingLevel } from "@trainers/types";
import {
  DEFAULT_OPENAI_MODEL_ID,
  getProviderModelId,
  resolveModelProvider,
  supportsTemperature,
  usesExplicitPromptCache,
} from "./ai-models";
import { logAiUsage, UsageContext } from "./ai-usage";
import { sanitizeAiResponse } from "./ai-sanitize";

export interface OpenAIResponse {
  success: boolean;
  text?: string;
  error?: string;
}

type Content = { role: string; parts: { text: string }[] };

/** A recording as OpenAI's `input_audio` accepts it (max 20 min, 50 MiB). */
export interface OpenAIAudio {
  mimeType: "audio/mpeg";
  data: Buffer;
}

type InputMessage =
  | { role: "user" | "assistant"; content: string }
  | {
      role: "user";
      content: Array<
        | { type: "input_text"; text: string }
        | { type: "input_audio"; audio_url: string }
      >;
    }
  | {
      role: "developer";
      content: Array<{
        type: "input_text";
        text: string;
        prompt_cache_breakpoint: { mode: "explicit" };
      }>;
    };

const REASONING_EFFORT: Record<AiThinkingLevel, string> = {
  MINIMAL: "none",
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
};

type ResponsesUsage = {
  input_tokens?: unknown;
  input_tokens_details?: { cached_tokens?: unknown };
  output_tokens?: unknown;
  total_tokens?: unknown;
};
type ResponsesData = {
  status?: unknown;
  incomplete_details?: unknown;
  output_text?: unknown;
  output?: Array<{
    content?: Array<{
      type?: unknown;
      text?: unknown;
      refusal?: unknown;
    }>;
  }>;
  usage?: ResponsesUsage;
};

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function extractText(data: ResponsesData): string {
  if (typeof data.output_text === "string") return data.output_text;
  return (data.output ?? [])
    .flatMap((item) => item.content ?? [])
    .filter(
      (part) => part.type === "output_text" && typeof part.text === "string",
    )
    .map((part) => part.text as string)
    .join("");
}

function hasRefusal(data: ResponsesData): boolean {
  return (data.output ?? []).some((item) =>
    (item.content ?? []).some((part) => part.type === "refusal"),
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function errorMessage(status: number, body: string): string {
  let detail: string | undefined;
  try {
    const parsed: unknown = JSON.parse(body);
    if (
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      parsed.error &&
      typeof parsed.error === "object" &&
      "message" in parsed.error &&
      typeof parsed.error.message === "string"
    ) {
      detail = parsed.error.message;
    }
  } catch {
    // Ignore malformed vendor errors.
  }
  if (status === 401)
    return detail
      ? `API Key OpenAI tidak valid: ${detail}`
      : "API Key OpenAI tidak valid.";
  if (status === 429) return "Server AI sedang sibuk. Coba lagi.";
  if (status === 403)
    return detail ? `OpenAI menolak akses: ${detail}` : "OpenAI menolak akses.";
  return detail || `Gagal menghubungi server AI (Error ${status}).`;
}

export async function generateOpenAIContent(options: {
  model?: string;
  systemInstruction?: string;
  /**
   * Writes the system instruction to the prompt cache. Only for instructions
   * repeated word for word within 30 minutes (the turns of one chat): a write
   * costs 1.25x the input rate, a read 0.05-0.1x.
   */
  cacheSystemInstruction?: boolean;
  /** Level from `resolveAiThinkingLevel`; undefined keeps the model default. */
  thinkingLevel?: AiThinkingLevel;
  contents: Content[];
  /** Heard with the last message. Only models with `supportsAudioInput`. */
  audio?: OpenAIAudio;
  maxOutputTokens?: number;
  temperature?: number;
  responseMimeType?: string;
  responseSchema?: unknown;
  usageContext?: UsageContext;
  userId?: string;
  sanitizeOutput?: boolean;
  signal?: AbortSignal;
}): Promise<OpenAIResponse> {
  const requestId = `openai-${randomUUID()}`;
  const apiKey = process.env.OPENAI_API_KEY;
  const { modelId, timeoutMs } = resolveModelProvider(
    options.model ?? DEFAULT_OPENAI_MODEL_ID,
  );
  const logTerminal = async (
    status: "success" | "failed" | "timeout",
    tokens: ResponsesUsage = {},
    errorMessage?: string,
  ) => {
    if (!options.usageContext || !options.userId) return;
    const inputTokens = tokenCount(tokens.input_tokens);
    const outputTokens = tokenCount(tokens.output_tokens);
    const totalTokens = tokenCount(tokens.total_tokens) || inputTokens + outputTokens;
    await logAiUsage({
      requestId,
      userId: options.userId,
      provider: "openai",
      modelId,
      usageContext: options.usageContext,
      tokens: {
        inputTokens,
        outputTokens,
        totalTokens,
        inputTextTokens: inputTokens,
        cachedInputTextTokens: tokenCount(tokens.input_tokens_details?.cached_tokens),
      },
      status,
      errorMessage,
    });
  };

  if (!apiKey) {
    await logTerminal("failed", {}, "OPENAI_API_KEY belum dikonfigurasi.");
    return { success: false, error: "OPENAI_API_KEY belum dikonfigurasi." };
  }

  const explicitCache = usesExplicitPromptCache(modelId);
  const input: InputMessage[] = [];
  // Top-level `instructions` cannot carry a cache breakpoint.
  const cachedInstruction =
    explicitCache && options.cacheSystemInstruction
      ? options.systemInstruction
      : undefined;
  if (cachedInstruction) {
    input.push({
      role: "developer",
      content: [
        {
          type: "input_text",
          text: cachedInstruction,
          prompt_cache_breakpoint: { mode: "explicit" },
        },
      ],
    });
  }
  for (const content of options.contents) {
    const role = content.role === "model" || content.role === "assistant"
      ? "assistant"
      : content.role === "user"
        ? "user"
        : undefined;
    if (!role) {
      const error = "Format pesan AI tidak didukung.";
      await logTerminal("failed", {}, error);
      return { success: false, error };
    }
    input.push({ role, content: content.parts.map((part) => part.text).join(" ") });
  }
  if (options.audio) {
    const last = input.pop();
    if (last?.role !== "user" || typeof last.content !== "string") {
      const error = "Format pesan AI tidak didukung.";
      await logTerminal("failed", {}, error);
      return { success: false, error };
    }
    const { mimeType, data } = options.audio;
    input.push({
      role: "user",
      content: [
        { type: "input_text", text: last.content },
        {
          type: "input_audio",
          audio_url: `data:${mimeType};base64,${data.toString("base64")}`,
        },
      ],
    });
  }
  const body: Record<string, unknown> = {
    model: getProviderModelId(modelId),
    instructions: cachedInstruction ? undefined : options.systemInstruction,
    input,
    store: false,
  };
  if (options.maxOutputTokens) body.max_output_tokens = options.maxOutputTokens;
  if (explicitCache) body.prompt_cache_options = { mode: "explicit" };
  if (options.thinkingLevel) {
    body.reasoning = { effort: REASONING_EFFORT[options.thinkingLevel] };
  }
  if (supportsTemperature(modelId)) {
    body.temperature = options.temperature ?? 0.7;
  }
  if (options.responseMimeType === "application/json") {
    body.text = options.responseSchema
      ? {
          format: {
            type: "json_schema",
            name: "response",
            strict: true,
            schema: options.responseSchema,
          },
        }
      : { format: { type: "json_object" } };
  }

  try {
    let response: Response | undefined;
    const attempts = options.usageContext?.module === "telefun" ? 2 : 4;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      options.signal?.throwIfAborted();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs ?? 120_000);
      try {
        response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          signal: options.signal
            ? AbortSignal.any([options.signal, controller.signal])
            : controller.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
      } finally {
        clearTimeout(timer);
      }
      options.signal?.throwIfAborted();
      if (
        response.ok ||
        (response.status !== 429 && response.status < 500) ||
        attempt === attempts
      ) {
        break;
      }
      await delay(attempt * 500, undefined, { signal: options.signal });
    }

    if (!response?.ok) {
      const error = errorMessage(
        response?.status ?? 500,
        response ? await response.text() : "",
      );
      options.signal?.throwIfAborted();
      await logTerminal("failed", {}, error);
      return { success: false, error };
    }

    const data = (await response.json()) as ResponsesData;
    options.signal?.throwIfAborted();
    if (data.status === "incomplete") {
      const error = "Respons AI tidak lengkap. Coba lagi.";
      await logTerminal("failed", data.usage, error);
      return { success: false, error };
    }
    if (hasRefusal(data)) {
      const error = "AI menolak memproses permintaan tersebut.";
      await logTerminal("failed", data.usage, error);
      return { success: false, error };
    }

    const rawText = extractText(data).trim();
    if (!rawText) {
      const error = "AI tidak mengembalikan jawaban yang valid.";
      await logTerminal("failed", data.usage, error);
      return { success: false, error };
    }

    await logTerminal("success", data.usage);
    return {
      success: true,
      text:
        options.sanitizeOutput === false
          ? rawText
          : sanitizeAiResponse(rawText),
    };
  } catch (error) {
    console.error("[OpenAI] Error:", error);
    const cancelled = options.signal?.aborted === true;
    const timeout = cancelled || isAbortError(error);
    const reason = options.signal?.reason;
    const message = cancelled
      ? `cancelled: ${reason instanceof Error ? reason.message : String(reason)}`
      : timeout
      ? "Permintaan AI timeout. Coba lagi."
      : "Terjadi kesalahan koneksi ke server AI.";
    await logTerminal(timeout ? "timeout" : "failed", {}, message);
    return { success: false, error: message };
  }
}
