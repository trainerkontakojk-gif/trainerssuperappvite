import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SIDAK_SCORE_TEXT, type SidakScoreTone } from "../../utils/sidakScoreStatus";

export type SidakStatusTone = SidakScoreTone | "neutral";

const TONE_TEXT: Record<SidakStatusTone, string> = {
  ...SIDAK_SCORE_TEXT,
  neutral: "text-foreground",
};

/**
 * Status SIDAK sebagai titik warna + kata (docs/design.md, "Status"). Titik
 * hanya penguat; artinya selalu terbaca dari katanya.
 */
export function SidakStatusText({
  tone,
  children,
  className,
}: {
  tone: SidakStatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-medium",
        TONE_TEXT[tone],
        className,
      )}
    >
      <span
        aria-hidden="true"
        data-status-dot=""
        className="size-2 shrink-0 rounded-full bg-current forced-colors:bg-[CanvasText]"
      />
      {children}
    </span>
  );
}
