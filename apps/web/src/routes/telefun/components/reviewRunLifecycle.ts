import { ApiError } from "../../../lib/api";
import { isTelefunRecordScored, type CallRecord } from "../types";

/** Satu percobaan telaah yang dimulai di halaman ini. */
export type ReviewRun =
  | { kind: "analyze"; startedAt: number }
  /** `previous`: hasil yang tetap tampil sampai hasil baru terbukti ada. */
  | { kind: "rerun"; startedAt: number; previous: CallRecord };

export type ReviewRunState =
  | { status: "idle" }
  /** Pemeriksaan manual tanpa percobaan di halaman ini. */
  | { status: "refreshing" }
  /** POST penilaian belum dijawab. */
  | { status: "requesting"; run: ReviewRun }
  /** Jawaban POST tidak diketahui, atau status diperiksa saat menunggu. */
  | { status: "confirming"; run: ReviewRun }
  /** Server memastikan telaah ulang masih berjalan. */
  | { status: "waiting"; run: ReviewRun }
  /** Server juga tidak bisa ditanya: bukan berhasil, bukan gagal. */
  | { status: "unknown"; run: ReviewRun }
  /** Pemeriksaan manual dari keadaan `unknown`. */
  | { status: "rechecking"; run: ReviewRun }
  | { status: "failed"; run: ReviewRun; reason: string | null };

export type ReviewRunEvent =
  | { type: "start"; run: ReviewRun }
  | { type: "check" }
  | { type: "outcome-unknown" }
  | { type: "server-row"; record: CallRecord }
  | { type: "unreachable" }
  | { type: "failed"; reason?: string }
  | { type: "succeeded" };

export const IDLE_REVIEW_RUN: ReviewRunState = { status: "idle" };

export function isServerScoring(record: CallRecord): boolean {
  return (
    record.scoringStatus === "pending" || record.scoringStatus === "processing"
  );
}

/**
 * Telaah ulang yang gagal mengembalikan baris ke `completed` tanpa mengubah
 * waktu selesainya. Isi ikut dibandingkan karena pekerja scoring dapat menutup
 * klaim basi dengan hasil lama dan waktu selesai yang baru.
 */
function hasNewResult(previous: CallRecord, record: CallRecord): boolean {
  return (
    isTelefunRecordScored(record) &&
    record.scoringCompletedAt !== previous.scoringCompletedAt &&
    JSON.stringify(record.voiceAssessment) !==
      JSON.stringify(previous.voiceAssessment)
  );
}

/** Arti baris server terbaru bagi satu percobaan telaah. */
export function readServerOutcome(
  run: ReviewRun,
  record: CallRecord,
): "running" | "succeeded" | "failed" {
  if (isServerScoring(record)) return "running";
  const succeeded =
    run.kind === "rerun"
      ? hasNewResult(run.previous, record)
      : isTelefunRecordScored(record);
  return succeeded ? "succeeded" : "failed";
}

export function reviewRunReducer(
  state: ReviewRunState,
  event: ReviewRunEvent,
): ReviewRunState {
  switch (event.type) {
    case "start":
      return state.status === "idle" || state.status === "failed"
        ? { status: "requesting", run: event.run }
        : state;
    case "check":
      if (state.status === "idle" || state.status === "failed")
        return { status: "refreshing" };
      if (state.status === "waiting")
        return { status: "confirming", run: state.run };
      if (state.status === "unknown")
        return { status: "rechecking", run: state.run };
      return state;
    case "outcome-unknown":
      return state.status === "requesting"
        ? { status: "confirming", run: state.run }
        : state;
    case "server-row": {
      if (state.status === "refreshing") return IDLE_REVIEW_RUN;
      // Baris yang tiba sebelum POST dijawab bisa dibaca sebelum klaim server.
      if (
        state.status === "idle" ||
        state.status === "requesting" ||
        state.status === "failed"
      )
        return state;
      const outcome = readServerOutcome(state.run, event.record);
      if (outcome === "failed")
        return { status: "failed", run: state.run, reason: null };
      // Telaah pertama yang berjalan sudah ditampilkan dari status barisnya.
      if (outcome === "succeeded" || state.run.kind === "analyze")
        return IDLE_REVIEW_RUN;
      return { status: "waiting", run: state.run };
    }
    case "unreachable":
      if (state.status === "refreshing") return IDLE_REVIEW_RUN;
      return state.status === "confirming" || state.status === "rechecking"
        ? { status: "unknown", run: state.run }
        : state;
    case "failed":
      return state.status === "requesting"
        ? { status: "failed", run: state.run, reason: event.reason ?? null }
        : state;
    case "succeeded":
      return state.status === "requesting" ? IDLE_REVIEW_RUN : state;
  }
}

/** Hasil lama tetap tampil selama baris server sementara tidak punya skor. */
export function reviewRecordToShow(
  state: ReviewRunState,
  latest: CallRecord,
): CallRecord {
  return "run" in state &&
    state.run.kind === "rerun" &&
    !isTelefunRecordScored(latest)
    ? state.run.previous
    : latest;
}

const UNKNOWN_OUTCOME_CODES: ReadonlySet<string> = new Set([
  // Respons tidak terbaca atau bukan dari API (lihat `unwrapResponse`).
  "UNEXPECTED_FORMAT",
  "PARSE_ERROR",
  "INVALID_ENVELOPE",
  "UNKNOWN_ERROR",
  // API sendiri menyatakan hasilnya belum pasti atau penilaian lain berjalan.
  "SCORING_IN_PROGRESS",
  "SCORING_STATE_UNAVAILABLE",
]);

/** Kegagalan jelas dari API langsung ditampilkan; sisanya ditanyakan ke server. */
export function isOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || UNKNOWN_OUTCOME_CODES.has(error.code);
}
