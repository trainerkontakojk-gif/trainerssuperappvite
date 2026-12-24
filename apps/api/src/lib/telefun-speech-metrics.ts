import type { VoiceQualityAssessment } from "@trainers/types";

// Unicode word boundaries prevent matching "gitu" in "begitu", etc.
export const TELEFUN_FILLER_PATTERNS = [
  "apa\\s+ya",
  "e+h",
  "h+m+",
  "e+m+",
  "anu",
  "gitu",
  "e{2,}",
] as const;

export function countTelefunFillers(text: string) {
  const fillers = [
    ...text.matchAll(
      new RegExp(
        `(?<![\\p{L}\\p{N}_])(?:${TELEFUN_FILLER_PATTERNS.join("|")})(?![\\p{L}\\p{N}_])`,
        "giu",
      ),
    ),
  ].map((match) => match[0]);
  return {
    fillerCount: fillers.length,
    fillerExamples: [...new Set(fillers)].slice(0, 10),
  };
}

export function computeTelefunSpeechMetrics(
  transcript: string,
  speakingSeconds: number,
) {
  const audibleText = transcript.replace(/\[tidak jelas\]/giu, " ");
  const wordCount =
    audibleText.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return {
    transcript,
    wordCount,
    speakingSeconds,
    wordsPerMinute:
      speakingSeconds < 5
        ? null
        : Math.round((wordCount * 60) / speakingSeconds),
    ...countTelefunFillers(audibleText),
  };
}
export type TelefunSpeechMetrics = ReturnType<
  typeof computeTelefunSpeechMetrics
> & {
  wordsPerMinute: number;
};

/** Only new/fresh results enter this path; historical assessments stay untouched. */
export function applyTelefunSpeechMetrics(
  assessment: VoiceQualityAssessment,
  metrics: TelefunSpeechMetrics,
): VoiceQualityAssessment {
  const clamp = (score: number, min: number, max: number) =>
    Math.max(min, Math.min(max, score));
  const wpm = metrics.wordsPerMinute;
  const rateBand: readonly [number, number] =
    wpm >= 130 && wpm <= 150
      ? [9, 10]
      : wpm >= 120 && wpm <= 165
        ? [7, 8]
        : assessment.speakingRate.score <= 3
          ? [0, 3]
          : [4, 6];
  const fillerBand: readonly [number, number] =
    metrics.fillerCount === 0
      ? [9, 10]
      : metrics.fillerCount <= 2
        ? [7, 8]
        : metrics.fillerCount <= 6
          ? [4, 6]
          : [0, 3];
  const speakingRate = {
    ...assessment.speakingRate,
    wordsPerMinute: wpm,
    score: clamp(assessment.speakingRate.score, rateBand[0], rateBand[1]),
  };
  const fillerWords = {
    ...assessment.fillerWords,
    count: metrics.fillerCount,
    examples: metrics.fillerExamples,
    score: clamp(assessment.fillerWords.score, fillerBand[0], fillerBand[1]),
  };
  const overallScore =
    (speakingRate.score +
      assessment.intonation.score +
      assessment.articulation.score +
      fillerWords.score +
      assessment.emotionalTone.score) /
    5;
  return {
    ...assessment,
    transcript: metrics.transcript,
    speakingRate,
    fillerWords,
    overallScore,
    // The first parse may have built a profile from provider guesses. Rebuild it.
    communicationProfile: null,
  };
}
