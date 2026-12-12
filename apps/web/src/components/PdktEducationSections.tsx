import { useId, useState } from "react";
import {
  ListChecks,
  FileEdit,
  Copy,
  Check,
  MessageSquareText,
} from "lucide-react";
import type {
  PdktDimensionKey,
  PdktEvaluationEdu,
  PdktReplyAnnotation,
} from "@trainers/types";
import { Button } from "./ui/button";
import { notify } from "../lib/toast";
import { PDKT_DIMENSION_LABELS } from "../lib/pdkt-dimensions";
import {
  placeReplyAnnotations,
  renderHighlights,
} from "../lib/pdkt-reply-marks";

/**
 * Evaluasi Edukatif PDKT — action items (priorityRank dari backend),
 * tips per dimensi, dan contoh balasan yang lebih baik.
 * actionItems deterministik dihasilkan backend saat evaluasi (termasuk
 * backfill); tanpa narasi AI (legacy) hanya item prioritas yang tampil.
 */

export function CopyInlineButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={copied ? "Tersalin" : "Salin"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          notify.error("Teks belum bisa disalin. Pilih teksnya lalu salin manual.");
        }
      }}
      className="min-h-[44px] gap-1 rounded-md px-2.5 text-caption font-medium"
    >
      {copied ? (
        <Check className="w-3 h-3 text-chart-green" />
      ) : (
        <Copy className="w-3 h-3" />
      )}
      {copied ? "Tersalin" : "Salin"}
    </Button>
  );
}

export function PdktActionItemsCard({
  edu,
}: {
  edu: PdktEvaluationEdu | null | undefined;
}) {
  const items = edu?.actionItems ?? [];
  if (items.length === 0) return null;

  const ranked = [...items].sort((a, b) => a.priorityRank - b.priorityRank);

  return (
    <div className="p-4 rounded-xl border border-warning/25 bg-warning/5">
      <h4 className="flex items-center gap-2 text-caption font-bold text-[var(--fg)] mb-3">
        <ListChecks className="w-4 h-4 text-warning" />
        Action Items Prioritas
      </h4>
      <ol className="space-y-2">
        {ranked.map((item) => (
          <li
            key={`${item.priorityRank}-${item.dimension}`}
            className="flex gap-2.5 items-start"
          >
            <span className="mt-0.5 w-5 h-5 shrink-0 rounded-md bg-amber-500 text-white flex items-center justify-center text-caption font-black">
              {item.priorityRank}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-caption text-[var(--fg)] leading-relaxed font-medium">
                {item.text}
              </p>
              {item.example && (
                <blockquote className="mt-1 rounded-md border border-success/30 bg-success/5 py-1 pl-2 text-caption italic text-[var(--fg2)]">
                  {item.example}
                </blockquote>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function PdktSuggestedRewriteCard({
  edu,
}: {
  edu: PdktEvaluationEdu | null | undefined;
}) {
  const rewrite = edu?.suggestedRewrite;
  // Legacy history without suggestedRewrite: hide the card entirely.
  if (!rewrite?.body) return null;

  return (
    <div className="p-4 rounded-xl border border-success/25 bg-success/5">
      <h4 className="flex items-center gap-2 text-caption font-bold text-[var(--fg)] mb-3">
        <FileEdit className="w-4 h-4 text-success" />
        Contoh Balasan yang Lebih Baik
      </h4>
      {rewrite.subject && (
        <p className="text-caption font-bold text-[var(--fg)] mb-1.5">
          Subjek: {rewrite.subject}
        </p>
      )}
      <p className="text-caption text-[var(--fg)] leading-relaxed whitespace-pre-line">
        {renderHighlights(
          rewrite.body,
          rewrite.highlights,
          "bg-success/20 text-success rounded px-0.5",
        )}
      </p>
      <div className="mt-3">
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
  );
}

/** Inline tip rendered below a breakdown row when value < 75. */
export function PdktDimensionTip({
  dimension,
  value,
  edu,
}: {
  dimension: PdktDimensionKey;
  value: number;
  edu: PdktEvaluationEdu | null | undefined;
}) {
  const tip = edu?.dimensionTips?.[dimension];
  if (value >= 75 || !tip) return null;
  return (
    <p className="mt-1.5 text-caption leading-snug text-warning font-medium border-t border-warning/20 pt-1.5 text-left">
      💡 {tip}
    </p>
  );
}

/**
 * Balasan agent dengan kalimat yang dikomentari AI ditandai dan diberi nomor.
 * Posisi tanda dihitung backend; catatan tanpa posisi tetap tampil di daftar.
 */
export function PdktReplyAnnotationsCard({
  annotations,
  replyBody,
  title = "Catatan di balasan Anda",
}: {
  annotations: PdktReplyAnnotation[] | null | undefined;
  replyBody: string | null | undefined;
  /** Peserta melihat "Anda"; panel review trainer memakai "agent". */
  title?: string;
}) {
  const titleId = useId();
  const body = replyBody ?? "";
  if (!annotations?.length || !body) return null;

  const { notes: ordered, segments } = placeReplyAnnotations(
    annotations,
    body,
    (text, number) => (
      <mark
        key={number}
        className="rounded-sm border-b-2 border-warning bg-warning/15 px-0.5 text-[var(--fg)]"
      >
        {text}
        <sup className="ml-0.5 text-caption font-bold">{number}</sup>
      </mark>
    ),
  );

  return (
    <section
      aria-labelledby={titleId}
      className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg)]"
    >
      <h4
        id={titleId}
        className="flex items-center gap-2 text-caption font-bold text-[var(--fg)] mb-3"
      >
        <MessageSquareText className="w-4 h-4 text-warning" aria-hidden="true" />
        {title}
      </h4>
      <p className="whitespace-pre-wrap text-caption leading-relaxed text-[var(--fg2)] font-medium">
        {segments}
      </p>
      <ol className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
        {ordered.map((annotation) => {
          const isMarked = annotation.marked;
          return (
            <li key={annotation.number} className="flex gap-2.5 text-caption">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning/15 text-caption font-bold text-[var(--fg)]">
                {annotation.number}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold text-[var(--fg)]">
                  {annotation.note}
                </span>
                {annotation.example && (
                  <span className="text-caption text-foreground">
                    Contoh: “{annotation.example}”
                  </span>
                )}
                <span className="text-[var(--fg3)] font-medium">
                  {annotation.kind === "transition"
                    ? "Kalimat penghubung"
                    : (PDKT_DIMENSION_LABELS[annotation.dimension] ??
                      annotation.dimension)}
                  {isMarked
                    ? null
                    : ` · Tidak ditandai di balasan: “${annotation.quote}”`}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
