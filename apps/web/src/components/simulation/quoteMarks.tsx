import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Tanda kutipan anotasi Telaah di transkrip, dipakai bersama KETIK dan
 * Telefun. Tanda lain di dalam kutipan (typo, kata pengisi) tetap tampil
 * lewat `renderInner`.
 */

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Posisi kutipan anotasi di teks yang ditampilkan. Huruf besar/kecil dan
 * jumlah spasi diabaikan, sama seperti pencocokan di backend; `null` bila tidak
 * ketemu (catatan tetap tampil di panel hasil).
 */
export function findQuoteRange(
  text: string,
  quote: string,
): { start: number; end: number } | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const match = new RegExp(words.map(escapeRegExp).join("\\s+"), "i").exec(
    text,
  );
  return match
    ? { start: match.index, end: match.index + match[0].length }
    : null;
}

export type QuotePointStatus = "answered" | "partial" | "unanswered";

// Status dibedakan oleh warna dan gaya garis (utuh/putus/titik), tidak hanya
// warna; label status di panel hasil memakai garis yang sama sebagai legenda.
export const pointStatus: Record<
  QuotePointStatus,
  { label: string; line: string; tint: string }
> = {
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
};
/**
 * Keterangan saat poin tidak punya kutipan jawaban. Kutipan AI yang tidak
 * ditemukan di ucapan agen dibuang server, tetapi status poinnya tetap; hanya
 * `unanswered` yang berarti agen belum menjawab.
 */
export function missingAnswerText(
  status: QuotePointStatus,
  unansweredText: string,
): string {
  return status === "unanswered"
    ? unansweredText
    : "Kutipan jawaban agen tidak ditemukan di percakapan ini.";
}

export const statusLine = "underline decoration-2 underline-offset-4";
export const pointLetter = (index: number) => String.fromCharCode(65 + index);

/** Kutipan anotasi yang ditandai di satu baris transkrip. */
export interface QuoteMark {
  quote: string;
  /** Exact UTF-16 offset verified against the original transcript. */
  startOffset?: number;
  label: string;
  className: string;
  /** Label tanda menjadi tombol menuju poinnya di panel hasil. */
  onSelect?: () => void;
  /** Nama tombol untuk pembaca layar, mis. "Lihat pertanyaan konsumen A". */
  selectLabel?: string;
}

/** Kelas tanda untuk kutipan konsumen dengan status jawabannya. */
export function consumerMarkClass(status: QuotePointStatus): string {
  return cn(
    "text-foreground",
    statusLine,
    pointStatus[status].line,
    pointStatus[status].tint,
  );
}

/** Kelas tanda untuk kalimat agen: garis utuh untuk tepat, putus untuk perbaiki. */
export function agentMarkClass(verdict: "good" | "fix"): string {
  return cn(
    "bg-transparent text-inherit",
    statusLine,
    verdict === "fix" ? "decoration-dashed" : "decoration-solid",
  );
}

/** Teks dengan kutipan anotasi bertanda; tanda lain dirender oleh `renderInner`. */
export function withQuoteMarks(
  text: string,
  marks: readonly QuoteMark[],
  renderInner: (text: string) => ReactNode = (value) => value,
): ReactNode {
  const placed = marks
    .flatMap((mark) => {
      const offset = mark.startOffset;
      const range =
        offset === undefined
          ? findQuoteRange(text, mark.quote)
          : Number.isInteger(offset) &&
              offset >= 0 &&
              mark.quote.length > 0 &&
              text.slice(offset, offset + mark.quote.length) === mark.quote
            ? { start: offset, end: offset + mark.quote.length }
            : null;
      return range ? [{ ...range, mark }] : [];
    })
    .sort((a, b) => a.start - b.start);
  if (placed.length === 0) return renderInner(text);

  // Merge intersecting coverage, not findings: every finding keeps its own
  // button at its quote end. Never duplicate text or nest interactive marks.
  const groups: { start: number; end: number; items: typeof placed }[] = [];
  for (const item of placed) {
    const last = groups.at(-1);
    if (last && item.start < last.end) {
      last.end = Math.max(last.end, item.end);
      last.items.push(item);
    } else groups.push({ start: item.start, end: item.end, items: [item] });
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const group of groups) {
    if (group.start > cursor)
      parts.push(
        <span key={`t${cursor}`}>
          {renderInner(text.slice(cursor, group.start))}
        </span>,
      );
    const boundaries = [
      ...new Set(group.items.flatMap(({ start, end }) => [start, end])),
    ].sort((a, b) => a - b);
    const content: ReactNode[] = [];
    for (let i = 1; i < boundaries.length; i++) {
      const start = boundaries[i - 1]!;
      const end = boundaries[i]!;
      const active = group.items.filter(
        (item) => item.start <= start && item.end >= end,
      );
      content.push(
        <span
          key={`s${start}`}
          className={cn(...active.map((item) => item.mark.className))}
        >
          {renderInner(text.slice(start, end))}
        </span>,
      );
      group.items
        .filter((item) => item.end === end)
        .forEach(({ mark }, index) => {
          content.push(
            mark.onSelect ? (
              <button
                key={`b${end}-${index}`}
                type="button"
                onClick={mark.onSelect}
                aria-label={mark.selectLabel ?? mark.label}
                className="relative -top-1.5 ml-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded-md border border-border bg-background px-1 align-baseline font-mono text-caption leading-none font-bold text-foreground no-underline transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                {mark.label}
              </button>
            ) : (
              <sup
                key={`b${end}-${index}`}
                className="ml-0.5 font-mono text-caption font-bold"
              >
                {mark.label}
              </sup>
            ),
          );
        });
    }
    parts.push(
      <mark
        key={`m${group.start}`}
        className="bg-transparent px-0.5 text-inherit [box-decoration-break:clone]"
      >
        {content}
      </mark>,
    );
    cursor = group.end;
  }
  if (cursor < text.length) {
    parts.push(
      <span key={`t${cursor}`}>{renderInner(text.slice(cursor))}</span>,
    );
  }
  return parts;
}
