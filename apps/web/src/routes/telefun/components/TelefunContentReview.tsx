import { Check } from "lucide-react";
import { TELEFUN_AGENT_NOTE_LABELS } from "@trainers/types";
import type { TelefunAgentNote, TelefunConsumerPoint } from "@trainers/types";
import { cn } from "@/lib/utils";
import {
  missingAnswerText,
  pointLetter,
  pointStatus,
  statusLine,
} from "../../../components/simulation/quoteMarks";
import { orderedConsumerPoints } from "../utils/reviewView";
import { contentItemId } from "../utils/contentMarks";
import { formatClock } from "../utils/reviewDisplay";

/** Anotasi isi Telaah Telefun: pertanyaan konsumen dan kalimat agen. */

/** Waktu baris transkrip yang ditampilkan (awal ucapan bila sudah diketahui). */
export type LineClock = (startMs: number) => string;

const itemClass =
  "flex scroll-mt-4 flex-col gap-2 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[highlighted=true]:ring-1 data-[highlighted=true]:ring-foreground";

/** Tombol menuju baris transkrip, dengan kutipannya. */
function QuoteButton({
  label,
  startMs,
  quote,
  onShowLine,
  clockOf,
}: {
  label: string;
  startMs: number;
  quote: string;
  onShowLine: (startMs: number) => void;
  clockOf: LineClock;
}) {
  return (
    <button
      type="button"
      onClick={() => onShowLine(startMs)}
      className="flex min-h-[44px] w-full flex-col gap-0.5 rounded-md py-2 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="font-mono text-caption text-module-telefun">
        {label} {clockOf(startMs)}
      </span>
      <span className="text-label leading-5 text-foreground">“{quote}”</span>
    </button>
  );
}

function ConsumerPointItem({
  point,
  letter,
  id,
  highlighted,
  onShowLine,
  clockOf,
}: {
  point: TelefunConsumerPoint;
  letter: string;
  id: string;
  highlighted: boolean;
  onShowLine: (startMs: number) => void;
  clockOf: LineClock;
}) {
  const status = pointStatus[point.status];
  return (
    <li
      id={id}
      tabIndex={-1}
      data-highlighted={highlighted}
      className={itemClass}
    >
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-mono text-caption font-bold text-foreground">
          {letter}
        </span>
        <span className="text-label font-semibold text-foreground">
          {point.summary}
        </span>
        <span
          className={cn(
            "ml-auto text-caption font-medium text-foreground",
            statusLine,
            status.line,
          )}
        >
          {status.label}
        </span>
      </p>
      {point.reason && (
        <p className="text-label leading-6 text-fg2">{point.reason}</p>
      )}
      <QuoteButton
        label="Konsumen"
        startMs={point.startMs}
        quote={point.quote}
        onShowLine={onShowLine}
        clockOf={clockOf}
      />
      {point.answerStartMs !== null && point.answerQuote ? (
        <QuoteButton
          label="Dijawab di"
          startMs={point.answerStartMs}
          quote={point.answerQuote}
          onShowLine={onShowLine}
          clockOf={clockOf}
        />
      ) : (
        <p className="text-label text-muted-foreground">
          {missingAnswerText(
            point.status,
            "Belum ada jawaban agen untuk pertanyaan ini.",
          )}
        </p>
      )}
    </li>
  );
}

function AgentNoteItem({
  note,
  number,
  id,
  highlighted,
  onShowLine,
  clockOf,
}: {
  note: TelefunAgentNote;
  number: number;
  id: string;
  highlighted: boolean;
  onShowLine: (startMs: number) => void;
  clockOf: LineClock;
}) {
  const isFix = note.verdict === "fix";
  return (
    <li
      id={id}
      tabIndex={-1}
      data-highlighted={highlighted}
      className={itemClass}
    >
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-mono text-caption font-bold text-foreground">
          {number}
        </span>
        {note.category && (
          <span className="text-label font-semibold text-foreground">
            {TELEFUN_AGENT_NOTE_LABELS[note.category]}
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1.5 text-caption font-medium text-foreground">
          {isFix ? (
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-chart-orange"
            />
          ) : (
            <Check aria-hidden="true" className="size-3.5 text-chart-green" />
          )}
          {isFix ? "Perlu diperbaiki" : "Sudah tepat"}
        </span>
      </p>
      <p
        className={cn(
          "text-body text-fg2",
          isFix && "font-semibold text-foreground",
        )}
      >
        {note.note}
      </p>
      <QuoteButton
        label="Agen"
        startMs={note.startMs}
        quote={note.quote}
        onShowLine={onShowLine}
        clockOf={clockOf}
      />
      {note.comparison && (
        <QuoteButton
          label="Pembanding"
          startMs={note.comparison.startMs}
          quote={note.comparison.quote}
          onShowLine={onShowLine}
          clockOf={clockOf}
        />
      )}
      {isFix && note.example && (
        <p className="text-label leading-6 text-foreground">
          <span className="font-semibold">Kalimat yang lebih tepat: </span>
          {note.example}
        </p>
      )}
    </li>
  );
}

interface ContentListProps {
  onShowLine: (startMs: number) => void;
  /** `id` butir yang sedang ditunjuk dari transkrip. */
  highlightedId?: string | null;
  clockOf?: LineClock;
}

export function ConsumerPointList({
  points,
  onShowLine,
  highlightedId = null,
  clockOf = formatClock,
}: ContentListProps & { points: readonly TelefunConsumerPoint[] }) {
  const ordered = orderedConsumerPoints(points);
  const answered = ordered.filter(({ point }) => point.status === "answered");
  const renderPoint = ({ point, index }: (typeof ordered)[number]) => (
    <ConsumerPointItem
      key={`${point.startMs}-${index}`}
      point={point}
      letter={pointLetter(index)}
      id={contentItemId({ kind: "question", index })}
      highlighted={highlightedId === contentItemId({ kind: "question", index })}
      onShowLine={onShowLine}
      clockOf={clockOf}
    />
  );
  return (
    <>
      <ol aria-label="Pertanyaan konsumen" className="divide-y divide-border">
        {ordered
          .filter(({ point }) => point.status !== "answered")
          .map(renderPoint)}
      </ol>
      {answered.length > 0 && (
        <ReviewDisclosure
          title={`${answered.length} pertanyaan sudah terjawab`}
        >
          <ol className="divide-y divide-border">
            {answered.map(renderPoint)}
          </ol>
        </ReviewDisclosure>
      )}
    </>
  );
}

export function AgentNoteList({
  notes,
  verdict,
  priority,
  onShowLine,
  highlightedId = null,
  clockOf = formatClock,
}: ContentListProps & {
  notes: readonly TelefunAgentNote[];
  verdict?: TelefunAgentNote["verdict"];
  priority?: "first" | "remaining";
}) {
  const firstFix = notes.findIndex((note) => note.verdict === "fix");
  return (
    <ol aria-label="Kalimat agen" className="flex flex-col gap-3">
      {notes.map(
        (note, index) =>
          (!verdict || note.verdict === verdict) &&
          (priority !== "first" || index === firstFix) &&
          (priority !== "remaining" || index !== firstFix) && (
            <AgentNoteItem
              key={`${note.startMs}-${index}`}
              note={note}
              number={index + 1}
              id={contentItemId({ kind: "line", index })}
              highlighted={
                highlightedId === contentItemId({ kind: "line", index })
              }
              onShowLine={onShowLine}
              clockOf={clockOf}
            />
          ),
      )}
    </ol>
  );
}

/**
 * Anotasi isi tidak ada: hasil lama (`undefined`) atau panggilan tanpa
 * transkrip dua arah (`null`).
 */
export function ContentNotAvailable({
  review,
  canRerun,
}: {
  review: null | undefined;
  canRerun: boolean;
}) {
  return (
    <p className="text-label leading-6 text-muted-foreground">
      {review === null
        ? "Transkrip percakapan tidak tersimpan, jadi isi panggilan ini tidak bisa ditelaah."
        : "Belum tersedia untuk hasil ini. Pertanyaan konsumen dan kalimat agen hanya ditelaah pada hasil yang dibuat setelah fitur ini dirilis."}
      {review === undefined &&
        canRerun &&
        " Jalankan Telaah ulang untuk melengkapinya."}
    </p>
  );
}
import { ReviewDisclosure } from "@/components/simulation/ReviewEvidence";
