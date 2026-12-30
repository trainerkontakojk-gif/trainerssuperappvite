import { z } from "zod";

/**
 * Gemini Live transcription hints for both lanes. Calls are Indonesian with
 * English service terms; without hints Gemini auto-detects per chunk and can
 * render informal Indonesian as another language. Native audio models reject
 * `speechConfig.languageCode`, so the hint lives on transcription only.
 */
export const TELEFUN_TRANSCRIPTION_CONFIG = {
  languageCodes: ["id-ID", "en-US"],
  customVocabulary: [
    "OJK",
    "SLIK",
    "pinjol",
    "157",
    "BI checking",
    "debt collector",
  ],
} as const;

/**
 * Gemini Live bills every turn for the whole context window. Without
 * `triggerTokens` compression starts at 80% of the model limit (~102k), which
 * a call never reaches, so cost grows with the square of call length. From
 * 14k tokens the oldest turns are dropped down to 10k; the system instruction
 * is always kept. About the last three minutes of audio stay in context.
 */
export const TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION = {
  triggerTokens: 14_000,
  slidingWindow: { targetTokens: 10_000 },
} as const;

/** Use Gemini's default trigger and target when the explicit cap is off. */
export const TELEFUN_GEMINI_CONTEXT_WINDOW_UNCAPPED = {
  slidingWindow: {},
} as const;

export const TELEFUN_LIVE_CONTEXT_COMPRESSION_DEFAULT = true;

export type TelefunTinyAsrPolicy = Omit<
  TelefunLivePolicy,
  "contextCompressionEnabled"
> & { enabled: boolean };

export interface TelefunLivePolicy {
  contextCompressionEnabled: boolean;
  source: "default" | "policy";
  updatedAt: string | null;
  updatedByName: string | null;
}

export const telefunTranscriptSpeakerSchema = z.enum([
  "agent",
  "consumer",
]);

export const telefunTranscriptEntrySchema = z.object({
  speaker: telefunTranscriptSpeakerSchema,
  text: z.string().trim().min(1),
  startMs: z.number().finite().nonnegative(),
});

export const telefunTranscriptSchema = z.array(
  telefunTranscriptEntrySchema,
);

export type TelefunTranscriptSpeaker = z.infer<
  typeof telefunTranscriptSpeakerSchema
>;
export type TelefunTranscriptEntry = z.infer<
  typeof telefunTranscriptEntrySchema
>;

export function parseTelefunTranscript(
  input: unknown,
): TelefunTranscriptEntry[] {
  if (!Array.isArray(input)) return [];

  return input.flatMap((item) => {
    const parsed = telefunTranscriptEntrySchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}
