import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import { ApplicantDocuments } from "./ApplicantDocuments";
import {
  NEW_ATTEMPT,
  attemptReducer,
  reviewAttempt,
  type AttemptEvent,
  type AttemptReview,
  type SubmittedAttempt,
} from "./attempt";
import type { DataField, DukcapilRow, VerificationCase } from "./cases";
import {
  cardClass,
  cellClass,
  greenButtonClass,
  headRowClass,
  plainButtonClass,
  redButtonClass,
  sectionTitleClass,
  stripedClass,
  tableClass,
} from "./idebkuStyles";
import { TableFooter } from "./IdebkuShell";
import { RejectionForm } from "./RejectionForm";

const dataTableClass = cn(tableClass, stripedClass, "table-fixed");
const rowHeadClass = cn(cellClass, "font-normal");

function DataTable({ fields }: { fields: readonly DataField[] }) {
  return (
    <table aria-label="Data Diri" className={dataTableClass}>
      <tbody>
        {fields.map(({ label, value }) => (
          <tr key={label}>
            <th scope="row" className={rowHeadClass}>
              {label}
            </th>
            <td className={cn(cellClass, "wrap-anywhere")}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DukcapilTable({
  rows,
  checked,
}: {
  rows: readonly DukcapilRow[];
  checked: boolean;
}) {
  const withValue = rows.some((row) => row.value);
  return (
    <table
      aria-label="Verifikasi Dukcapil"
      aria-live="polite"
      className={dataTableClass}
    >
      <thead>
        <tr className={headRowClass}>
          <th scope="col" className={rowHeadClass}>
            Parameter
          </th>
          {withValue && (
            <th scope="col" className={rowHeadClass}>
              Isi
            </th>
          )}
          <th scope="col" className={rowHeadClass}>
            Hasil Verifikasi Dukcapil
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.parameter}>
            <th scope="row" className={rowHeadClass}>
              {row.parameter}
            </th>
            {withValue && (
              <td className={cn(cellClass, "wrap-anywhere")}>
                {checked && row.value}
              </td>
            )}
            <td className={cellClass}>{checked && row.result}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2">
      <h2 className={sectionTitleClass}>{title}</h2>
      {children}
    </section>
  );
}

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
            onClick={onDiscuss}
            className={plainButtonClass}
          >
            Bahas jawaban
          </button>
        )}
      </div>
    </section>
  );
}

function Discussion({
  review,
  explanation,
}: {
  review: AttemptReview;
  explanation: string;
}) {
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
      <p className="max-w-[72ch] text-body text-pretty">{explanation}</p>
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
  applicant,
  rejecting,
  onConfirm,
  onCancel,
}: {
  applicant: string;
  rejecting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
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
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} className={plainButtonClass}>
            Batal
          </button>
          <button
            type="button"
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
  item,
  submitted,
  onBack,
  onSubmitted,
}: {
  item: VerificationCase;
  /** Jawaban yang sudah dikirim sebelumnya di sesi ini. */
  submitted?: SubmittedAttempt;
  onBack: () => void;
  onSubmitted: (attempt: SubmittedAttempt) => void;
}) {
  const [attempt, dispatch] = useReducer(
    attemptReducer,
    submitted ?? NEW_ATTEMPT,
  );
  // Dinilai sekali saat dibuka: jawaban yang baru dikirim belum bisa dibahas.
  const [reopened] = useState(submitted !== undefined);
  const rejecting =
    attempt.status === "rejecting" || attempt.status === "confirming-rejection";
  const confirmDecision = () => {
    const event: AttemptEvent = { type: "confirm" };
    const next = attemptReducer(attempt, event);
    dispatch(event);
    if (next.status === "submitted") onSubmitted(next);
  };

  return (
    <div className={cn(cardClass, "flex flex-col gap-8")}>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        <Section title="Data Diri">
          <DataTable fields={item.fields} />
        </Section>
        {item.dukcapil && (
          <Section title="Verifikasi Dukcapil">
            <div>
              <DukcapilTable
                rows={item.dukcapil}
                checked={attempt.dukcapilChecked}
              />
              <TableFooter total={item.dukcapil.length} />
            </div>
            <button
              type="button"
              disabled={
                attempt.dukcapilChecked ||
                attempt.status === "submitted" ||
                attempt.status === "discussing"
              }
              onClick={() => dispatch({ type: "check-dukcapil" })}
              className={cn(greenButtonClass, "mt-5 sm:w-44")}
            >
              Verifikasi Dukcapil
            </button>
          </Section>
        )}
      </div>

      <ApplicantDocuments photos={item.photos} files={item.files} />

      <div className="border-t-[3px] border-(--idebku-rule) pt-3">
        {attempt.status === "submitted" || attempt.status === "discussing" ? (
          <>
            <SubmittedDecision
              attempt={attempt}
              onDiscuss={
                reopened && attempt.status === "submitted"
                  ? () => dispatch({ type: "open-discussion" })
                  : undefined
              }
              onBack={onBack}
            />
            {attempt.status === "discussing" && (
              <Discussion
                review={reviewAttempt(attempt, item)}
                explanation={item.answer.explanation}
              />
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
        attempt.status === "confirming-rejection") && (
        <ConfirmDecision
          applicant={item.name}
          rejecting={rejecting}
          onConfirm={confirmDecision}
          onCancel={() => dispatch({ type: "cancel-confirmation" })}
        />
      )}
    </div>
  );
}
