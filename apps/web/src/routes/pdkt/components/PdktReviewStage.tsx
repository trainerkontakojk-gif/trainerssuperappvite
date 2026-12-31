import type { ReactNode } from "react";
import { createContext, useContext, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertCircle, Info, Loader2, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  PdktEvaluationResult,
  PdktMailboxDetailItem,
} from "@trainers/types";
import { Button } from "../../../components/ui/button";
import { Alert, AlertDescription } from "../../../components/ui/alert";
import { CopyInlineButton } from "../../../components/PdktEducationSections";
import { ReviewPrintHeader } from "../../../components/ReviewPrintHeader";
import {
  ReviewAction,
  ReviewActions,
  ReviewCoverage,
  ReviewDisclosure,
  ReviewEvidence,
  ReviewFooter,
} from "@/components/simulation/ReviewEvidence";
import { useReviewEvidence } from "@/hooks/useReviewEvidence";
import { printReviewPage } from "../../../lib/printReviewPage";
import { PDKT_DIMENSION_LABELS } from "../../../lib/pdkt-dimensions";
import {
  placeReplyAnnotations,
  numberReplyNotes,
  noteNumberForQuote,
  type PlacedReplyAnnotation,
  placeConsumerPoints,
  consumerPointReplyEnd,
  type PlacedConsumerPoint,
  renderHighlights,
} from "../../../lib/pdkt-reply-marks";
import { PdktScoreBreakdown } from "./PdktScoreBreakdown";
import { EmailAttachments } from "./EmailAttachments";
import { EmailBody } from "./EmailDetailPane";
import { ParticipantInfo, PdktWorkspaceHeader } from "./PdktWorkspaceHeader";
import type { MailboxReviewState } from "./MailboxSidebar";
import {
  formatPdktEmailDate,
  PDKT_NO_SUBJECT,
  readAgentReply,
  readInboundEmail,
} from "../utils/emailDisplay";
import {
  formatPdktDuration,
  PDKT_INCOMPLETE_REVIEW,
  PDKT_RERUN_FAILED,
  pdktOtherFindings,
  pdktRankedActionItems,
  pdktScoreGrade,
} from "../utils/reviewSummary";

interface Props {
  item: PdktMailboxDetailItem;
  status: MailboxReviewState["status"] | null;
  result: PdktEvaluationResult | null;
  /** Kode kegagalan terakhir; pada `completed` berarti telaah ulangnya gagal. */
  error?: string | null;
  /**
   * Memulai atau mengulang telaah yang tersedia untuk dicoba lagi. Tanpa ini
   * (tampilan hanya-baca) tombol telaah tidak tampil.
   */
  onRetry?: () => void;
  onInbox: () => void;
  onBackToHistory?: () => void;
  onReadEmail?: () => void;
  readOnly?: boolean;
  onDelete?: () => void;
  /** Tanpa `onPracticeAgain` tombol latihan lagi tidak tampil. */
  onPracticeAgain?: () => void;
  practiceLabel?: string;
  isStartingPractice?: boolean;
  practiceUnavailableReason?: string;
}

const card = "border-t border-border py-4";
const ReviewJump = createContext<(id: string) => void>(() => {});
type EvidenceTab = "reply" | "email" | "example";

function Section({
  title,
  pane = false,
  className,
  children,
}: {
  title: string;
  /** Bagian dari permukaan bersama: tanpa bingkai kartu sendiri. */
  pane?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(pane ? "p-5" : card, "flex flex-col gap-4", className)}
    >
      <h3
        id={id}
        className={cn(
          "font-display text-h3 font-bold text-foreground",
          pane && "sr-only print:not-sr-only",
        )}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Kalimat balasan yang dimaksud langkah perbaikan, tertaut ke tandanya. */
function ActionQuote({
  quote,
  noteNumber,
  replyIdBase,
}: {
  quote: string | undefined;
  noteNumber: number | null;
  replyIdBase: string;
}) {
  const jumpTo = useContext(ReviewJump);
  if (!quote) return null;
  const target =
    noteNumber === null ? null : replyMarkId(replyIdBase, noteNumber);
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-label leading-6 text-foreground">
      <span>Di balasan Anda: “{quote}”</span>
      {target && (
        <a
          href={`#${target}`}
          onClick={(event) => {
            event.preventDefault();
            jumpTo(target);
          }}
          className={cn(
            // Teks tautan kecil agar baris tidak merenggang; area sentuh 44px.
            "relative text-caption font-semibold text-foreground underline underline-offset-4 after:absolute after:inset-x-0 after:top-1/2 after:h-[44px] after:-translate-y-1/2",
            focusRing,
          )}
        >
          Lihat kalimat ini di balasan
        </a>
      )}
    </span>
  );
}

function ScoreSummary({
  result,
  timeTaken,
  points,
  notes,
  replyBody,
  replyIdBase,
  questions,
}: {
  result: PdktEvaluationResult;
  timeTaken: number | null | undefined;
  points: readonly PlacedConsumerPoint[];
  notes: PlacedReplyAnnotation[];
  replyBody: string;
  replyIdBase: string;
  questions: ReactNode;
}) {
  const [first, ...rest] = pdktRankedActionItems(result);
  const quoteOf = (action: (typeof rest)[number]) => (
    <ActionQuote
      quote={action.quote}
      noteNumber={noteNumberForQuote(notes, replyBody, action.quote)}
      replyIdBase={replyIdBase}
    />
  );
  const alignment = result.expectedAnswerAlignment;
  const score = Math.max(0, Math.min(100, Math.round(result.score)));

  return (
    <section
      aria-label="Ringkasan skor"
      className={cn(card, "flex flex-col gap-4")}
    >
      <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
        <div className="flex flex-col gap-1">
          <span className="text-caption font-medium text-muted-foreground">
            Skor total
          </span>
          <p className="flex items-baseline gap-2">
            <span
              data-testid="pdkt-review-score"
              className="font-display text-5xl leading-none font-bold tracking-tight"
            >
              {score}
            </span>
            <span className="text-label text-muted-foreground">
              dari 100 · {pdktScoreGrade(score)}
            </span>
          </p>
        </div>
        {points.length > 0 && (
          <ReviewCoverage
            answered={
              points.filter((point) => point.status === "answered").length
            }
            total={points.length}
          />
        )}
      </div>

      {first && (
        <p className="text-label leading-6 text-muted-foreground">
          Langkah tanpa kutipan merupakan saran umum, bukan bukti kesalahan pada
          kalimat tertentu.
        </p>
      )}
      {first && (
        <div className="flex flex-col gap-1.5 border-t border-border pt-4">
          <span className="text-caption font-semibold text-foreground">
            Perbaiki ini dulu
          </span>
          <p className="text-label leading-6 text-foreground">{first.text}</p>
          {quoteOf(first)}
          {first.example && (
            <p className="text-label leading-6 text-foreground">
              Contoh: <q>{first.example}</q>
            </p>
          )}
          <span className="text-caption text-fg2">
            Aspek: {PDKT_DIMENSION_LABELS[first.dimension]}
          </span>
        </div>
      )}

      {questions}

      {rest.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-caption font-semibold text-muted-foreground">
            Langkah berikutnya
          </span>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-label leading-6">
            {rest.map((action) => (
              <li key={`${action.priorityRank}-${action.dimension}`}>
                {action.text}
                {action.example && (
                  <span className="text-muted-foreground">
                    {" "}
                    Contoh: “{action.example}”
                  </span>
                )}
                {quoteOf(action)}
              </li>
            ))}
          </ol>
        </div>
      )}

      {(alignment || timeTaken) && (
        <dl className="flex flex-col gap-2 border-t border-border pt-4 text-caption">
          {alignment && (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">
                Kesesuaian dengan kunci jawaban
              </dt>
              <dd className="text-label font-semibold text-foreground">
                {alignment.category}
              </dd>
              <dd className="leading-5 text-muted-foreground">
                {alignment.reason}
              </dd>
            </div>
          )}
          {timeTaken ? (
            <div className="flex gap-1">
              <dt className="text-muted-foreground">Waktu pengerjaan</dt>
              <dd className="font-medium text-foreground">
                {formatPdktDuration(timeTaken)}
              </dd>
            </div>
          ) : null}
        </dl>
      )}
    </section>
  );
}

/** Gulir `container` agar `target` berada di tengahnya. */
function centerWithin(
  container: HTMLElement,
  target: HTMLElement,
  behavior: ScrollBehavior,
) {
  const box = container.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  container.scrollBy({
    top: rect.top - box.top - (container.clientHeight - rect.height) / 2,
    behavior,
  });
}

/**
 * Gulir ke penanda atau catatan pasangannya lalu fokuskan, tanpa mengubah URL.
 * Hanya area Telaah (dan panel yang bergulir sendiri di dalamnya) yang
 * digulir: `scrollIntoView` ikut menggeser kerangka aplikasi yang
 * overflow-hidden, dan pengguna tidak bisa menggulirnya balik.
 */
function focusEvidenceTarget(id: string) {
  const target = document.getElementById(id);
  const root = target?.closest<HTMLElement>("[data-review-scroll]");
  if (!target || !root) return;
  for (
    let parent = target.parentElement;
    parent && parent !== root;
    parent = parent.parentElement
  ) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  for (
    let pane = target.parentElement;
    pane && pane !== root;
    pane = pane.parentElement
  ) {
    if (
      pane.scrollHeight > pane.clientHeight &&
      /auto|scroll/.test(getComputedStyle(pane).overflowY)
    ) {
      centerWithin(pane, target, "auto");
    }
  }
  centerWithin(root, target, reduceMotion ? "auto" : "smooth");
  target.focus({ preventScroll: true });
}

const focusRing =
  "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-chart-orange focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated";
// Tujuan lompatan difokuskan lewat skrip sesudah klik mouse; `focus-visible`
// tidak menyala di situ, jadi sorotannya memakai `focus`.
const jumpTarget =
  "outline-none focus:ring-2 focus:ring-chart-orange focus:ring-offset-2 focus:ring-offset-surface-elevated";

// Status dibedakan oleh warna dan gaya garis (utuh/putus/titik), tidak hanya
// warna; label status di daftar memakai garis yang sama sebagai legenda.
const consumerStatus = {
  answered: {
    label: "Terjawab",
    line: "decoration-chart-green decoration-solid",
    tint: "bg-chart-green/15",
  },
  partial: {
    label: "Sebagian",
    line: "decoration-chart-amber decoration-dashed",
    tint: "bg-chart-amber/15",
  },
  unanswered: {
    label: "Belum terjawab",
    line: "decoration-chart-red decoration-dotted",
    tint: "bg-chart-red/15",
  },
} as const;
const statusLine = "underline decoration-2 underline-offset-4";
const pointLinkLabel = (point: PlacedConsumerPoint) =>
  `Lihat poin konsumen ${point.letter}, ${consumerStatus[point.status].label.toLowerCase()}`;
const replyMarkId = (base: string, number: number) => `${base}-mark-${number}`;
const replyNoteId = (base: string, number: number) => `${base}-note-${number}`;
const consumerNoteId = (base: string, letter: string) =>
  `${base}-consumer-note-${letter}`;
const consumerMarkId = (base: string, letter: string) =>
  `${base}-consumer-mark-${letter}`;
const pointLinkClass = cn(
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-caption font-bold text-foreground no-underline",
  focusRing,
  jumpTarget,
);
// Label huruf di dalam teks tetap kecil agar baris tidak merenggang; area
// sentuhnya diperluas ke 44px lewat pseudo-elemen (z-10). Huruf yang terlihat
// (z-20) selalu di atas area sentuh label tetangga.
const pointInlineLinkClass = cn(
  "relative rounded-sm px-0.5 text-caption leading-none font-bold text-foreground no-underline after:absolute after:z-10 after:top-1/2 after:left-1/2 after:size-[44px] after:-translate-x-1/2 after:-translate-y-1/2",
  jumpTarget,
);

/** Balasan bertanda dan catatan bernomornya; penanda dan catatan saling tertaut. */
function replyParts({
  jumpTo,
  result,
  replyBody,
  consumerPoints,
  consumerIdBase,
  idBase,
}: {
  jumpTo: (id: string) => void;
  result: PdktEvaluationResult;
  replyBody: string;
  consumerPoints: PlacedConsumerPoint[];
  consumerIdBase: string;
  /** Dibagi dengan ringkasan skor agar langkah perbaikan bisa menautkan tanda. */
  idBase: string;
}) {
  const markId = (number: number) => replyMarkId(idBase, number);
  const noteId = (number: number) => replyNoteId(idBase, number);
  const insertions = consumerPoints.flatMap((point) => {
    const at = consumerPointReplyEnd(point, replyBody);
    if (at === null) return [];
    const target = consumerNoteId(consumerIdBase, point.letter);
    return [
      {
        at,
        node: (
          <sup key={point.letter} className="ml-0.5">
            <a
              href={`#${target}`}
              aria-label={pointLinkLabel(point)}
              className={pointInlineLinkClass}
              onClick={(event) => {
                event.preventDefault();
                jumpTo(target);
              }}
            >
              <span className="relative z-20">{point.letter}</span>
            </a>
          </sup>
        ),
      },
    ];
  });
  const { notes, segments } = placeReplyAnnotations(
    result.annotations,
    replyBody,
    (text, number) => (
      <mark
        key={number}
        className="bg-chart-orange/15 px-0.5 text-foreground underline decoration-chart-orange decoration-2 underline-offset-4 [box-decoration-break:clone]"
      >
        {text}
        <sup className="ml-0.5 text-caption font-bold">
          <a
            id={markId(number)}
            href={`#${noteId(number)}`}
            aria-label={`Lihat catatan ${number}`}
            onClick={(event) => {
              event.preventDefault();
              jumpTo(noteId(number));
            }}
            // Di atas area sentuh label poin konsumen yang bisa bersebelahan.
            className={cn(
              "relative z-20 rounded-sm text-foreground no-underline",
              jumpTarget,
            )}
          >
            {number}
          </a>
        </sup>
      </mark>
    ),
    insertions,
  );

  return {
    reply: (
      <Section pane title="Balasan Anda">
        <p className="text-label leading-7 whitespace-pre-wrap text-foreground">
          {segments}
        </p>
      </Section>
    ),

    notes: notes.length > 0 && (
      <Section title="Catatan pada balasan">
        <ol className="flex flex-col gap-3">
          {notes.map((note) => (
            <li
              key={note.number}
              id={noteId(note.number)}
              tabIndex={-1}
              className={cn(
                "-mx-2 flex gap-3 rounded-lg px-2 py-1 text-label focus:bg-chart-orange/10",
                jumpTarget,
              )}
            >
              {note.marked ? (
                <a
                  href={`#${markId(note.number)}`}
                  aria-label={`Kembali ke kalimat bertanda ${note.number}`}
                  onClick={(event) => {
                    event.preventDefault();
                    jumpTo(markId(note.number));
                  }}
                  // Lingkaran 24px; area sentuh diperluas ke 44px.
                  className={cn(
                    "relative flex size-6 shrink-0 items-center justify-center rounded-full bg-chart-orange/15 text-caption font-bold text-foreground after:absolute after:-inset-[10px] hover:bg-chart-orange/25",
                    focusRing,
                  )}
                >
                  {note.number}
                </a>
              ) : (
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-caption font-bold"
                >
                  {note.number}
                </span>
              )}
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="sr-only">Catatan {note.number}: </span>
                <strong className="font-semibold text-foreground">
                  {note.note}
                </strong>
                {note.example && (
                  <span className="text-label text-foreground">
                    Contoh: “{note.example}”
                  </span>
                )}
                <span className="text-caption text-muted-foreground">
                  {note.kind === "transition"
                    ? "Kalimat penghubung"
                    : (PDKT_DIMENSION_LABELS[note.dimension] ?? note.dimension)}
                  {note.marked
                    ? null
                    : ` · Tidak ditandai di balasan: “${note.quote}”`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Section>
    ),
  };
}

function OtherFindings({ result }: { result: PdktEvaluationResult }) {
  const otherFindings = pdktOtherFindings(result);
  if (otherFindings.length === 0) return null;

  return (
    <Section title="Temuan lain">
      <ul className="flex flex-col gap-2 text-label leading-6">
        {otherFindings.map((finding, index) => (
          <li key={index}>
            <span className="text-caption font-semibold text-muted-foreground">
              {finding.kind}:
            </span>{" "}
            {finding.text}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ConsumerEmail({
  item,
  marks,
}: {
  item: PdktMailboxDetailItem;
  marks: ReturnType<typeof placeConsumerPoints>;
}) {
  const inbound = readInboundEmail(item);
  return (
    <Section pane title="Email konsumen">
      {marks.points.length > 0 ? (
        <div className="flex flex-col gap-3 text-label leading-6 break-words text-foreground">
          {marks.paragraphs.map((parts, index) => (
            <p key={index} className="whitespace-pre-wrap">
              {parts}
            </p>
          ))}
        </div>
      ) : (
        <EmailBody
          body={inbound.body}
          className="flex flex-col gap-3 text-label leading-6"
        />
      )}
      <EmailAttachments attachments={inbound.attachments} size="compact" />
    </Section>
  );
}

function ConsumerQuestions({
  points,
  idBase,
}: {
  points: readonly PlacedConsumerPoint[];
  idBase: string;
}) {
  const jumpTo = useContext(ReviewJump);
  if (points.length === 0) return null;
  const answered = points.filter((point) => point.status === "answered");
  const open = [
    ...points.filter((point) => point.status === "unanswered"),
    ...points.filter((point) => point.status === "partial"),
  ];
  const renderPoint = (point: PlacedConsumerPoint) => {
    // Lingkaran 24px berwarna status, senada dengan tandanya di email.
    const chip = cn(
      "flex size-6 items-center justify-center rounded-full",
      consumerStatus[point.status].tint,
    );
    return (
      <li
        key={point.letter}
        id={consumerNoteId(idBase, point.letter)}
        tabIndex={-1}
        className={cn("flex gap-2 rounded-sm text-label", jumpTarget)}
      >
        {point.marked ? (
          <a
            href={`#${consumerMarkId(idBase, point.letter)}`}
            aria-label={`Kembali ke poin konsumen ${point.letter} di email`}
            className={cn(pointLinkClass, "shrink-0 self-start")}
            onClick={(event) => {
              event.preventDefault();
              jumpTo(consumerMarkId(idBase, point.letter));
            }}
          >
            <span className={chip}>{point.letter}</span>
          </a>
        ) : (
          <span className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center self-start text-caption font-bold">
            <span className={chip}>{point.letter}</span>
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-1 break-words py-2">
          <strong className="font-semibold text-foreground">
            {point.summary}
          </strong>
          <span className="text-caption text-foreground">
            <span className={cn(statusLine, consumerStatus[point.status].line)}>
              {consumerStatus[point.status].label}
            </span>
          </span>
          {point.reason && (
            <span className="text-label text-foreground">{point.reason}</span>
          )}
          {!point.marked && (
            <span className="text-caption text-muted-foreground">
              Tidak ditandai di email: “{point.quote}”
            </span>
          )}
        </span>
      </li>
    );
  };

  return (
    <Section title="Pertanyaan konsumen">
      <ol className="divide-y divide-border">{open.map(renderPoint)}</ol>
      {answered.length > 0 && (
        <ReviewDisclosure
          title={`${answered.length} pertanyaan sudah terjawab`}
        >
          <ol className="divide-y divide-border">
            {answered.map(renderPoint)}
          </ol>
        </ReviewDisclosure>
      )}
    </Section>
  );
}

/** Email konsumen dan balasan dalam satu permukaan agar mudah dicocokkan. */
function Comparison({
  item,
  marks,
  tab,
  children,
}: {
  item: PdktMailboxDetailItem;
  marks: ReturnType<typeof placeConsumerPoints>;
  tab: EvidenceTab;
  children: ReactNode;
}) {
  return (
    <section aria-label="Perbandingan email" className="min-w-0">
      <div
        data-evidence-tab="email"
        className={cn(tab !== "email" && "hidden print:block")}
      >
        <ConsumerEmail item={item} marks={marks} />
      </div>
      <div
        data-evidence-tab="reply"
        className={cn(tab !== "reply" && "hidden print:block")}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * Telaah tanpa `annotations` (sebelum penanda kalimat ada) atau tanpa poin
 * konsumen bisa ditelaah ulang; backend mengizinkan keduanya.
 */
function IncompleteReviewNotice({
  missing,
  onRetry,
}: Pick<Props, "onRetry"> & {
  missing: keyof typeof PDKT_INCOMPLETE_REVIEW;
}) {
  return (
    // Pemberitahuan statis: region berlabel, bukan role="alert" yang menyela.
    <Alert
      role="region"
      aria-label={PDKT_INCOMPLETE_REVIEW[missing].label}
      className="items-start gap-y-3 px-4 py-3"
    >
      <Info aria-hidden="true" className="text-module-pdkt" />
      <p className="max-w-prose text-label leading-6 text-foreground">
        {PDKT_INCOMPLETE_REVIEW[missing].text}
        {onRetry && ` ${PDKT_INCOMPLETE_REVIEW[missing].advice}`}
      </p>
      {onRetry && (
        <div className="col-start-2">
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px] gap-1.5 text-caption"
          >
            <RotateCcw aria-hidden="true" />
            Telaah ulang
          </Button>
        </div>
      )}
    </Alert>
  );
}

function ReviewPending({ status, onRetry }: Pick<Props, "status" | "onRetry">) {
  if (status === "unavailable")
    return (
      <Alert
        role="region"
        aria-label="Telaah yang dihapus"
        className="items-start"
      >
        <Info aria-hidden="true" />
        <div>
          <AlertDescription className="font-semibold text-foreground">
            Telaah sudah dihapus
          </AlertDescription>
          <p className="mt-1 text-label leading-6 text-foreground">
            Riwayat latihan ini sudah dihapus. Email dan balasan Anda tetap
            tersedia di kotak masuk.
          </p>
        </div>
      </Alert>
    );
  if (status === "failed") {
    // Teks galat dari server/AI tidak pernah ditampilkan ke peserta.
    return (
      <Alert variant="destructive" className="items-start">
        <AlertCircle aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <AlertDescription className="font-semibold text-foreground">
            Telaah gagal
          </AlertDescription>
          <p className="text-caption leading-5 text-foreground">
            AI belum bisa menelaah balasan ini. Balasan Anda tetap tersimpan.
            {onRetry && " Coba lagi dalam beberapa saat."}
          </p>
        </div>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px] gap-1.5 text-caption"
          >
            <RotateCcw aria-hidden="true" />
            Coba lagi
          </Button>
        )}
      </Alert>
    );
  }
  if (status === "not_started") {
    return (
      <div
        className={cn(
          card,
          "flex flex-wrap items-center justify-between gap-3",
        )}
      >
        <p className="text-label text-fg2">Telaah belum dimulai.</p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px] text-caption"
          >
            Mulai telaah
          </Button>
        )}
      </div>
    );
  }
  if (status === "retry_available") {
    return (
      <div
        className={cn(
          card,
          "flex flex-wrap items-center justify-between gap-3",
        )}
      >
        <p role="status" className="text-label text-foreground">
          {onRetry
            ? "Telaah belum selesai. Anda dapat mencoba lagi."
            : "Telaah belum selesai."}
        </p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px] text-caption"
          >
            <RotateCcw aria-hidden="true" /> Coba lagi
          </Button>
        )}
      </div>
    );
  }
  return (
    <div role="status" className={cn(card, "flex items-center gap-3")}>
      <Loader2
        aria-hidden="true"
        className="size-5 shrink-0 animate-spin text-module-pdkt motion-reduce:animate-none"
      />
      <span className="flex flex-col">
        <span className="text-label font-semibold">Sedang ditelaah AI…</span>
        <span className="text-caption text-muted-foreground">
          Hasil telaah muncul di sini begitu selesai. Anda boleh kembali ke
          kotak masuk.
        </span>
      </span>
    </div>
  );
}

/** Tahap Telaah: hasil telaah AI atas balasan yang sudah dikirim. */
export function PdktReviewStage({
  item,
  status,
  result,
  error,
  onRetry,
  onInbox,
  onBackToHistory,
  onReadEmail,
  readOnly,
  onDelete,
  onPracticeAgain,
  practiceLabel,
  isStartingPractice = false,
  practiceUnavailableReason,
}: Props) {
  const practiceReasonId = useId();
  const replyBody = readAgentReply(item);
  // Telaah ulang yang terhenti (`retry_available`) masih punya hasil lamanya.
  const completed =
    (status === "completed" || status === "retry_available") && result;
  const missing = !completed
    ? null
    : !result.annotations
      ? "marks"
      : !result.consumerPoints?.length
        ? "points"
        : null;
  // Satu syarat untuk tombol "Telaah ulang" dan semua saran memakainya:
  // backend hanya mengulang telaah yang belum lengkap.
  const rerun = missing ? onRetry : undefined;
  const rerunFailed = status === "retry_available" || Boolean(error);
  const rewrite = completed ? result.edu?.suggestedRewrite : null;
  const consumerIdBase = useId();
  const replyIdBase = useId();
  const root = useRef<HTMLDivElement>(null);
  const {
    bindDialog,
    desktop,
    close: closeEvidence,
    open: openEvidence,
  } = useReviewEvidence();
  const [selection, setSelection] = useState<{
    itemId: string;
    tab: EvidenceTab;
  }>({
    itemId: item.id,
    tab: "reply",
  });
  const tab = selection.itemId === item.id ? selection.tab : "reply";
  const selectTab = (nextTab: EvidenceTab) =>
    setSelection({ itemId: item.id, tab: nextTab });
  const jumpTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const targetTab = target.closest<HTMLElement>("[data-evidence-tab]")
      ?.dataset.evidenceTab;
    if (targetTab !== "reply" && targetTab !== "email") {
      closeEvidence();
      focusEvidenceTarget(id);
      return;
    }
    if (targetTab !== tab) flushSync(() => selectTab(targetTab));
    openEvidence(() => focusEvidenceTarget(id));
  };
  const consumerMarks = placeConsumerPoints(
    completed ? result.consumerPoints : undefined,
    readInboundEmail(item).body,
    (text, point, withLabel) => {
      const target = consumerNoteId(consumerIdBase, point.letter);
      return (
        <mark
          key={point.letter}
          className={cn(
            "text-foreground [box-decoration-break:clone]",
            statusLine,
            consumerStatus[point.status].line,
            consumerStatus[point.status].tint,
          )}
        >
          {text}
          {withLabel && (
            <sup className="ml-0.5">
              <a
                id={consumerMarkId(consumerIdBase, point.letter)}
                href={`#${target}`}
                aria-label={pointLinkLabel(point)}
                className={pointInlineLinkClass}
                onClick={(event) => {
                  event.preventDefault();
                  jumpTo(target);
                }}
              >
                <span className="relative z-20">{point.letter}</span>
              </a>
            </sup>
          )}
        </mark>
      );
    },
  );

  const practice = onPracticeAgain && (
    <Button
      type="button"
      onClick={onPracticeAgain}
      disabled={isStartingPractice || Boolean(practiceUnavailableReason)}
      aria-describedby={
        practiceUnavailableReason ? practiceReasonId : undefined
      }
      className="min-h-[44px] flex-1"
    >
      {isStartingPractice ? "Membuat email…" : practiceLabel}
    </Button>
  );
  const reply = completed
    ? replyParts({
        result,
        replyBody,
        consumerPoints: consumerMarks.points,
        consumerIdBase,
        idBase: replyIdBase,
        jumpTo,
      })
    : null;

  return (
    <ReviewJump.Provider value={jumpTo}>
      <div
        ref={root}
        className="flex min-h-0 flex-1 flex-col bg-surface-elevated"
      >
        <ReviewPrintHeader
          module="PDKT"
          subject={item.simulationSubject}
          date={formatPdktEmailDate(item.replied_at ?? item.created_at)}
        />
        <div className="shrink-0 print:hidden">
          <PdktWorkspaceHeader
            mode="focus"
            stage="telaah"
            item={item}
            onInbox={onInbox}
            onBack={onBackToHistory}
            backLabel={
              readOnly
                ? "Kembali ke riwayat"
                : onBackToHistory
                  ? "Riwayat"
                  : "Kotak masuk"
            }
            readOnly={readOnly}
            onSelectStage={{ pahami: onReadEmail }}
            actions={
              <div className="ml-auto flex items-center gap-2">
                <div className="hidden lg:block">{practice}</div>
                <ReviewActions>
                  <ReviewAction
                    disabled={!completed}
                    onClick={() => {
                      if (root.current && completed) {
                        printReviewPage(
                          root.current,
                          `pdkt_telaah_${item.history_id ?? item.id}`,
                        );
                      }
                    }}
                  >
                    Unduh PDF
                  </ReviewAction>
                  {onDelete && (
                    <ReviewAction destructive onClick={onDelete}>
                      Hapus email
                    </ReviewAction>
                  )}
                  {onReadEmail && (
                    <ReviewAction onClick={onReadEmail}>
                      Pahami email
                    </ReviewAction>
                  )}
                </ReviewActions>
              </div>
            }
          />
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row print:block">
          <section
            aria-label="Hasil telaah"
            data-review-scroll
            className="flex min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-5 lg:order-last lg:flex-[1_1_50%] lg:px-6"
          >
            {completed ? (
              <>
                {rerunFailed && (
                  <Alert className="items-start px-4 py-3">
                    <AlertCircle aria-hidden="true" />
                    <div className="flex min-w-0 flex-col gap-1">
                      <AlertDescription className="font-semibold text-foreground">
                        {PDKT_RERUN_FAILED.title}
                      </AlertDescription>
                      <p className="text-label leading-6 text-foreground">
                        {PDKT_RERUN_FAILED.text}
                        {rerun && " Coba lagi beberapa saat lagi."}
                      </p>
                    </div>
                  </Alert>
                )}
                {missing && (
                  <IncompleteReviewNotice missing={missing} onRetry={rerun} />
                )}
                <div className="flex flex-col gap-4">
                  <ScoreSummary
                    result={result}
                    timeTaken={item.time_taken}
                    points={consumerMarks.points}
                    notes={numberReplyNotes(result.annotations, replyBody)}
                    replyBody={replyBody}
                    replyIdBase={replyIdBase}
                    questions={
                      <ConsumerQuestions
                        points={consumerMarks.points}
                        idBase={consumerIdBase}
                      />
                    }
                  />
                  {reply?.notes}
                  <OtherFindings result={result} />
                  <PdktScoreBreakdown
                    result={result}
                    canRerun={Boolean(rerun)}
                  />
                  {result.feedback?.trim() && (
                    <ReviewDisclosure title="Catatan umum AI">
                      <Section title="Catatan AI">
                        <p className="text-label leading-6 text-foreground">
                          {result.feedback}
                        </p>
                      </Section>
                    </ReviewDisclosure>
                  )}
                </div>
              </>
            ) : (
              <ReviewPending status={status} onRetry={onRetry} />
            )}
          </section>

          <ReviewEvidence
            dialogRef={bindDialog}
            desktop={desktop}
            onClose={closeEvidence}
            title="Bukti email"
          >
            <section
              aria-label="Bukti email"
              data-review-scroll
              className="min-w-0 overflow-y-auto overscroll-contain border-border bg-background lg:flex-[1_1_50%] lg:border-r"
            >
              <div className="px-4 pt-4 lg:px-6">
                <h3 className="font-display text-h3 font-bold">
                  {item.subject || PDKT_NO_SUBJECT}
                </h3>
                <p className="text-label text-fg2">
                  Balasan untuk {item.sender_name}
                </p>
                <div className="print:hidden">
                  <ParticipantInfo item={item} />
                </div>
                <div
                  role="group"
                  aria-label="Isi email"
                  className="flex gap-4 overflow-x-auto border-b border-border print:hidden"
                >
                  {(
                    [
                      ["reply", "Balasan Anda"],
                      ["email", "Email konsumen"],
                      ...(rewrite?.body
                        ? [["example", "Contoh balasan"] as const]
                        : []),
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={tab === value}
                      onClick={() => selectTab(value)}
                      className="min-h-[44px] shrink-0 text-label text-fg2 aria-pressed:border-b-2 aria-pressed:border-foreground aria-pressed:font-semibold aria-pressed:text-foreground"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <Comparison item={item} marks={consumerMarks} tab={tab}>
                {reply?.reply ??
                  (replyBody && (
                    <Section pane title="Balasan Anda">
                      <p className="text-label leading-7 whitespace-pre-wrap">
                        {replyBody}
                      </p>
                    </Section>
                  ))}
              </Comparison>

              {rewrite?.body && (
                <div
                  className={cn(
                    "px-4 pb-4 lg:px-6",
                    tab !== "example" && "hidden print:block",
                  )}
                >
                  <h3 className="mt-4 font-display text-h3 font-bold">
                    Contoh balasan
                  </h3>
                  <div className="mt-3 flex flex-col gap-3">
                    {rewrite.subject && (
                      <p className="text-label font-semibold">
                        Subjek: {rewrite.subject}
                      </p>
                    )}
                    {rewrite.highlights?.some(Boolean) && (
                      <p className="text-caption text-muted-foreground">
                        Bagian yang disorot hijau adalah perbaikan dari balasan
                        Anda.
                      </p>
                    )}
                    <p className="text-label leading-7 whitespace-pre-line">
                      {renderHighlights(
                        rewrite.body,
                        rewrite.highlights,
                        "rounded bg-chart-green/15 px-0.5 text-foreground",
                      )}
                    </p>
                    <div className="print:hidden">
                      <CopyInlineButton
                        text={[
                          rewrite.subject ? `Subjek: ${rewrite.subject}` : "",
                          rewrite.body,
                        ]
                          .filter(Boolean)
                          .join("\n")}
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>
          </ReviewEvidence>
        </div>
        <ReviewFooter label="Email" onOpen={() => openEvidence()}>
          {practice}
        </ReviewFooter>
        {practiceUnavailableReason && (
          <p
            id={practiceReasonId}
            className="px-4 pb-2 text-label text-muted-foreground print:hidden"
          >
            {practiceUnavailableReason}
          </p>
        )}
      </div>
    </ReviewJump.Provider>
  );
}
