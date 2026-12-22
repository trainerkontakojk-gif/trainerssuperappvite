import {
  Content,
  GoogleGenAI,
  Modality,
} from "@google/genai";
import type { AiThinkingLevel } from "@trainers/types";
import { randomUUID } from "crypto";
import { getGeminiProxyFetch } from "./gemini-proxy";
import {
  AI_MODELS,
  DEFAULT_AI_MODEL_ID,
  disablesGeminiCacheWrites,
  getProviderFromModelId,
  supportsGeminiSystemInstruction,
} from "./ai-models";
import { logAiUsage, UsageContext } from "./ai-usage";
import { sanitizeAiResponse } from "./ai-sanitize";

export interface GeminiResponse {
  success: boolean;
  text?: string;
  images?: string[];
  error?: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const fetch = getGeminiProxyFetch();
  return new GoogleGenAI({
    apiKey,
    // SDK 3.x defaults to v1, which does not serve every model and feature.
    apiVersion: "v1beta",
    ...(fetch ? { httpOptions: { fetch } } : {}),
  });
}

/**
 * Gemini 4 bills cache writes from 2027-01-12 (AiModelInfo.disableCacheWrites).
 * Cache reads stay allowed. The field goes in the request body.
 */
function geminiCacheWriteOptions(modelName: string) {
  if (!disablesGeminiCacheWrites(modelName)) return {};
  return {
    httpOptions: { extraBody: { cacheControl: { mode: "OFF" } } },
  };
}

function resolveResponseText(response: {
  text?: unknown;
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}): string {
  if (typeof response.text === "function") {
    try {
      return (response as { text: () => string }).text();
    } catch {
      /* fallthrough */
    }
  }
  if (typeof response.text === "string") {
    return response.text;
  }
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

function resolveResponseImages(response: any): string[] {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p: any) => p.inlineData)
    .map(
      (p: any) => `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`,
    );
}

export async function generateGeminiContent(options: {
  model?: string;
  systemInstruction?: string;
  contents: Content[];
  responseMimeType?: string;
  responseSchema?: any;
  responseModalities?: Modality[];
  // Keep the API's uppercase wire enum; @google/genai's ThinkingConfig type
  // currently declares lowercase strings despite its uppercase enum values.
  thinkingLevel?: AiThinkingLevel;
  usageContext?: UsageContext;
  userId?: string;
  sanitizeOutput?: boolean;
  abortSignal?: AbortSignal;
}): Promise<GeminiResponse> {
  const requestId = ["gemini", randomUUID()].join("-");
  const modelName = options.model || DEFAULT_AI_MODEL_ID;
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

    const ai = getGeminiClient();
    const supportsSystemInstruction =
      supportsGeminiSystemInstruction(modelName);

    let systemInstruction: string | undefined;
    let contents = options.contents;

    if (options.systemInstruction) {
      if (supportsSystemInstruction) {
        systemInstruction = options.systemInstruction;
      } else {
        contents = injectSystemInstructionIntoContents(
          options.contents,
          options.systemInstruction,
        );
      }
    }

    const modelInfo = AI_MODELS.find((m) => m.id === modelName);
    const timeoutMs = modelInfo?.timeoutMs ?? 120_000;

    const generateWithTimeout = async () => {
      options.abortSignal?.throwIfAborted();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new Error(`Gemini request timed out after ${timeoutMs}ms`)),
          timeoutMs,
        );
      });
      try {
        return await Promise.race([
          ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              abortSignal: options.abortSignal,
              responseMimeType: options.responseMimeType,
              responseSchema: options.responseSchema,
              responseModalities: options.responseModalities,
              ...geminiCacheWriteOptions(modelName),
              ...(options.thinkingLevel
                ? { thinkingConfig: { thinkingLevel: options.thinkingLevel } }
                : {}),
            } as any,
          }),
          timeoutPromise,
        ]);
      } finally {
        // A settled call must not leave a live timer holding the process open.
        clearTimeout(timer);
      }
    };

    let response: any;
    try {
      response = await generateWithTimeout();
    } catch (firstError: unknown) {
      const err = firstError as { message?: string };
      if (
        !options.abortSignal?.aborted &&
        err?.message?.includes("Developer instruction is not enabled") &&
        options.systemInstruction &&
        supportsSystemInstruction
      ) {
        console.warn(
          `[Gemini] Model "${modelName}" does not support developer instruction. Injecting into contents.`,
        );
        contents = injectSystemInstructionIntoContents(
          options.contents,
          options.systemInstruction,
        );
        systemInstruction = undefined;
        response = await generateWithTimeout();
      } else {
        throw firstError;
      }
    }

    if (options.usageContext && options.userId) {
      const usage = (response as { usageMetadata?: Record<string, unknown> })
        ?.usageMetadata;
      if (usage) {
        const inputTokens =
          typeof usage.promptTokenCount === "number"
            ? usage.promptTokenCount
            : 0;
        // Cached input is already included in promptTokenCount. Put only that
        // subset in the cached input bucket; keep the rest unspecified so the
        // canonical calculator neither loses nor double-charges prompt tokens.
        const cachedInputTokens =
          typeof usage.cachedContentTokenCount === "number"
            ? Math.max(0, Math.min(inputTokens, usage.cachedContentTokenCount))
            : 0;
        // Google bills thinking tokens as output; candidatesTokenCount excludes them.
        const outputTokens =
          (typeof usage.candidatesTokenCount === "number"
            ? usage.candidatesTokenCount
            : 0) +
          (typeof usage.thoughtsTokenCount === "number"
            ? usage.thoughtsTokenCount
            : 0);
        // Generated images are reported per modality and billed at the image rate.
        const outputImageTokens = Array.isArray(usage.candidatesTokensDetails)
          ? (usage.candidatesTokensDetails as Record<string, unknown>[])
              .filter((detail) => detail?.modality === "IMAGE")
              .reduce(
                (sum, detail) =>
                  sum +
                  (typeof detail.tokenCount === "number"
                    ? detail.tokenCount
                    : 0),
                0,
              )
          : 0;
        const totalTokens =
          typeof usage.totalTokenCount === "number"
            ? usage.totalTokenCount
            : inputTokens + outputTokens;

        if (inputTokens > 0 || outputTokens > 0) {
          await logAiUsage({
            requestId,
            userId: options.userId,
            provider: getProviderFromModelId(modelName),
            modelId: modelName,
            usageContext: options.usageContext,
            tokens: {
              inputTokens,
              outputTokens,
              totalTokens,
              ...(cachedInputTokens > 0
                ? {
                    inputTextTokens: cachedInputTokens,
                    cachedInputTextTokens: cachedInputTokens,
                  }
                : {}),
              ...(outputImageTokens > 0 ? { outputImageTokens } : {}),
            },
          });
        }
      }
    }

    const rawText = resolveResponseText(response);
    const images = resolveResponseImages(response);
    const shouldSanitize = options.sanitizeOutput !== false;
    return {
      success: true,
      text: shouldSanitize ? sanitizeAiResponse(rawText) : rawText,
      images: images.length > 0 ? images : undefined,
    };
  } catch (error) {
    console.error("[Gemini] Error:", error);
    if (options.usageContext && options.userId) {
      // A failed call is logged like OpenAI and SumoPod do, so Monitoring
      // shows when Gemini runs out of quota instead of silently missing rows.
      const failure = describeGeminiFailure(error, options.abortSignal);
      await logAiUsage({
        requestId,
        userId: options.userId,
        provider: getProviderFromModelId(modelName),
        modelId: modelName,
        usageContext: options.usageContext,
        tokens: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        status: failure.status,
        errorMessage: failure.message,
      });
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Short, safe reason for a failed Gemini call, kept in ai_usage_logs. Only a
 * category and the HTTP status: provider messages can echo request details.
 */
function describeGeminiFailure(
  error: unknown,
  abortSignal?: AbortSignal,
): { status: "failed" | "timeout"; message: string } {
  if (abortSignal?.aborted)
    return { status: "timeout", message: "Permintaan Gemini dibatalkan." };
  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith("Gemini request timed out"))
    return { status: "timeout", message: "Permintaan Gemini timeout." };
  if (message === "GEMINI_API_KEY is not set")
    return { status: "failed", message: "GEMINI_API_KEY belum diatur." };
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === "number" && status >= 400 && status <= 599) {
    return {
      status: "failed",
      message:
        status === 429
          ? "Kuota atau batas Gemini habis (HTTP 429)."
          : status >= 500
            ? `Server Gemini bermasalah (HTTP ${status}).`
            : `Gemini menolak permintaan (HTTP ${status}).`,
    };
  }
  return { status: "failed", message: "Gagal menghubungi Gemini." };
}

function injectSystemInstructionIntoContents(
  contents: Content[],
  systemInstruction?: string,
): Content[] {
  if (!systemInstruction) return contents;
  const boundary = `BLOCK_${randomUUID().replace(/-/g, "")}`;
  const instructionText = `\n[SYSTEM_CONTEXT_START:${boundary}]\n${systemInstruction}\n[SYSTEM_CONTEXT_END:${boundary}]\n\n[USER_INPUT_START:${boundary}]\n`;
  const footerText = `\n[USER_INPUT_END:${boundary}]`;

  const cloned = [...contents];
  const firstUserIdx = cloned.findIndex(
    (c) => c?.role === "user" && Array.isArray(c?.parts),
  );
  if (firstUserIdx >= 0) {
    const firstUser = { ...cloned[firstUserIdx] };
    const firstParts = [...(firstUser.parts || [])];
    const firstTextIdx = firstParts.findIndex(
      (p) => typeof p?.text === "string",
    );
    if (firstTextIdx >= 0) {
      firstParts[firstTextIdx] = {
        ...firstParts[firstTextIdx],
        text: `${instructionText}${(firstParts[firstTextIdx].text || "").trim()}${footerText}`,
      };
    } else {
      firstParts.unshift({ text: instructionText });
      firstParts.push({ text: footerText });
    }
    firstUser.parts = firstParts;
    cloned[firstUserIdx] = firstUser;
  } else {
    cloned.unshift({
      role: "user",
      parts: [{ text: instructionText }, { text: footerText }],
    });
  }
  return cloned;
}
