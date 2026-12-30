import { useEffect, useReducer, useRef, useState } from "react";
import type { KlasikApplication, KlasikReview } from "@trainers/types";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import { klasikApi } from "../../../lib/klasik";
import { apiErrorMessage } from "../../../lib/api";
import { ApplicantDocuments } from "./ApplicantDocuments";
import { ApplicationData, Section } from "./ApplicationData";
import {
  NEW_ATTEMPT,
  attemptReducer,
  type AttemptEvent,
  type SubmittedAttempt,
} from "./attempt";
import {
  cardClass,
  greenButtonClass,
  plainButtonClass,
  redButtonClass,
  sectionTitleClass,
} from "./idebkuStyles";
import { RejectionForm } from "./RejectionForm";

/** Keputusan yang dikirim, tanpa tanda tepat atau keliru. */
function SubmittedDecision({
  attempt,
  onDiscuss,
  onBack,
}: {
  attempt: SubmittedAttempt;
  /** Kosong tepat setelah mengirim: kunci dibahas nanti, bukan saat itu. */
  onDiscuss?: () => void;
  onBack: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section aria-label="Keputusan terkirim" className="flex flex-col gap-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className={cn(sectionTitleClass, "outline-none")}
      >
        Keputusan terkirim
      </h2>
      <p className="text-body">
        Keputusan Anda:{" "}
        <strong className="font-semibold">
          {attempt.decision === "approved" ? "Setuju" : "Tolak"}
        </strong>
        . Jawabannya dibahas bersama trainer.
      </p>
      {attempt.decision === "rejected" && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
          {attempt.rejections.map(({ reason, note }) => (
            <li key={reason} className="wrap-anywhere">
              {reason}: {note}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onBack} className={greenButtonClass}>
          Pilih permohonan lain
        </button>
        {onDiscuss && (
          <button
            type="button"
            disabled={attempt.status === "opening-discussion"}
            onClick={onDiscuss}
            className={plainButtonClass}
          >
            Bahas jawaban
          </button>
        )}
      </div>
      {attempt.status === "submitted" && attempt.error && (
        <p role="alert" className="text-body text-(--idebku-red)">
          {attempt.error}
        </p>
      )}
    </section>
  );
}

function Discussion({ review }: { review: KlasikReview }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section
      aria-label="Pembahasan"
      className="mt-8 flex flex-col gap-4 border-t border-border pt-5"
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        className={cn(
          sectionTitleClass,
          "outline-none",
          review.passed ? "text-(--idebku-green)" : "text-(--idebku-red)",
        )}
      >
        {review.passed ? "Tepat" : "Belum tepat"}
      </h2>
      <p className="max-w-[72ch] text-body text-pretty">{review.explanation}</p>
      <ul className="flex flex-col gap-2 text-body">
        {review.points.map(({ ok, text }) => (
          <li key={text} className="flex items-start gap-2">
            {ok ? (
              <Check
                aria-label="Benar"
                className="mt-0.5 size-4 shrink-0 text-(--idebku-green)"
              />
            ) : (
              <X
                aria-label="Keliru"
                className="mt-0.5 size-4 shrink-0 text-(--idebku-red)"
              />
            )}
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConfirmDecision({
  saving,
  error,
  applicant,
  rejecting,
  onConfirm,
  onCancel,
}: {
  saving: boolean;
  error?: string;
  applicant: string;
  rejecting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onCancel()}>
      <DialogContent
        showCloseButton={false}
        className="idebku rounded-[3px] p-5 font-sans"
      >
        <DialogTitle>
          {rejecting ? "Tolak permohonan ini?" : "Setujui permohonan ini?"}
        </DialogTitle>
        <DialogDescription>
          {rejecting
            ? `Permohonan ${applicant} akan ditolak dengan alasan yang sudah ditambahkan.`
            : `Permohonan ${applicant} akan disetujui.`}
        </DialogDescription>
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className={plainButtonClass}
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onConfirm}
            className={rejecting ? redButtonClass : greenButtonClass}
          >
            {rejecting ? "Ya, tolak" : "Ya, setujui"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Detail satu permohonan, mengikuti layar "Verifikasi Layanan Online" iDebKu. */
export function VerificationWorkspace({
  canDiscuss,
  item,
  submitted,
  onBack,
  onSubmitted,
}: {
  item: KlasikApplication;
  /** Kasus paket punya kunci jawaban; Walk-in dibahas langsung. */
  canDiscuss: boolean;
  /** Jawaban yang sudah dikirim sebelumnya di sesi ini. */
  submitted?: SubmittedAttempt;
  onBack: () => void;
  onSubmitted: (attempt: SubmittedAttempt) => Promise<void>;
}) {
  const [attempt, dispatch] = useReducer(
    attemptReducer,
    submitted ?? NEW_ATTEMPT,
  );
  // Dinilai sekali saat dibuka: jawaban yang baru dikirim belum bisa dibahas.
  const [reopened] = useState(submitted !== undefined);
  const rejecting =
    attempt.status === "rejecting" ||
    attempt.status === "confirming-rejection" ||
    (attempt.status === "saving" && attempt.choice === "rejected");
  const confirmDecision = async () => {
    const event: AttemptEvent = { type: "confirm" };
    const next = attemptReducer(attempt, event);
    dispatch(event);
    const saved = attemptReducer(next, { type: "saved" });
    if (saved.status !== "submitted") return;
    try {
      await onSubmitted(saved);
      dispatch({ type: "saved" });
    } catch (error) {
      dispatch({
        type: "save-failed",
        message: apiErrorMessage(
          error,
          "Keputusan belum tersimpan. Coba lagi.",
        ),
      });
    }
  };
  const openDiscussion = async (sent: SubmittedAttempt) => {
    dispatch({ type: "open-discussion" });
    try {
      const review = await klasikApi.review(item.id, {
        version: item.version,
        decision: sent.decision,
        dukcapilChecked: sent.dukcapilChecked,
        reasons:
          sent.decision === "rejected"
            ? sent.rejections.map(({ reason }) => reason)
            : [],
      });
      dispatch({ type: "discussion-opened", review });
    } catch (error) {
      dispatch({
        type: "discussion-failed",
        message: apiErrorMessage(error, "Pembahasan belum bisa dibuka."),
      });
    }
  };

  return (
    <div className={cn(cardClass, "flex flex-col gap-8")}>
      <ApplicationData
        item={item}
        dukcapilChecked={attempt.dukcapilChecked}
        dukcapilAction={
          <button
            type="button"
            disabled={attempt.dukcapilChecked || "decision" in attempt}
            onClick={() => dispatch({ type: "check-dukcapil" })}
            className={cn(greenButtonClass, "mt-5 sm:w-44")}
          >
            Verifikasi Dukcapil
          </button>
        }
      />

      <ApplicantDocuments photos={item.photos} files={item.files} />

      <div className="border-t-[3px] border-(--idebku-rule) pt-3">
        {"decision" in attempt ? (
          <>
            <SubmittedDecision
              attempt={attempt}
              onDiscuss={
                canDiscuss && reopened && attempt.status !== "discussing"
                  ? () => void openDiscussion(attempt)
                  : undefined
              }
              onBack={onBack}
            />
            {attempt.status === "discussing" && (
              <Discussion review={attempt.review} />
            )}
          </>
        ) : (
          <Section title="Hasil Verifikasi">
            {rejecting ? (
              <RejectionForm
                rejections={attempt.rejections}
                onAdd={(entry) => dispatch({ type: "add-rejection", entry })}
                onRemove={(reason) =>
                  dispatch({ type: "remove-rejection", reason })
                }
                onReject={() => dispatch({ type: "reject" })}
                onCancel={() => dispatch({ type: "close-rejection" })}
              />
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-[repeat(3,120px)] sm:gap-5">
                <button
                  type="button"
                  onClick={() => dispatch({ type: "approve" })}
                  className={cn(greenButtonClass, "px-2")}
                >
                  Setuju
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "open-rejection" })}
                  className={cn(redButtonClass, "px-2")}
                >
                  Tolak
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className={cn(redButtonClass, "px-2")}
                >
                  Batal Verifikasi
                </button>
              </div>
            )}
          </Section>
        )}
      </div>
      {(attempt.status === "confirming-approval" ||
        attempt.status === "confirming-rejection" ||
        attempt.status === "saving") && (
        <ConfirmDecision
          saving={attempt.status === "saving"}
          error={"error" in attempt ? attempt.error : undefined}
          applicant={item.name}
          rejecting={rejecting}
          onConfirm={confirmDecision}
          onCancel={() => dispatch({ type: "cancel-confirmation" })}
        />
      )}
    </div>
  );
}
