import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Baris ringkas panel Telaah, dipakai bersama KETIK dan Telefun. */

interface RowTarget {
  id?: string;
  "data-review-target"?: string;
}

/** Skor satu aspek dengan bar sejajar; alasannya terbuka saat ditekan. */
export function ScoreRow({
  label,
  hint,
  percent,
  score,
  weak,
  children,
  ...target
}: RowTarget & {
  label: string;
  hint?: string | null;
  /** 0-100; `null` bila aspek tidak dinilai. */
  percent: number | null;
  score: string;
  weak: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <details {...target} className="group/aspect">
        <summary className="grid min-h-[52px] cursor-pointer list-none grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.25rem_1rem] items-center gap-x-3 rounded-md py-1.5 text-label hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_2.25rem_1rem] [&::-webkit-details-marker]:hidden">
          <span className="font-medium text-foreground">
            {label}
            {(weak || hint) && (
              <span className="block text-caption font-normal text-muted-foreground">
                {weak ? "Perlu perbaikan" : hint}
              </span>
            )}
          </span>
          <span
            aria-hidden="true"
            className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
          >
            {percent !== null && (
              <span
                className={cn(
                  "block h-full rounded-full",
                  weak ? "bg-chart-orange" : "bg-fg2",
                )}
                style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
              />
            )}
          </span>
          <span className="text-right text-body font-bold text-foreground tabular-nums">
            {score}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 text-muted-foreground motion-safe:transition-transform group-open/aspect:rotate-90"
          />
        </summary>
        <div className="flex max-w-[65ch] flex-col gap-2 pt-1 pb-4 text-label leading-6">
          {children}
        </div>
      </details>
    </li>
  );
}

/** Satu baris ringkas; rinciannya terbuka di bawahnya saat ditekan. */
export function ReviewRow({
  marker,
  title,
  status,
  highlighted,
  children,
  ...target
}: RowTarget & {
  marker: string;
  title: ReactNode;
  status?: ReactNode;
  highlighted?: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <details
        {...target}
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
