import { useEffect, useRef, type ReactNode } from "react";
import { ReviewDisclosure } from "@/components/simulation/ReviewEvidence";
import { ScoreRow } from "@/components/simulation/ReviewRows";
import type {
  KetikDimensionGuidance,
  KetikSessionHistoryItem,
  KetikSessionReview,
  KetikTypoFinding,
} from "@trainers/types";
import { buildKetikReviewView } from "../utils/reviewView";
import { pointLetter } from "../utils/quoteMarks";
import {
  KETIK_FIX_THRESHOLD,
  scoreVerdict,
  typoSeverityLabel,
} from "../utils/reviewDisplay";
import {
  focusReviewTarget,
  type KetikReviewTarget,
} from "../utils/reviewNavigation";
import { KetikVerificationSummary } from "./KetikReviewVerification";
import {
  AgentNoteItem,
  ConsumerPointItem,
  MainFix,
  NotAvailable,
  QuoteButton,
} from "./KetikReviewAnnotations";

export function ReviewResult({
  session,
  previousScore,
  review,
  typos,
  numbers,
  onShowMessage,
  rerunFailed,
  onRerun,
  rerunsLeft,
  rerunRefusal,
  target,
}: {
  target: KetikReviewTarget | null;
  session: KetikSessionHistoryItem;
  previousScore: number | null;
  review: KetikSessionReview;
  typos: KetikTypoFinding[];
  numbers: Map<string, number>;
  onShowMessage: (messageId: string) => void;
  rerunFailed: boolean;
  /** `null` untuk peran tanpa izin menjalankan telaah. */
  onRerun: (() => void) | null;
  /** 0 = jatah telaah ulang sesi ini sudah dipakai (agent dan leader). */
  rerunsLeft?: number | null;
  /** Alasan dari server saat telaah ulang ditolak. */
  rerunRefusal?: string | null;
}) {
  const rerunUsed = rerunsLeft === 0;
  const {
    finalScore,
    change,
    aspects,
    guidance,
    enriched,
    points,
    caseCore,
    fixes,
    good,
    orderedPoints,
    nextSteps,
  } = buildKetikReviewView(session, review, previousScore);
  const selected = target;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() => {
      const element = root.current?.querySelector<HTMLElement>(
        `[data-review-target="${selected.section}-${selected.key}"]`,
      );
      if (!element) return;
      for (
        let parent = element.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      if (element instanceof HTMLDetailsElement) {
        element.open = true;
        focusReviewTarget(element.querySelector("summary") ?? element);
      } else {
        focusReviewTarget(element);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  const agentNoteProps = ({ note, index }: (typeof fixes)[number]) => ({
    note,
    targetKey: `notes-${index}`,
    highlighted: selected?.section === "notes" && selected.key === index,
    number: index + 1,
    numbers,
    onShowMessage,
  });
  const [mainFix, ...otherFixes] = fixes;

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <div className="flex flex-col">
          <span className="text-label text-muted-foreground">Skor akhir</span>
          <span
            data-testid="ketik-final-score"
            className="font-display text-5xl leading-none font-extrabold tracking-tight text-foreground tabular-nums"
          >
            {finalScore}
          </span>
        </div>
        <p className="flex flex-col pb-0.5 text-label text-fg2">
          <strong className="text-body font-semibold text-foreground">
            {scoreVerdict(finalScore)}
          </strong>
          {change && <span>{change}</span>}
        </p>
      </div>

      {rerunRefusal ? (
        <p role="alert" className="text-label leading-5 text-fg2">
          {rerunRefusal}
        </p>
      ) : onRerun && rerunUsed ? (
        <p className="text-label leading-5 text-muted-foreground">
          Telaah ulang sudah dipakai untuk sesi ini.
        </p>
      ) : null}

      {rerunFailed && (
        <p role="alert" className="text-label leading-5 text-fg2">
          <strong className="font-semibold text-foreground">
            Telaah ulang belum berhasil.
          </strong>{" "}
          Hasil sebelumnya tetap ditampilkan. Coba lagi beberapa saat lagi.
        </p>
      )}

      <ol aria-label="Skor per aspek" className="divide-y divide-border">
        {aspects.map(({ key, label, score }) => {
          const item = guidance.find((entry) => entry.key === key);
          return (
            <ScoreRow
              key={key}
              data-review-target={`scores-${key}`}
              label={label}
              percent={score}
              score={String(score)}
              weak={score < KETIK_FIX_THRESHOLD}
            >
              {item ? (
                <AspectReason
                  item={item}
                  numbers={numbers}
                  onShowMessage={onShowMessage}
                />
              ) : (
                <p className="text-fg2">
                  Alasan skor belum tersedia untuk aspek ini.
                </p>
              )}
            </ScoreRow>
          );
        })}
      </ol>

      <ReviewSection id="fix" title="Perbaiki ini dulu">
        {mainFix ? (
          <ol
            aria-label="Kalimat yang perlu diperbaiki"
            className="divide-y divide-border"
          >
            <MainFix {...agentNoteProps(mainFix)} />
            {otherFixes.map((fix) => (
              <AgentNoteItem key={fix.index} {...agentNoteProps(fix)} />
            ))}
          </ol>
        ) : review.weaknesses.length > 0 ? (
          <PlainList items={review.weaknesses} />
        ) : (
          <Empty>Belum ada temuan perbaikan yang tersedia.</Empty>
        )}
        {mainFix && review.weaknesses.length > 0 && (
          <ReviewDisclosure title="Kekurangan umum menurut AI">
            <PlainList items={review.weaknesses} />
          </ReviewDisclosure>
        )}
        {nextSteps.length > 0 && (
          <ReviewDisclosure title="Langkah latihan berikutnya">
            <PlainList items={nextSteps} />
          </ReviewDisclosure>
        )}
      </ReviewSection>

      <ReviewSection
        id="questions"
        title="Pertanyaan konsumen"
        count={
          points
            ? `${points.filter((point) => point.status === "answered").length} dari ${points.length} terjawab`
            : undefined
        }
      >
        {!points ? (
          <NotAvailable canRerun={onRerun !== null} />
        ) : points.length === 0 ? (
          <Empty>
            AI tidak menemukan pertanyaan konsumen di percakapan ini.
          </Empty>
        ) : (
          <ol
            aria-label="Pertanyaan konsumen"
            className="divide-y divide-border"
          >
            {orderedPoints.map(({ point, index }) => (
              <ConsumerPointItem
                key={index}
                point={point}
                targetKey={`questions-${index}`}
                highlighted={
                  selected?.section === "questions" && selected.key === index
                }
                letter={pointLetter(index)}
                numbers={numbers}
                onShowMessage={onShowMessage}
              />
            ))}
          </ol>
        )}
      </ReviewSection>

      <ReviewSection
        id="typo"
        title="Ejaan"
        count={typos.length > 0 ? `${typos.length} salah ketik` : undefined}
      >
        {typos.length === 0 ? (
          <Empty>Tidak ada salah ketik yang ditemukan.</Empty>
        ) : (
          <ul aria-label="Salah ketik" className="divide-y divide-border">
            {typos.map((typo) => (
              <TypoItem
                key={typo.id}
                typo={typo}
                why={
                  enriched.find(
                    (item) =>
                      item.messageId === typo.messageId &&
                      item.originalWord === typo.originalWord,
                  )?.whyWrong
                }
                number={numbers.get(typo.messageId)}
                onShowMessage={onShowMessage}
              />
            ))}
          </ul>
        )}
      </ReviewSection>

      <ReviewSection id="good" title="Sudah baik">
        {good.length > 0 ? (
          <ol
            aria-label="Respons agen yang sudah baik"
            className="divide-y divide-border"
          >
            {good.map((item) => (
              <AgentNoteItem key={item.index} {...agentNoteProps(item)} />
            ))}
          </ol>
        ) : review.strengths.length > 0 ? (
          <PlainList items={review.strengths} />
        ) : (
          <Empty>
            Belum ada contoh balasan agen yang ditandai sudah tepat.
          </Empty>
        )}
      </ReviewSection>

      {(caseCore || review.aiSummary || review.education?.verification) && (
        <ReviewDisclosure title="Ringkasan dan catatan umum AI">
          {(caseCore || review.aiSummary) && (
            <ReviewSection id="summary" title="Ringkasan">
              {caseCore && (
                <div>
                  <h4 className="text-label font-semibold">Inti kasus</h4>
                  <p className="max-w-[65ch] text-body text-fg2">{caseCore}</p>
                </div>
              )}
              {review.aiSummary && (
                <p className="max-w-[65ch] text-body text-fg2">
                  {review.aiSummary}
                </p>
              )}
            </ReviewSection>
          )}
          {review.education?.verification && (
            <KetikVerificationSummary
              verification={review.education.verification}
              numbers={numbers}
              onShowMessage={onShowMessage}
            />
          )}
        </ReviewDisclosure>
      )}
    </div>
  );
}

/** Satu salah ketik; ditekan untuk menuju pesannya di percakapan. */
function TypoItem({
  typo,
  why,
  number,
  onShowMessage,
}: {
  typo: KetikTypoFinding;
  why?: string;
  number: number | undefined;
  onShowMessage: (messageId: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onShowMessage(typo.messageId)}
        disabled={number === undefined}
        className="grid min-h-[44px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md py-2 text-left text-label hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
      >
        <span className="leading-5 text-foreground">
          <span className="line-through decoration-muted-foreground">
            {typo.originalWord}
          </span>{" "}
          → <strong className="font-semibold">{typo.correctedWord}</strong>
          {why && (
            <span className="block text-caption text-muted-foreground">
              {why}
            </span>
          )}
        </span>
        <span className="text-caption text-fg2">
          {number !== undefined ? `Pesan ${number}` : "Pesan tidak ditemukan"} ·{" "}
          {typoSeverityLabel(typo.severity)}
        </span>
      </button>
    </li>
  );
}

function AspectReason({
  item,
  numbers,
  onShowMessage,
}: {
  item: KetikDimensionGuidance;
  numbers: Map<string, number>;
  onShowMessage: (messageId: string) => void;
}) {
  const verified =
    item.source === "transcript" && (item.evidence?.length ?? 0) > 0;
  return (
    <>
      {verified ? (
        <>
          <p className="text-fg2">{item.diagnosis}</p>
          {item.evidence?.map((evidence, index) => (
            <QuoteButton
              key={index}
              prefix="Pesan"
              messageId={evidence.messageId}
              quote={evidence.quote}
              numbers={numbers}
              onShowMessage={onShowMessage}
            />
          ))}
        </>
      ) : (
        <p className="text-fg2">
          Alasan skor berdasarkan percakapan belum tersedia untuk aspek ini.
          Panduan umum di bawah bukan penjelasan spesifik atas nilai{" "}
          {item.score}.
        </p>
      )}
      <p className="text-foreground">
        <span className="font-semibold">
          {verified ? "Langkah berikutnya: " : "Panduan umum: "}
        </span>
        {item.howToFix}
      </p>
      {item.exampleRewrite && (
        <p className="rounded-lg bg-muted px-3 py-2 text-foreground">
          <span className="font-semibold">
            {verified ? "Contoh lebih baik: " : "Contoh latihan: "}
          </span>
          {item.exampleRewrite}
        </p>
      )}
    </>
  );
}

function ReviewSection({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={`ketik-review-${id}`}
      aria-labelledby={`ketik-review-${id}-title`}
      className="mt-4 flex shrink-0 flex-col gap-2 border-t border-border pt-5"
    >
      <h3
        id={`ketik-review-${id}-title`}
        className="flex flex-wrap items-baseline justify-between gap-2 font-display text-h3 font-bold text-foreground"
      >
        {title}
        {count && (
          <span className="text-label font-normal text-fg2">{count}</span>
        )}
      </h3>
      {children}
    </section>
  );
}

function PlainList({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-label leading-6 text-fg2 marker:text-muted-foreground">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-label text-muted-foreground">{children}</p>;
}
