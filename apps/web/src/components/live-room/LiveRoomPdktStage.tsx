import { useEffect, useRef, useState } from "react";
import type { LiveRoomParticipant, LiveRoomPdkt } from "@trainers/types";
import { cn } from "@/lib/utils";
import {
  emailParagraphs,
  PDKT_NO_SUBJECT,
} from "@/routes/pdkt/utils/emailDisplay";
import { EmailAttachments } from "@/routes/pdkt/components/EmailAttachments";
import { Button } from "@/components/ui/button";
import { useFollowBottom } from "./useFollowBottom";

export const PDKT_STEP_LABELS: Record<LiveRoomPdkt["step"], string> = {
  membaca: "Membaca email",
  memikirkan: "Memikirkan jawaban",
  menulis: "Sedang menulis",
  jeda: "Berhenti menulis",
  "membaca-ulang": "Membaca ulang email",
  memeriksa: "Memeriksa balasan sebelum dikirim",
  terkirim: "Balasan terkirim",
  pergi: "Layar peserta sedang tidak aktif",
};

/** Shown while the participant reads or thinks, so the audience joins in. */
const QUESTIONS = [
  "Apa masalah utama konsumen ini?",
  "Informasi apa yang belum disebutkan konsumen?",
  "Bagaimana kalimat pembuka yang tepat?",
  "Apa yang paling membuat konsumen ini kesal?",
  "Apa yang harus dijawab lebih dulu?",
  "Apa yang tidak boleh kita janjikan?",
];
const QUESTION_MS = 30_000;
/** A viewer who scrolled the email keeps their place this long. */
const OWN_READING_MS = 15_000;
const ASKING: readonly LiveRoomPdkt["step"][] = [
  "membaca",
  "memikirkan",
  "jeda",
  "membaca-ulang",
];

const pad = (value: number) => String(value).padStart(2, "0");

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function ConsumerEmail({
  email,
  section,
  owner,
  large,
  stacked,
}: {
  email: LiveRoomPdkt["email"];
  /** The paragraph the participant has on screen, from 1. */
  section: number | null;
  /** Named only when two participants answer different emails. */
  owner: string | null;
  large: boolean;
  /** Part of a scrolling stack: scrolling past the end moves the stack. */
  stacked: boolean;
}) {
  const article = useRef<HTMLElement>(null);
  const touchedAt = useRef(0);
  const touched = () => {
    touchedAt.current = Date.now();
  };
  // Follow the participant, but never pull the page from someone reading it.
  useEffect(() => {
    if (section === null || Date.now() - touchedAt.current < OWN_READING_MS)
      return;
    const box = article.current;
    const part = box?.querySelector('[aria-current="true"]');
    if (!box || !part) return;
    const offset =
      part.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTo({
      top: box.scrollTop + offset - box.clientHeight / 3,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [section]);

  return (
    <article
      ref={article}
      onWheel={touched}
      onTouchMove={touched}
      onPointerDown={touched}
      onKeyDown={touched}
      aria-label="Email konsumen"
      tabIndex={0}
      className={cn(
        "flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain rounded-xl border border-border bg-card px-4 py-4 sm:px-6 sm:py-5",
        stacked && "max-lg:overscroll-auto",
      )}
    >
      <header className="flex flex-col gap-0.5">
        <span className="text-label font-semibold text-module-pdkt">
          {owner ? `Email konsumen untuk ${owner}` : "Email konsumen"}
        </span>
        <h2 className="font-display text-h2 font-bold tracking-tight text-balance">
          {email.subject || PDKT_NO_SUBJECT}
        </h2>
        <span className="text-label text-fg2">Dari {email.senderName}</span>
      </header>
      <div
        className={cn(
          "flex flex-col gap-2 text-body leading-relaxed",
          large && "[zoom:1.25]",
        )}
      >
        {emailParagraphs(email.body).map((paragraph, index) => (
          <p
            key={index}
            aria-current={section === index + 1 ? "true" : undefined}
            className={cn(
              "-mx-2.5 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap",
              section === index + 1 && "bg-module-pdkt/10",
            )}
          >
            {paragraph}
          </p>
        ))}
      </div>
      <EmailAttachments attachments={email.attachments} size="compact" />
    </article>
  );
}

/** Mounted once there is text, so following starts with a real element. */
function Draft({
  name,
  text,
  large,
  stacked,
}: {
  name: string;
  text: string;
  large: boolean;
  stacked: boolean;
}) {
  const { scroller, content, atBottom, onScroll, follow } =
    useFollowBottom(text);
  return (
    <>
      <div
        ref={scroller}
        role="log"
        aria-label={`Balasan ${name}`}
        // A reader would announce every keystroke otherwise.
        aria-live="off"
        tabIndex={0}
        onScroll={onScroll}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6",
          stacked && "max-lg:overscroll-auto",
        )}
      >
        <div
          ref={content}
          className={cn(
            "text-body leading-relaxed break-words whitespace-pre-wrap",
            large && "[zoom:1.25]",
          )}
        >
          {text}
        </div>
      </div>
      {!atBottom && (
        <div className="flex justify-center border-t border-border p-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-4"
            onClick={follow}
          >
            Ke tulisan terbaru
          </Button>
        </div>
      )}
    </>
  );
}

function Reply({
  participant: { name, pdkt },
  clockOffset,
  large,
  stacked,
}: {
  participant: LiveRoomParticipant;
  clockOffset: number;
  large: boolean;
  stacked: boolean;
}) {
  const now = useNow() - clockOffset;
  const text = pdkt?.text ?? "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const sections = pdkt ? emailParagraphs(pdkt.email.body).length : 0;
  const label = pdkt
    ? PDKT_STEP_LABELS[pdkt.step]
    : `${name} belum membuka email`;
  const seconds = pdkt?.since
    ? Math.max(0, Math.floor((now - Date.parse(pdkt.since)) / 1_000))
    : null;
  const detail = [
    pdkt?.section ? `Bagian ${pdkt.section} dari ${sections}` : "",
    seconds === null
      ? ""
      : `sudah ${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`,
  ]
    .filter(Boolean)
    .join(", ");
  const question =
    pdkt && ASKING.includes(pdkt.step)
      ? QUESTIONS[Math.floor(now / QUESTION_MS) % QUESTIONS.length]
      : null;

  return (
    <section
      aria-label={name}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
    >
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate font-display text-h3 font-bold">
          {name}
        </h2>
        <span className="text-label text-fg2 tabular-nums">{words} kata</span>
      </header>
      {text ? (
        <Draft name={name} text={text} large={large} stacked={stacked} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 p-4 text-center">
          <p
            className={cn(
              "font-display font-bold tracking-tight",
              large ? "text-h1" : "text-h2",
            )}
          >
            {label}
          </p>
          {detail && (
            <p className="text-body text-fg2 tabular-nums">{detail}</p>
          )}
        </div>
      )}
      {question && (
        <div className="mx-4 mb-4 flex flex-col gap-0.5 rounded-lg bg-muted px-4 py-3">
          <span className="text-label text-fg2">Pertanyaan untuk penonton</span>
          <strong
            className={cn("font-semibold", large ? "text-h2" : "text-h3")}
          >
            {question}
          </strong>
        </div>
      )}
      {text && (
        <p className="border-t border-border px-4 py-3 text-body text-fg2 tabular-nums">
          {[label, detail && detail[0].toLowerCase() + detail.slice(1)]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
    </section>
  );
}

const sameEmail = (a: LiveRoomPdkt["email"], b: LiveRoomPdkt["email"]) =>
  a.subject === b.subject && a.body === b.body;

/** The consumer's email once, beside the reply of each participant on screen. */
export function LiveRoomPdktStage({
  participants,
  clockOffset,
  large = false,
  className,
}: {
  participants: LiveRoomParticipant[];
  clockOffset: number;
  large?: boolean;
  className?: string;
}) {
  const reading = participants.filter((person) => person.pdkt);
  const emails = reading.filter(
    (person, index) =>
      reading.findIndex((other) =>
        sameEmail(other.pdkt!.email, person.pdkt!.email),
      ) === index,
  );
  const columns = emails.length + participants.length;
  // Below lg the panels sit under each other; three no longer fit one screen.
  const stacked = columns > 2;
  return (
    <div
      className={cn(
        "grid min-h-0 min-w-0 flex-1 auto-rows-fr gap-3 sm:gap-4",
        columns === 2 && "lg:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
        columns === 4 && "lg:grid-cols-2",
        stacked &&
          "max-lg:auto-rows-[minmax(340px,1fr)] max-lg:overflow-y-auto",
        className,
      )}
    >
      {emails.map((person) => (
        <ConsumerEmail
          key={person.id}
          email={person.pdkt!.email}
          // Two readers of one email are on different paragraphs.
          section={
            emails.length === reading.length ? person.pdkt!.section : null
          }
          owner={emails.length > 1 ? person.name : null}
          large={large}
          stacked={stacked}
        />
      ))}
      {participants.map((participant) => (
        <Reply
          key={participant.id}
          participant={participant}
          clockOffset={clockOffset}
          large={large}
          stacked={stacked}
        />
      ))}
    </div>
  );
}
