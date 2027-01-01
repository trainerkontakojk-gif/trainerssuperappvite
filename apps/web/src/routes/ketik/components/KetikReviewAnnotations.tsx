import type { KetikAgentNote, KetikConsumerPoint } from "@trainers/types";
import { cn } from "@/lib/utils";
import { ReviewRow } from "@/components/simulation/ReviewRows";
import {
  missingAnswerText,
  pointStatus,
  statusLine,
} from "../utils/quoteMarks";
import { KETIK_ASPECTS } from "../utils/reviewDisplay";

/** Anotasi Telaah KETIK di panel hasil: poin konsumen dan kalimat agen. */

const aspectLabel = (key: string) =>
  KETIK_ASPECTS.find((aspect) => aspect.key === key)?.label ?? key;

/** Tombol menuju pesan di transkrip, dengan kutipannya. */
export function QuoteButton({
  prefix,
  messageId,
  quote,
  numbers,
  onShowMessage,
}: {
  prefix: string;
  messageId: string;
  quote: string;
  numbers: Map<string, number>;
  onShowMessage: (messageId: string) => void;
}) {
  const number = numbers.get(messageId);
  return (
    <button
      type="button"
      onClick={() => onShowMessage(messageId)}
      disabled={number === undefined}
      className="flex min-h-[44px] w-full flex-col gap-0.5 rounded-md py-2 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default"
    >
      <span className="text-caption font-semibold text-fg2">
        {number !== undefined ? `${prefix} ${number}` : "Pesan tidak ditemukan"}
      </span>
      <span className="text-label leading-5 text-foreground">“{quote}”</span>
    </button>
  );
}

export function ConsumerPointItem({
  point,
  letter,
  numbers,
  onShowMessage,
  targetKey,
  highlighted,
}: {
  targetKey?: string;
  highlighted?: boolean;
  point: KetikConsumerPoint;
  letter: string;
  numbers: Map<string, number>;
  onShowMessage: (messageId: string) => void;
}) {
  const status = pointStatus[point.status];
  return (
    <ReviewRow
      data-review-target={targetKey}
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
        prefix="Pesan"
        messageId={point.messageId}
        quote={point.quote}
        numbers={numbers}
        onShowMessage={onShowMessage}
      />
      {point.answerMessageId && point.answerQuote ? (
        <QuoteButton
          prefix="Dijawab di pesan"
          messageId={point.answerMessageId}
          quote={point.answerQuote}
          numbers={numbers}
          onShowMessage={onShowMessage}
        />
      ) : (
        <p className="text-label text-muted-foreground">
          {missingAnswerText(
            point.status,
            "Belum ada balasan agen untuk poin ini.",
          )}
        </p>
      )}
    </ReviewRow>
  );
}

interface AgentNoteProps {
  targetKey: string;
  highlighted: boolean;
  note: KetikAgentNote;
  number: number;
  numbers: Map<string, number>;
  onShowMessage: (messageId: string) => void;
}

function AgentNoteEvidence({
  note,
  numbers,
  onShowMessage,
}: Pick<AgentNoteProps, "note" | "numbers" | "onShowMessage">) {
  return (
    <>
      <p className="text-caption text-muted-foreground">
        {aspectLabel(note.dimension)}
      </p>
      <QuoteButton
        prefix="Pesan"
        messageId={note.messageId}
        quote={note.quote}
        numbers={numbers}
        onShowMessage={onShowMessage}
      />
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
export function MainFix({
  note,
  number,
  targetKey,
  highlighted,
  ...evidence
}: AgentNoteProps) {
  return (
    <li
      data-review-target={targetKey}
      tabIndex={-1}
      data-highlighted={highlighted}
      className="flex scroll-mt-4 flex-col gap-2 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[highlighted=true]:ring-1 data-[highlighted=true]:ring-foreground"
    >
      <p className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-baseline gap-x-2 text-body leading-6 font-semibold text-foreground">
        <span className="font-mono text-caption font-bold">{number}</span>
        <span>{note.note}</span>
      </p>
      <div className="flex max-w-[65ch] flex-col gap-1 pl-7">
        <AgentNoteEvidence note={note} {...evidence} />
      </div>
    </li>
  );
}

export function AgentNoteItem({
  note,
  number,
  targetKey,
  highlighted,
  ...evidence
}: AgentNoteProps) {
  return (
    <ReviewRow
      data-review-target={targetKey}
      marker={String(number)}
      title={note.note}
      highlighted={highlighted}
    >
      <AgentNoteEvidence note={note} {...evidence} />
    </ReviewRow>
  );
}

export function NotAvailable({ canRerun }: { canRerun: boolean }) {
  return (
    <p className="text-label text-muted-foreground">
      Belum tersedia untuk telaah ini. Penanda pertanyaan konsumen dan kalimat
      agen hanya ada di telaah yang dibuat setelah fitur ini dirilis.
      {canRerun && " Jalankan Telaah ulang untuk melengkapinya."}
    </p>
  );
}
