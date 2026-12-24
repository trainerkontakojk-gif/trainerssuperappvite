export class PermanentScoringError extends Error {
  readonly code: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "PermanentScoringError";
    this.code = code || "PERMANENT_ERROR";
  }
}

export class TransientScoringError extends Error {
  readonly code: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "TransientScoringError";
    this.code = code || "TRANSIENT_ERROR";
  }
}

export const TELEFUN_INVALID_ASSESSMENT_ERROR =
  "Format hasil analisis tidak valid.";

export const TELEFUN_AGENT_TRANSCRIPTION_ERROR =
  "Transkrip rekaman agen gagal dibuat.";

/** Shown to the user as-is: the remedy is a new call, not another analysis. */
export const TELEFUN_AGENT_SHORT_SPEECH_ERROR =
  "Rekaman bicara agen terlalu pendek untuk dinilai (minimal 5 detik).";

export function classifyScoringError(error: unknown): "transient" | "permanent" {
  if (error instanceof PermanentScoringError) return "permanent";
  if (error instanceof TransientScoringError) return "transient";

  const msg = error instanceof Error ? error.message : String(error);
  // A fresh model response can repair malformed output within the retry budget.
  if (
    msg === TELEFUN_AGENT_TRANSCRIPTION_ERROR ||
    msg === TELEFUN_INVALID_ASSESSMENT_ERROR
  ) {
    return "transient";
  }
  const lower = msg.toLowerCase();

  const permanentPatterns = [
    "not found",
    "no agent audio",
    "unauthorized",
    "invalid assessment",
    "format hasil analisis",
    "bad request",
    "permanent",
    "invalid shape",
  ];

  for (const pat of permanentPatterns) {
    if (lower.includes(pat)) return "permanent";
  }

  const transientPatterns = [
    "timeout",
    "timed out",
    "econnrefused",
    "econnreset",
    "rate limit",
    "too many requests",
    "429",
    "download",
    "transient",
    "database unavailable",
    "failed to download",
    "eai_again",
    "etimedout",
    "eaddrinfo",
    "socket",
    "network",
    "internal server error",
    "service unavailable",
  ];

  for (const pat of transientPatterns) {
    if (lower.includes(pat)) return "transient";
  }

  // Treat 4xx errors (except 429) as permanent
  if (lower.includes("4") && !lower.includes("429")) {
    const fourxxMatch = msg.match(/\b(4\d{2})\b/);
    if (fourxxMatch && fourxxMatch[1] !== "429") return "permanent";
  }

  // Treat 5xx errors as transient (only actual HTTP status codes)
  if (msg.match(/\b5\d{2}\b/)) {
    return "transient";
  }

  // Default: treat unknown as permanent to avoid infinite retry loops
  return "permanent";
}

export const MAX_SCORING_ATTEMPTS = 3;

const BACKOFF_MS = [30_000, 120_000, 300_000];

export function calculateBackoffMs(attemptCount: number): number {
  if (attemptCount <= 0) return BACKOFF_MS[0];
  const idx = Math.min(attemptCount - 1, BACKOFF_MS.length - 1);
  return BACKOFF_MS[idx];
}

export function calculateNextAttemptAt(attemptCount: number): Date {
  const backoffMs = calculateBackoffMs(attemptCount);
  return new Date(Date.now() + backoffMs);
}
