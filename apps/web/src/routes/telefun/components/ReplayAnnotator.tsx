import React, { useMemo, useReducer, useRef } from "react";
import { Loader2, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../../../components/ui/button";
import {
  CATEGORY_LABELS,
  MOMENT_LABELS,
  momentLabel,
} from "../utils/annotationDisplay";
import { annotationItemId } from "../utils/contentMarks";

export type ReplayAnnotationCategory =
  "strength" | "improvement_area" | "critical_moment" | "technique_used";

export type AnnotationMoment =
  | "missed_empathy"
  | "good_de_escalation"
  | "long_pause"
  | "interruption"
  | "technique_usage";

export interface ReplayAnnotationItem {
  id: string;
  timestampMs: number;
  category: ReplayAnnotationCategory;
  moment: string;
  text: string;
  isManual: boolean;
  createdBy?: string;
}

export interface CoachingRecommendationItem {
  text: string;
  priority: number;
}

export interface ReplayAnnotatorProps {
  sessionId: string;
  annotations: ReplayAnnotationItem[];
  recommendations: CoachingRecommendationItem[];
  isLoading: boolean;
  error?: string;
  onRetry: () => void;
  /** Formulir "Tambah catatan"; tidak tampil bila kosong (hanya-baca). */
  onAddAnnotation?: (
    annotation: Omit<ReplayAnnotationItem, "id" | "isManual" | "createdBy">,
  ) => Promise<void>;
  onDeleteAnnotation?: (annotationId: string) => Promise<void>;
  onGenerateAi?: () => void;
  isGenerating?: boolean;
  sessionDurationMs?: number;
  /** Catatan yang ditunjuk dari garis waktu pemutar. */
  highlightedId?: string | null;
  /** Putar rekaman dari waktu catatan. */
  onPlayFrom?: (ms: number) => void;
}

/** Titik kategori; label teks selalu menyertai warnanya. */
const CATEGORY_DOT: Record<ReplayAnnotationCategory, string> = {
  strength: "bg-chart-green",
  improvement_area: "bg-chart-orange",
  critical_moment: "bg-destructive",
  technique_used: "bg-module-telefun",
};

const MAX_CHAR_COUNT = 500;

const fieldLabel = "text-label font-semibold text-foreground";
const sectionTitle = "text-label font-semibold text-foreground";

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}.${seconds.toString().padStart(2, "0")}`;
}

function RecommendationList({
  recommendations,
}: {
  recommendations: CoachingRecommendationItem[];
}) {
  const sorted = useMemo(
    () =>
      // Prioritas 5 = paling mendesak (prompt coaching di API): tertinggi dulu.
      [...recommendations].sort((a, b) => b.priority - a.priority).slice(0, 5),
    [recommendations],
  );

  if (sorted.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h3 className={sectionTitle}>Rekomendasi coaching</h3>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-label leading-6 text-fg2 marker:text-muted-foreground">
        {sorted.map((rec, idx) => (
          <li key={`${rec.priority}-${idx}`}>{rec.text}</li>
        ))}
      </ol>
    </section>
  );
}

function AnnotationItem({
  annotation,
  number,
  highlighted,
  onDelete,
  onPlayFrom,
}: {
  annotation: ReplayAnnotationItem;
  number: number;
  highlighted: boolean;
  onDelete?: (annotationId: string) => Promise<void>;
  onPlayFrom?: (ms: number) => void;
}) {
  return (
    <li
      id={annotationItemId(annotation.id)}
      tabIndex={-1}
      data-highlighted={highlighted}
      className="flex scroll-mt-4 items-start gap-3 rounded-xl border border-border bg-background px-4 py-3 outline-none data-[highlighted=true]:border-foreground data-[highlighted=true]:ring-1 data-[highlighted=true]:ring-foreground"
      aria-label={`Catatan ${number} pada ${formatTimestamp(annotation.timestampMs)}`}
    >
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground font-mono text-caption font-bold text-background"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-muted-foreground">
          {onPlayFrom ? (
            <button
              type="button"
              onClick={() => onPlayFrom(annotation.timestampMs)}
              aria-label={`Putar catatan ${number} dari ${formatTimestamp(annotation.timestampMs)}`}
              className="-my-3 min-h-[44px] font-mono font-medium text-module-telefun tabular-nums hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {formatTimestamp(annotation.timestampMs)}
            </button>
          ) : (
            <span className="font-mono font-medium text-module-telefun tabular-nums">
              {formatTimestamp(annotation.timestampMs)}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-fg2">
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                CATEGORY_DOT[annotation.category],
              )}
            />
            {CATEGORY_LABELS[annotation.category]}
          </span>
          {annotation.moment && <span>{momentLabel(annotation.moment)}</span>}
          <span>{annotation.isManual ? "Trainer" : "AI"}</span>
        </p>
        <p className="text-label leading-6 text-foreground">
          {annotation.text}
        </p>
      </div>
      {annotation.isManual && onDelete && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => void onDelete(annotation.id)}
          aria-label={`Hapus catatan ${number}`}
          className="-my-1.5 size-[44px] shrink-0 text-muted-foreground hover:text-destructive-text print:hidden"
        >
          <Trash2 data-icon="inline" />
        </Button>
      )}
    </li>
  );
}

type AnnotationDraft = {
  phase: "editing" | "saving" | "failed";
  text: string;
  category: ReplayAnnotationCategory;
  moment: AnnotationMoment;
  timestampMs: number;
};
type AnnotationAction =
  | { type: "text"; value: string }
  | { type: "category"; value: ReplayAnnotationCategory }
  | { type: "moment"; value: AnnotationMoment }
  | { type: "timestamp"; value: number }
  | { type: "submit" }
  | { type: "saved" }
  | { type: "failed" };

function annotationReducer(
  state: AnnotationDraft,
  action: AnnotationAction,
): AnnotationDraft {
  if (
    state.phase === "saving" &&
    action.type !== "saved" &&
    action.type !== "failed"
  )
    return state;
  switch (action.type) {
    case "text":
      return { ...state, phase: "editing", text: action.value };
    case "category":
      return { ...state, category: action.value };
    case "moment":
      return { ...state, moment: action.value };
    case "timestamp":
      return { ...state, timestampMs: action.value };
    case "submit":
      return { ...state, phase: "saving" };
    case "saved":
      return { ...state, phase: "editing", text: "", moment: "missed_empathy" };
    case "failed":
      return { ...state, phase: "failed" };
  }
}

export const ReplayAnnotator: React.FC<ReplayAnnotatorProps> = ({
  sessionId: _sessionId,
  annotations,
  recommendations,
  isLoading,
  error,
  onRetry,
  onAddAnnotation,
  onDeleteAnnotation,
  onGenerateAi,
  isGenerating,
  sessionDurationMs,
  highlightedId = null,
  onPlayFrom,
}) => {
  const [draft, dispatch] = useReducer(annotationReducer, {
    phase: "editing",
    text: "",
    category: "strength",
    moment: "missed_empathy",
    timestampMs: 0,
  });
  const { text, category, moment, timestampMs } = draft;
  const isSubmitting = draft.phase === "saving";
  const submitInFlight = useRef(false);

  const charCount = text.length;
  const charLimitReached = charCount > MAX_CHAR_COUNT;

  const sortedAnnotations = useMemo(
    () => [...annotations].sort((a, b) => a.timestampMs - b.timestampMs),
    [annotations],
  );

  const maxTimestampMs =
    sessionDurationMs && sessionDurationMs > 0
      ? sessionDurationMs
      : 5 * 60 * 1000;

  const handleSubmit = async () => {
    if (
      submitInFlight.current ||
      isSubmitting ||
      !text.trim() ||
      charLimitReached ||
      !onAddAnnotation
    )
      return;
    submitInFlight.current = true;
    dispatch({ type: "submit" });
    try {
      await onAddAnnotation({
        timestampMs,
        category,
        moment,
        text: text.trim(),
      });
      dispatch({ type: "saved" });
    } catch (_error) {
      // Parent component already surfaces errors; keep the form open.
      dispatch({ type: "failed" });
    } finally {
      submitInFlight.current = false;
    }
  };

  if (isLoading) {
    return (
      <p role="status" className="text-label text-muted-foreground">
        Memuat catatan…
      </p>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-label text-foreground"
      >
        {error}
        <Button
          type="button"
          variant="outline"
          onClick={onRetry}
          className="min-h-[44px] gap-2 px-3 text-label"
        >
          <RefreshCw data-icon="inline-start" />
          Coba lagi
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <RecommendationList recommendations={recommendations} />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={sectionTitle}>
            Catatan di rekaman{" "}
            <span className="font-normal text-muted-foreground">
              ({sortedAnnotations.length})
            </span>
          </h3>
          {onGenerateAi && (
            <Button
              type="button"
              variant="outline"
              onClick={onGenerateAi}
              disabled={isGenerating}
              className="min-h-[44px] gap-2 px-3 text-label"
            >
              {isGenerating ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Sparkles data-icon="inline-start" />
              )}
              {isGenerating ? "Menganalisis…" : "Analisis AI"}
            </Button>
          )}
        </div>
        {sortedAnnotations.length === 0 ? (
          <p className="text-label text-muted-foreground">
            Belum ada catatan untuk panggilan ini.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {sortedAnnotations.map((annotation, index) => (
              <AnnotationItem
                key={annotation.id}
                annotation={annotation}
                number={index + 1}
                highlighted={highlightedId === annotationItemId(annotation.id)}
                onDelete={onDeleteAnnotation}
                onPlayFrom={onPlayFrom}
              />
            ))}
          </ol>
        )}
      </section>

      {onAddAnnotation && (
        <section className="flex flex-col gap-4 border-t border-border pt-5 print:hidden">
          <fieldset disabled={isSubmitting} className="contents">
            <h3 className={sectionTitle}>Tambah catatan</h3>

            <label className="flex flex-col gap-1.5">
              <span className="flex justify-between">
                <span className={fieldLabel}>Waktu di rekaman</span>
                <span className="font-mono text-caption text-fg2 tabular-nums">
                  {formatTimestamp(timestampMs)}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={maxTimestampMs}
                step={1000}
                value={timestampMs}
                onChange={(e) =>
                  dispatch({ type: "timestamp", value: Number(e.target.value) })
                }
                className="min-h-[44px] w-full accent-foreground"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span id="annotation-category-label" className={fieldLabel}>
                Jenis catatan
              </span>
              <div
                role="radiogroup"
                aria-labelledby="annotation-category-label"
                className="flex flex-wrap gap-1.5"
              >
                {(
                  [
                    "strength",
                    "improvement_area",
                    "critical_moment",
                    "technique_used",
                  ] as const
                ).map((item) => (
                  <Button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={category === item}
                    variant={category === item ? "secondary" : "ghost"}
                    onClick={() => dispatch({ type: "category", value: item })}
                    className="min-h-[44px] gap-2 px-3 text-label aria-checked:font-semibold"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full", CATEGORY_DOT[item])}
                    />
                    {CATEGORY_LABELS[item]}
                  </Button>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Momen</span>
              <select
                value={moment}
                onChange={(e) =>
                  dispatch({
                    type: "moment",
                    value: e.target.value as AnnotationMoment,
                  })
                }
                className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-label text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {(
                  Object.entries(MOMENT_LABELS) as [AnnotationMoment, string][]
                ).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Catatan</span>
              <textarea
                value={text.slice(0, MAX_CHAR_COUNT)}
                onChange={(e) =>
                  dispatch({ type: "text", value: e.target.value })
                }
                placeholder="Tulis catatan singkat untuk momen ini"
                className="h-24 w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-label text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <span
                className={cn(
                  "text-caption tabular-nums",
                  charCount > MAX_CHAR_COUNT * 0.9
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {charCount}/{MAX_CHAR_COUNT} karakter
              </span>
            </label>

            <Button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={isSubmitting || !text.trim() || charLimitReached}
              className="min-h-[44px] gap-2 self-start px-4 text-label font-semibold"
            >
              {isSubmitting ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Plus data-icon="inline-start" />
              )}
              Simpan catatan
            </Button>
          </fieldset>
        </section>
      )}
    </div>
  );
};
