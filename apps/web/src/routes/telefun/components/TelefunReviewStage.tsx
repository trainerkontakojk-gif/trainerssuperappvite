import {
  ReviewAction,
  ReviewActions,
  ReviewEvidence,
  ReviewFooter,
} from "@/components/simulation/ReviewEvidence";
import { useReviewEvidence } from "@/hooks/useReviewEvidence";
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, PanelRightOpen } from "lucide-react";
import { can } from "@trainers/types";
import type {
  TelefunCoachingSummary,
  TelefunReplayAnnotation,
  TelefunTranscriptEntry,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { ReviewPrintHeader } from "../../../components/ReviewPrintHeader";
import { withQuoteMarks } from "../../../components/simulation/quoteMarks";
import { Button } from "../../../components/ui/button";
import { useApi } from "../../../hooks/useApi";
import { ApiError, telefunClient, unwrapResponse } from "../../../lib/api";
import { printReviewPage } from "../../../lib/printReviewPage";
import { formatSimulationSubjectLabel } from "../../../lib/simulation-subject-display";
import { notify } from "../../../lib/toast";
import { useAuthStore } from "../../../store/authStore";
import { parseTelefunScoreResult } from "../../../lib/voiceAssessmentUtils";
import { useRecordingAnalysis } from "../hooks/useRecordingAnalysis";
import { useTelefunRecordingUrl } from "../hooks/useTelefunRecordingUrl";
import type { CallRecord } from "../types";
import { isTelefunRecordScored, scoredTelefunTranscript } from "../types";
import {
  annotationItemId,
  buildTelefunQuoteMarks,
  contentItemId,
  focusReviewTarget,
} from "../utils/contentMarks";
import { buildFillerPattern, withFillerMarks } from "../utils/fillerMarks";
import { windowsInRecording } from "../utils/recordingAudio";
import {
  formatCallDuration,
  formatClock,
  formatHoldLine,
  formatTelefunDate,
  formatTelefunScore,
  holdIntervals,
  readTelefunScore,
  sortTelefunNewestFirst,
  telefunAnalysisState,
} from "../utils/reviewDisplay";
import type {
  CoachingRecommendationItem,
  ReplayAnnotationItem,
} from "./ReplayAnnotator";
import {
  TelefunCallPlayer,
  type TelefunCallPlayerHandle,
} from "./TelefunCallPlayer";
import { ReviewResult, ScoreOnly } from "./TelefunReviewResult";
import { TelefunReviewStatus } from "./TelefunReviewStatus";
import {
  IDLE_REVIEW_RUN,
  isOutcomeUnknown,
  isServerScoring,
  readServerOutcome,
  reviewRecordToShow,
  reviewRunReducer,
  type ReviewRun,
} from "./reviewRunLifecycle";
import { TelefunStageNav } from "./TelefunStageNav";
import { ReadOnlyBadge } from "../../../components/ReadOnlyBadge";

const ReplayAnnotator = lazy(() =>
  import("./ReplayAnnotator").then((module) => ({
    default: module.ReplayAnnotator,
  })),
);

interface TelefunReviewStageProps {
  record: CallRecord;
  history: readonly CallRecord[];
  onBack: () => void;
  /** Label tombol kembali di kiri atas. */
  backLabel?: string;
  /**
   * Hanya-baca (tab Riwayat Admin & Trainer): rekaman, transkrip, dan unduhan
   * tetap ada; latihan lagi, analisis, telaah ulang, dan catatan baru tidak.
   */
  readOnly?: boolean;
  /** Tombol "Latihan lagi"; tidak tampil bila kosong. */
  onPracticeAgain?: () => void;
  /** Ganti sesi di riwayat (skor, status, dan rekaman berubah bersama). */
  onRecordChange: (record: CallRecord) => void;
  /** Minta pemantau status analisis memeriksa sesi ini; kosong = tidak dipantau. */
  onWatchScoring?: (sessionId: string) => void;
  /** Baris sesi terbaru dari server; `null` bila sesi sudah tidak ada. */
  fetchDetail: (sessionId: string) => Promise<CallRecord | null>;
}

const sectionTitle =
  "font-display text-h3 leading-7 font-bold tracking-tight text-foreground";

/**
 * Cetak menunggu catatan trainer termuat dan tampil, karena catatan dimuat
 * hanya saat bagiannya dibuka.
 */
type PrintState = { status: "idle" } | { status: "preparing" };
type PrintEvent = { type: "prepare" } | { type: "settle" };
function printReducer(state: PrintState, event: PrintEvent): PrintState {
  switch (event.type) {
    case "prepare":
      return state.status === "idle" ? { status: "preparing" } : state;
    case "settle":
      return { status: "idle" };
  }
}

/** Menandai bahwa komponen lazy di batas Suspense yang sama sudah tampil. */
function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(onMount, [onMount]);
  return null;
}

function previousScore(
  record: CallRecord,
  history: readonly CallRecord[],
): number | null {
  const time = new Date(record.date).getTime();
  const earlier = sortTelefunNewestFirst(history).find(
    (item) =>
      item.id !== record.id &&
      new Date(item.date).getTime() < time &&
      readTelefunScore(item) !== null,
  );
  return earlier ? readTelefunScore(earlier) : null;
}

function mapAnnotation(row: TelefunReplayAnnotation): ReplayAnnotationItem {
  return {
    id: row.id,
    timestampMs: row.timestamp_ms,
    category: row.category,
    moment: row.moment,
    text: row.text,
    isManual: row.is_manual,
    createdBy: row.user_id,
  };
}

function downloadTranscript(
  record: CallRecord,
  transcript: readonly TelefunTranscriptEntry[],
  clockOf: (startMs: number) => string,
) {
  const lines = transcript.map(
    (entry) =>
      `${clockOf(entry.startMs)}  ${entry.speaker === "agent" ? "Agen" : "Konsumen"}: ${entry.text}`,
  );
  const text = [
    `${record.scenarioTitle} · ${record.consumerName}`,
    "",
    ...lines,
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["﻿", text], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `Telefun_transkrip_${record.id}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Tahap Telaah Telefun: rekaman dan transkrip di kiri, hasil di kanan. */
export function TelefunReviewStage({
  record: latestRecord,
  history,
  onBack,
  backLabel = "Telefun",
  readOnly = false,
  onPracticeAgain,
  onRecordChange,
  onWatchScoring,
  fetchDetail,
}: TelefunReviewStageProps) {
  const [reviewRun, dispatchRun] = useReducer(
    reviewRunReducer,
    IDLE_REVIEW_RUN,
  );
  const record = reviewRecordToShow(reviewRun, latestRecord);
  // Baris dari pemantau status tiba lewat riwayat, bukan lewat permintaan di sini.
  useEffect(() => {
    dispatchRun({ type: "server-row", record: latestRecord });
  }, [latestRecord]);
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);
  const playerRef = useRef<TelefunCallPlayerHandle | null>(null);
  const lineRefs = useRef(new Map<number, HTMLLIElement>());
  const [currentMs, setCurrentMs] = useState(0);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  // Butir panel hasil yang ditunjuk dari penanda di transkrip/garis waktu.
  const [pointed, setPointed] = useState<{ id: string } | null>(null);
  const [rerunOpen, setRerunOpen] = useState(false);
  // Telaah ulang memakai AI tanpa batas harian, jadi hanya trainer/admin.
  const canRerun =
    can(
      useAuthStore((s) => s.profile?.role),
      "telefun.manage",
    ) && !readOnly;
  // Dialog di atas lapisan `fixed z-[100]` harus dirender di dalamnya.
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const {
    bindDialog,
    desktop,
    close: closeEvidence,
    open: openEvidence,
  } = useReviewEvidence();
  const [reviewVisible, setReviewVisible] = useState(true);
  const [print, dispatchPrint] = useReducer(printReducer, { status: "idle" });
  const [annotatorMounted, setAnnotatorMounted] = useState(false);
  const markAnnotatorMounted = useCallback(() => setAnnotatorMounted(true), []);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesLoaded, setNotesLoaded] = useState(false);
  const openNotes = useCallback((open: boolean) => {
    setNotesOpen(open);
    if (open) setNotesLoaded(true);
  }, []);
  const recording = useTelefunRecordingUrl(record);
  const state = telefunAnalysisState(record);
  const transcript = useMemo(
    () => record.transcript ?? [],
    [record.transcript],
  );
  // Waktu baris tercatat saat transkrip tiba (sesudah orangnya bicara);
  // awal ucapan dibaca dari rekaman bila bisa.
  const { analysis, onsets } = useRecordingAnalysis(
    record,
    recording.source,
    transcript,
  );
  const lineStart = useCallback(
    (startMs: number) => onsets.get(startMs) ?? startMs,
    [onsets],
  );
  const clockOf = useCallback(
    (startMs: number) => formatClock(lineStart(startMs)),
    [lineStart],
  );
  const holds = holdIntervals(record);
  // Jam hold digeser ke jam rekaman, sama untuk pemutar dan label transkrip.
  const [recordingMs, setRecordingMs] = useState(0);
  const sessionDurationMs = record.sessionMetrics?.sessionDurationMs;
  const holdWindows = useMemo(
    () => windowsInRecording(holds, recordingMs, sessionDurationMs),
    [holds, recordingMs, sessionDurationMs],
  );
  const assessment = state === "scored" ? record.voiceAssessment : null;
  const voiceScore = readTelefunScore(record);
  const pdfReady =
    state === "scored" &&
    (reviewRun.status === "idle" || reviewRun.status === "refreshing");
  const fillerPattern = useMemo(
    () => buildFillerPattern(assessment?.fillerWords.examples ?? []),
    [assessment],
  );
  const pointTo = useCallback(
    (id: string, trainerNote = false) => {
      closeEvidence();
      setReviewVisible(true);
      if (trainerNote) openNotes(true);
      setPointed({ id });
    },
    [openNotes, closeEvidence],
  );
  const quoteMarks = useMemo(
    () =>
      buildTelefunQuoteMarks(assessment?.contentReview, (target) =>
        pointTo(contentItemId(target)),
      ),
    [assessment, pointTo],
  );

  // Catatan trainer bisa baru tersedia sesudah pemuatan selesai.
  useEffect(() => {
    if (!pointed || !reviewVisible) return;
    const pane = document.getElementById("telefun-review-result");
    if (!pane) return;
    const focus = () => {
      const element = document.getElementById(pointed.id);
      if (!element) return false;
      focusReviewTarget(element);
      return true;
    };
    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    const frame = window.requestAnimationFrame(() => {
      if (!focus()) observer.observe(pane, { childList: true, subtree: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [pointed, reviewVisible]);

  // Sesi yang belum dinilai diperiksa sekali saat dibuka; pemantau berhenti
  // sendiri pada status akhir atau batas waktu.
  const watchedRef = useRef<string | null>(null);
  useEffect(() => {
    if (watchedRef.current === record.id) return;
    if (state === "scored" || state === "no_recording") return;
    watchedRef.current = record.id;
    onWatchScoring?.(record.id);
  }, [record.id, state, onWatchScoring]);

  const annotations = useApi<TelefunReplayAnnotation[]>(
    notesLoaded ? `/telefun/annotations/${record.id}` : null,
  );
  const summary = useApi<TelefunCoachingSummary>(
    notesLoaded ? `/telefun/coaching-summary/${record.id}` : null,
  );
  const annotationsPath = `/telefun/annotations/${record.id}`;
  const summaryPath = `/telefun/coaching-summary/${record.id}`;
  const notesFailed =
    annotations.errorPath === annotationsPath ||
    summary.errorPath === summaryPath;
  const notesShown =
    annotatorMounted &&
    !annotations.loading &&
    !summary.loading &&
    annotations.dataPath === annotationsPath &&
    summary.dataPath === summaryPath;
  useEffect(() => {
    if (print.status !== "preparing") return;
    if (!pdfReady) {
      dispatchPrint({ type: "settle" });
    } else if (notesFailed) {
      dispatchPrint({ type: "settle" });
      notify.error("Catatan trainer belum bisa dimuat. Coba lagi.");
    } else if (notesShown && layer) {
      dispatchPrint({ type: "settle" });
      printReviewPage(layer, `telefun_telaah_${record.id}`);
    }
  }, [print.status, pdfReady, notesFailed, notesShown, layer, record.id]);
  const startPrint = () => {
    if (!pdfReady || !layer) return;
    // Panel telaah yang sedang disembunyikan tetap ikut tercetak.
    flushSync(() => setReviewVisible(true));
    // Panggilan lama tanpa rincian tidak menampilkan catatan trainer.
    if (!assessment) {
      printReviewPage(layer, `telefun_telaah_${record.id}`);
      return;
    }
    // Catatan yang gagal dimuat sebelumnya dimuat ulang untuk cetak ini.
    if (notesFailed) {
      void annotations.refetch();
      void summary.refetch();
    }
    openNotes(true);
    dispatchPrint({ type: "prepare" });
  };

  const annotationItems = useMemo(
    () => (annotations.data ?? []).map(mapAnnotation),
    [annotations.data],
  );
  const recommendations: CoachingRecommendationItem[] = useMemo(
    () =>
      (summary.data?.recommendations ?? []).map((item) => ({
        text: item.text,
        priority: item.priority,
      })),
    [summary.data],
  );
  const notes = useMemo(
    () =>
      [...annotationItems]
        .sort((a, b) => a.timestampMs - b.timestampMs)
        .map((item, index) => ({
          id: item.id,
          timestampMs: item.timestampMs,
          number: index + 1,
        })),
    [annotationItems],
  );

  const showLine = (startMs: number) => {
    setHighlighted(startMs);
    const element = lineRefs.current.get(startMs);
    if (element) openEvidence(() => focusReviewTarget(element));
  };

  const playFrom = (startMs: number) => {
    setHighlighted(null);
    playerRef.current?.playFrom(lineStart(startMs));
  };

  /** Tanyakan keadaan sesi ke server; `false` bila server tidak bisa ditanya. */
  const readServer = async (run?: ReviewRun): Promise<boolean> => {
    const fresh = await fetchDetail(record.id).catch(() => null);
    if (!fresh) {
      dispatchRun({ type: "unreachable" });
      return false;
    }
    onRecordChange(fresh);
    dispatchRun({ type: "server-row", record: fresh });
    // Sesudah halaman ditutup, pemantau bisa sudah dipakai sesi lain.
    if (isServerScoring(fresh) && openRef.current) onWatchScoring?.(record.id);
    if (run?.kind === "analyze" && readServerOutcome(run, fresh) === "failed") {
      notify.error("Telaah belum berhasil. Coba lagi beberapa saat lagi.");
    }
    return true;
  };

  const checkStatus = async () => {
    dispatchRun({ type: "check" });
    if (!(await readServer())) {
      notify.error("Status telaah belum bisa diperiksa. Coba lagi.");
    }
  };

  const analyze = async () => {
    const run: ReviewRun = { kind: "analyze", startedAt: Date.now() };
    dispatchRun({ type: "start", run });
    try {
      const response = await unwrapResponse(
        await telefunClient.score[":id"].$post({
          param: { id: record.id },
          json: {},
        }),
      );
      const result = parseTelefunScoreResult(response);
      if (!result) throw new Error("invalid score result");
      const scored: CallRecord = {
        ...record,
        score: result.score,
        feedback: result.feedback,
        voiceAssessment: result.assessment,
        transcript: scoredTelefunTranscript(record, result.assessment),
        scoringStatus: "completed",
      };
      onRecordChange(scored);
      dispatchRun({ type: "succeeded" });
      // Baris server hanya dipakai bila sudah menyimpan skor yang sama barunya.
      void fetchDetail(record.id)
        .then((fresh) => {
          if (fresh && isTelefunRecordScored(fresh)) onRecordChange(fresh);
        })
        .catch(() => {});
    } catch (error) {
      if (isOutcomeUnknown(error)) {
        dispatchRun({ type: "outcome-unknown" });
        await readServer(run);
        return;
      }
      onRecordChange({ ...record, scoringStatus: "failed" });
      if (
        error instanceof ApiError &&
        error.code === "AGENT_SPEECH_TOO_SHORT"
      ) {
        dispatchRun({ type: "failed", reason: error.message });
      } else {
        dispatchRun({ type: "failed" });
        notify.error("Telaah belum berhasil. Coba lagi beberapa saat lagi.");
      }
    }
  };

  const rerun = async () => {
    const run: ReviewRun = {
      kind: "rerun",
      startedAt: Date.now(),
      previous: record,
    };
    dispatchRun({ type: "start", run });
    try {
      const response = await unwrapResponse(
        await telefunClient.score[":id"].rerun.$post({
          param: { id: record.id },
        }),
      );
      const result = parseTelefunScoreResult(response);
      if (!result) throw new Error("invalid score result");
      onRecordChange({
        ...record,
        score: result.score,
        feedback: result.feedback,
        voiceAssessment: result.assessment,
        transcript: scoredTelefunTranscript(record, result.assessment),
        scoringStatus: "completed",
      });
      // Hasil sudah tersimpan di server; baris server dipakai bila sudah dinilai.
      const fresh = await fetchDetail(record.id).catch(() => null);
      if (fresh && isTelefunRecordScored(fresh)) onRecordChange(fresh);
      dispatchRun({ type: "succeeded" });
    } catch (error) {
      if (isOutcomeUnknown(error)) {
        dispatchRun({ type: "outcome-unknown" });
        await readServer(run);
      } else {
        dispatchRun({ type: "failed" });
      }
    }
  };

  const addAnnotation = async (
    annotation: Omit<ReplayAnnotationItem, "id" | "isManual" | "createdBy">,
  ) => {
    try {
      await unwrapResponse(
        await telefunClient.annotations[":id"].$post({
          param: { id: record.id },
          json: {
            timestamp_ms: annotation.timestampMs,
            category: annotation.category,
            moment: annotation.moment,
            text: annotation.text,
            is_manual: true,
          },
        }),
      );
      await annotations.refetch();
      await summary.refetch();
      notify.success("Catatan tersimpan.");
    } catch (error) {
      notify.error("Catatan belum tersimpan. Coba lagi.");
      // Form catatan tetap berisi teks yang belum tersimpan.
      throw error;
    }
  };

  const deleteAnnotation = async (annotationId: string) => {
    try {
      await unwrapResponse(
        await telefunClient.annotations[":annotationId"].$delete({
          param: { annotationId },
        }),
      );
      await annotations.refetch();
      notify.success("Catatan dihapus.");
    } catch {
      notify.error("Catatan belum terhapus. Coba lagi.");
    }
  };

  // Baris yang sedang diputar: baris terakhir yang dimulai sebelum posisi putar.
  const nowStartMs =
    currentMs > 0
      ? (transcript
          .filter((entry) => lineStart(entry.startMs) <= currentMs)
          .at(-1)?.startMs ?? null)
      : null;
  const participant =
    record.simulationSubject?.type === "participant"
      ? formatSimulationSubjectLabel(record.simulationSubject, {
          includeParticipantDetails: false,
        })
      : null;

  return (
    <div
      ref={setLayer}
      data-module="telefun"
      className="fixed inset-0 z-[100] flex flex-col bg-background"
    >
      <header className="flex shrink-0 flex-wrap print:hidden items-center gap-x-4 gap-y-2 border-b border-border bg-surface-elevated px-4 py-2 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          onClick={onBack}
          className="min-h-[44px] gap-2 px-2 text-label text-fg2"
        >
          <ArrowLeft data-icon="inline-start" />
          {backLabel}
        </Button>
        <div className="hidden lg:block">
          <TelefunStageNav />
        </div>
        <span className="text-label font-semibold lg:hidden">Telaah</span>
        {readOnly && <ReadOnlyBadge />}
        <div className="ml-auto flex items-center gap-2">
          {onPracticeAgain && (
            <Button
              type="button"
              onClick={onPracticeAgain}
              className="hidden min-h-[44px] lg:inline-flex"
            >
              Latihan lagi
            </Button>
          )}
          <ReviewActions>
            {canRerun && state === "scored" && assessment && (
              <ReviewAction
                onClick={() => setRerunOpen(true)}
                disabled={
                  reviewRun.status === "requesting" ||
                  reviewRun.status === "confirming" ||
                  reviewRun.status === "waiting" ||
                  reviewRun.status === "unknown" ||
                  reviewRun.status === "rechecking"
                }
              >
                Telaah ulang
              </ReviewAction>
            )}
            <ReviewAction
              onClick={() => void playerRef.current?.download()}
              disabled={recording.source.status !== "ready"}
            >
              Unduh rekaman
            </ReviewAction>
            <ReviewAction
              onClick={() => downloadTranscript(record, transcript, clockOf)}
              disabled={transcript.length === 0}
            >
              Unduh transkrip
            </ReviewAction>
            <ReviewAction
              onClick={startPrint}
              disabled={print.status === "preparing" || !pdfReady}
            >
              Unduh PDF
            </ReviewAction>
            <ReviewAction
              onClick={() => setReviewVisible((visible) => !visible)}
            >
              {reviewVisible ? "Sembunyikan telaah" : "Tampilkan telaah"}
            </ReviewAction>
          </ReviewActions>
        </div>
      </header>
      <ReviewPrintHeader
        module="Telefun"
        subject={record.simulationSubject}
        date={formatTelefunDate(record.date)}
      />

      <div
        data-review-scroll
        className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden"
      >
        <ReviewEvidence
          dialogRef={bindDialog}
          desktop={desktop}
          onClose={closeEvidence}
          title="Rekaman dan transkrip"
        >
          <section
            aria-label="Rekaman dan transkrip"
            data-review-scroll
            className="flex min-w-0 flex-col overflow-y-auto overscroll-contain border-border bg-background lg:order-first lg:flex-[1_1_50%] lg:border-r"
          >
            <div className="flex flex-col gap-3 border-b border-border bg-surface-elevated p-4 sm:px-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="telefun-transcript-title" className={sectionTitle}>
                  <span className="sr-only">Rekaman dan transkrip: </span>
                  {record.scenarioTitle}
                </h2>
                <p className="text-label text-muted-foreground">
                  {[
                    record.consumerName,
                    participant,
                    formatCallDuration(record.duration),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {assessment?.contentReview?.caseCore && (
                <p className="max-w-[62ch] text-body text-fg2">
                  {assessment.contentReview.caseCore}
                </p>
              )}
              <div className="print:hidden">
                <TelefunCallPlayer
                  ref={playerRef}
                  source={recording.source}
                  analysis={analysis}
                  onRetry={recording.retry}
                  fallbackDurationMs={record.duration * 1000}
                  holdWindows={holdWindows}
                  onDurationChange={setRecordingMs}
                  notes={notes}
                  downloadName={`Telefun_${record.consumerName || "rekaman"}_${record.id}.webm`}
                  onTimeChange={setCurrentMs}
                  onSelectNote={(id) => pointTo(annotationItemId(id), true)}
                />
              </div>
            </div>

            {transcript.length === 0 ? (
              <p className="p-4 text-label text-muted-foreground sm:px-6">
                Transkrip belum tersedia untuk panggilan ini.
              </p>
            ) : (
              <ol className="flex flex-col gap-1 p-4 sm:px-6">
                {transcript.map((entry, index) => {
                  const clock = clockOf(entry.startMs);
                  const isAgent = entry.speaker === "agent";
                  const nextStart =
                    transcript[index + 1]?.startMs ?? Number.POSITIVE_INFINITY;
                  // Penempatan di antara baris memakai jam sesi (sama dengan
                  // `startMs`); labelnya jam rekaman, sama dengan pemutar.
                  const holdsAfter = holds.flatMap((hold, holdIndex) =>
                    hold.startedAtMs >= entry.startMs &&
                    hold.startedAtMs < nextStart
                      ? [{ hold, window: holdWindows[holdIndex] }]
                      : [],
                  );
                  return (
                    <Fragment key={`${entry.startMs}-${index}`}>
                      <li
                        ref={(element) => {
                          if (element)
                            lineRefs.current.set(entry.startMs, element);
                          else lineRefs.current.delete(entry.startMs);
                        }}
                        tabIndex={-1}
                        data-testid={`telefun-line-${formatClock(entry.startMs)}`}
                        data-highlighted={highlighted === entry.startMs}
                        className={cn(
                          "grid grid-cols-[3.25rem_4.5rem_minmax(0,1fr)] items-start gap-2 rounded-lg px-2 py-1.5 text-label outline-none",
                          nowStartMs === entry.startMs &&
                            "bg-module-telefun/10",
                          highlighted === entry.startMs &&
                            "outline-2 outline-offset-0 outline-foreground",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => playFrom(entry.startMs)}
                          aria-label={`Putar dari ${clock}`}
                          className="-my-1.5 min-h-[44px] rounded-md text-left font-mono text-caption font-medium text-module-telefun tabular-nums hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {clock}
                        </button>
                        <span className="pt-px text-caption text-muted-foreground">
                          {isAgent ? "Agen" : "Konsumen"}
                        </span>
                        <span
                          className={cn(
                            "leading-6",
                            isAgent ? "text-foreground" : "text-fg2",
                          )}
                        >
                          {withQuoteMarks(
                            entry.text,
                            quoteMarks.get(entry.startMs) ?? [],
                            isAgent
                              ? (part) => withFillerMarks(part, fillerPattern)
                              : undefined,
                          )}
                        </span>
                      </li>
                      {holdsAfter.map(({ hold, window }) => (
                        <li
                          key={`hold-${hold.sequence}`}
                          className="mx-2 rounded-lg border border-dashed border-chart-orange px-3 py-1.5 text-caption text-fg2"
                        >
                          {formatHoldLine(hold, window)}
                        </li>
                      ))}
                    </Fragment>
                  );
                })}
              </ol>
            )}
          </section>
        </ReviewEvidence>

        {reviewVisible && (
          <section
            id="telefun-review-result"
            aria-labelledby="telefun-result-title"
            className="@container order-first flex min-w-0 shrink-0 flex-col gap-4 bg-surface-elevated p-4 sm:p-6 lg:order-last lg:flex-[1_1_50%] lg:overflow-y-auto [&>*]:shrink-0"
          >
            <h2 id="telefun-result-title" className="sr-only">
              Hasil telaah
            </h2>
            {state === "scored" && assessment ? (
              <ReviewResult
                record={record}
                assessment={assessment}
                previous={previousScore(record, history)}
                transcript={transcript}
                notesOpen={notesOpen}
                onNotesOpenChange={openNotes}
                onShowLine={showLine}
                highlightedId={pointed?.id ?? null}
                clockOf={clockOf}
                reviewRun={reviewRun}
                onCheckStatus={() => void checkStatus()}
                canRerun={canRerun}
                notes={
                  notesLoaded && (
                    <Suspense
                      fallback={
                        <p className="text-label text-muted-foreground">
                          Memuat catatan…
                        </p>
                      }
                    >
                      <Mounted onMount={markAnnotatorMounted} />
                      <ReplayAnnotator
                        sessionId={record.id}
                        annotations={annotationItems}
                        recommendations={recommendations}
                        isLoading={annotations.loading || summary.loading}
                        error={
                          annotations.error || summary.error
                            ? "Catatan belum bisa dimuat."
                            : undefined
                        }
                        onRetry={() => {
                          void annotations.refetch();
                          void summary.refetch();
                        }}
                        onAddAnnotation={readOnly ? undefined : addAnnotation}
                        onDeleteAnnotation={
                          readOnly ? undefined : deleteAnnotation
                        }
                        sessionDurationMs={record.duration * 1000}
                        highlightedId={pointed?.id ?? null}
                        onPlayFrom={(ms) =>
                          openEvidence(() => playerRef.current?.playFrom(ms))
                        }
                      />
                    </Suspense>
                  )
                }
              />
            ) : state === "scored" ? (
              <ScoreOnly record={record} />
            ) : (
              <TelefunReviewStatus
                record={record}
                state={state}
                reviewRun={reviewRun}
                onAnalyze={readOnly ? undefined : () => void analyze()}
                onCheckStatus={() => void checkStatus()}
              />
            )}
          </section>
        )}
        {!reviewVisible && (
          <aside
            aria-label="Telaah disembunyikan"
            className="order-first flex shrink-0 items-center justify-between gap-2 border-border bg-surface-elevated p-3 print:hidden lg:order-last lg:w-20 lg:flex-col lg:justify-start lg:border-l"
          >
            {state === "scored" && voiceScore !== null && (
              <p className="flex items-baseline gap-2 text-label text-fg2 lg:flex-col lg:items-center">
                <span>Skor</span>
                <strong className="font-mono text-h3 text-foreground tabular-nums">
                  {formatTelefunScore(voiceScore)}
                </strong>
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              aria-label="Tampilkan telaah"
              aria-expanded={false}
              onClick={() => setReviewVisible(true)}
              className="min-h-[44px] min-w-[44px]"
            >
              <PanelRightOpen />
            </Button>
          </aside>
        )}
      </div>
      <ReviewFooter label="Rekaman" onOpen={() => openEvidence()}>
        {onPracticeAgain && (
          <Button
            type="button"
            onClick={onPracticeAgain}
            className="min-h-[44px] flex-1"
          >
            Latihan lagi
          </Button>
        )}
      </ReviewFooter>

      <ConfirmDialog
        open={rerunOpen}
        title="Telaah ulang panggilan ini?"
        description="AI menilai suara dan isi panggilan ini sekali lagi, lalu hasil sekarang diganti dengan yang baru. Bila telaah ulang gagal, hasil sekarang tetap dipakai."
        confirmLabel="Telaah ulang"
        confirmVariant="default"
        container={layer}
        onCancel={() => setRerunOpen(false)}
        onConfirm={() => {
          setRerunOpen(false);
          void rerun();
        }}
      />
    </div>
  );
}
