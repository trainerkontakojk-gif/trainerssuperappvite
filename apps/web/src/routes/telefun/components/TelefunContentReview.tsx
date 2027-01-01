import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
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

/** Satu baris ringkas; rinciannya terbuka di bawahnya saat ditekan. */
function ReviewRow({
  id,
  marker,
  title,
  status,
  highlighted,
  children,
}: {
  id: string;
  marker: string;
  title: string;
  status?: ReactNode;
  highlighted: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <details
        id={id}
        data-highlighted={highlighted}
        className="group/row scroll-mt-4 rounded-md data-[highlighted=true]:ring-1 data-[highlighted=true]:ring-foreground"
      >
        <summary className="grid min-h-[44px] cursor-pointer list-none grid-cols-[1.25rem_minmax(0,1fr)_auto_1rem] items-center gap-x-2 rounded-md py-2 text-label hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <span className="font-mono text-caption font-bold text-foreground">
            {marker}
          </span>
          <span className="leading-5 text-foreground">{title}</span>
          <span className="text-caption font-medium text-foreground">
            {status}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 text-muted-foreground motion-safe:transition-transform group-open/row:rotate-90"
          />
        </summary>
        <div className="flex max-w-[65ch] flex-col gap-1 pb-3 pl-7">
          {children}
        </div>
      </details>
    </li>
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
    <ReviewRow
      id={id}
      marker={letter}
      title={point.summary}
      highlighted={highlighted}
      status={
        <span className={cn(statusLine, status.line)}>{status.label}</span>
      }
    >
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
    </ReviewRow>
  );
}

interface AgentNoteProps {
  note: TelefunAgentNote;
  number: number;
  id: string;
  highlighted: boolean;
  onShowLine: (startMs: number) => void;
  clockOf: LineClock;
}

function AgentNoteEvidence({
  note,
  onShowLine,
  clockOf,
}: Pick<AgentNoteProps, "note" | "onShowLine" | "clockOf">) {
  return (
    <>
      {note.category && (
        <p className="text-caption text-muted-foreground">
          {TELEFUN_AGENT_NOTE_LABELS[note.category]}
        </p>
      )}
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
      {note.verdict === "fix" && note.example && (
        <div className="rounded-lg bg-muted px-3 py-2.5">
          <p className="text-caption font-semibold text-fg2">
            Kalimat yang lebih tepat
          </p>
          <p className="text-label leading-6 text-foreground">
            “{note.example}”
          </p>
        </div>
      )}
    </>
  );
}

/** Perbaikan utama: satu-satunya butir yang langsung terbuka. */
function MainFix({
  note,
  number,
  id,
  highlighted,
  onShowLine,
  clockOf,
}: AgentNoteProps) {
  return (
    <li
      id={id}
      tabIndex={-1}
      data-highlighted={highlighted}
      className="flex scroll-mt-4 flex-col gap-2 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[highlighted=true]:ring-1 data-[highlighted=true]:ring-foreground"
    >
      <p className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-baseline gap-x-2 text-body leading-6 font-semibold text-foreground">
        <span className="font-mono text-caption font-bold">{number}</span>
        <span>{note.note}</span>
      </p>
      <div className="flex max-w-[65ch] flex-col gap-1 pl-7">
        <AgentNoteEvidence
          note={note}
          onShowLine={onShowLine}
          clockOf={clockOf}
        />
      </div>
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
}: AgentNoteProps) {
  return (
    <ReviewRow
      id={id}
      marker={String(number)}
      title={note.note}
      highlighted={highlighted}
    >
      <AgentNoteEvidence
        note={note}
        onShowLine={onShowLine}
        clockOf={clockOf}
      />
    </ReviewRow>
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
  return (
    <ol aria-label="Pertanyaan konsumen" className="divide-y divide-border">
      {orderedConsumerPoints(points).map(({ point, index }) => (
        <ConsumerPointItem
          key={`${point.startMs}-${index}`}
          point={point}
          letter={pointLetter(index)}
          id={contentItemId({ kind: "question", index })}
          highlighted={
            highlightedId === contentItemId({ kind: "question", index })
          }
          onShowLine={onShowLine}
          clockOf={clockOf}
        />
      ))}
    </ol>
  );
}

export function AgentNoteList({
  notes,
  verdict,
  onShowLine,
  highlightedId = null,
  clockOf = formatClock,
}: ContentListProps & {
  notes: readonly TelefunAgentNote[];
  verdict: TelefunAgentNote["verdict"];
}) {
  const firstFix = notes.findIndex((note) => note.verdict === "fix");
  return (
    <ol aria-label="Kalimat agen" className="divide-y divide-border">
      {notes.map((note, index) => {
        if (note.verdict !== verdict) return null;
        const id = contentItemId({ kind: "line", index });
        const Item = index === firstFix ? MainFix : AgentNoteItem;
        return (
          <Item
            key={`${note.startMs}-${index}`}
            note={note}
            number={index + 1}
            id={id}
            highlighted={highlightedId === id}
            onShowLine={onShowLine}
            clockOf={clockOf}
          />
        );
      })}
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
