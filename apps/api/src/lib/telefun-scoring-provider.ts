import type { TelefunTranscriptEntry } from "@trainers/types";
import type { TelefunSpeechMetrics } from "./telefun-transcription";

/** What a provider needs to score one agent recording. */
export interface TelefunScoringInput {
  modelId: string;
  userId: string;
  sessionId: string;
  scenarioTitle: string;
  /** Agent-only WebM as recorded. */
  recording: Buffer;
  /** The two-way transcript written during the call; may be empty. */
  liveTranscript: TelefunTranscriptEntry[];
  signal?: AbortSignal;
  /** Re-reads capture and claim state; a reason means: stop, spend nothing. */
  admissionError: () => Promise<string | null>;
}

/** Unvalidated model output plus the measured facts that override it. */
export type TelefunScoringOutput =
  | {
      success: true;
      /** Shaped like `TELEFUN_VOICE_ASSESSMENT_JSON_SCHEMA`; not parsed yet. */
      rawAssessment: unknown;
      speechMetrics: TelefunSpeechMetrics;
      /** The transcript the content review quotes from. */
      transcript: TelefunTranscriptEntry[];
      /** Set only when the recording corrected the call transcript. */
      reviewTranscript: TelefunTranscriptEntry[] | null;
    }
  | { success: false; error: string };

export const TELEFUN_INVALID_ASSESSMENT_ERROR =
  "Format hasil analisis tidak valid.";

/** Score meaning per indicator, the same for every provider. */
export const TELEFUN_SCORE_BANDS = {
  speakingRate:
    "9-10 = ideal 130-150 WPM sangat nyaman; 7-8 = sedikit di luar ideal (120-129 atau 151-165) masih jelas; 4-6 = terlalu lambat (<120) atau terlalu cepat (>165) mengganggu pemahaman; 0-3 = sangat lambat/cepat tidak profesional.",
  intonation:
    "0-3 = datar/monoton sepanjang sesi; 4-6 = variasi minimal, kadang hidup; 7-8 = variasi baik cukup ekspresif; 9-10 = sangat hidup, antusias, penekanan tepat.",
  articulation:
    "0-3 = banyak bergumam/tidak jelas; 4-6 = cukup jelas tapi beberapa kata kurang presisi; 7-8 = jelas sebagian besar; 9-10 = sangat jelas dan presisi.",
  fillerWords:
    "9-10 = 0 filler; 7-8 = 1-2 filler wajar; 4-6 = 3-6 filler cukup mengganggu; 0-3 = >6 filler sangat mengganggu.",
  emotionalTone:
    "0-3 = tidak empatik/ragu/datar; 4-6 = cukup empatik namun kadang datar; 7-8 = empatik, sabar, hangat; 9-10 = sangat empatik, hangat, percaya diri, tulus.",
} as const;
