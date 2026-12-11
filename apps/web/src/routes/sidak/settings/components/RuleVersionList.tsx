import { useEffect, useRef } from "react";
import type { RuleVersion } from "@trainers/types";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ruleVersionStatusLabel } from "../constants";

interface RuleVersionTimelineProps {
  /** Sudah diurutkan dari periode efektif paling awal. */
  versions: RuleVersion[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  getPeriodLabel: (periodId: string) => string;
}

/** Titik garis waktu: draft bergaris putus, berlaku terisi, digantikan netral. */
const MARKER: Record<RuleVersion["status"], string> = {
  draft: "border-dashed border-chart-amber bg-background",
  published: "border-chart-green bg-chart-green",
  superseded: "border-muted-foreground bg-background",
};

/**
 * Riwayat versi sebagai satu garis waktu di atas detail, untuk desktop dan HP.
 * Kiri ke kanan mengikuti periode efektif; bergulir ke samping bila sempit.
 */
export function RuleVersionTimeline({
  versions,
  loading,
  selectedId,
  onSelect,
  getPeriodLabel,
}: RuleVersionTimelineProps) {
  const listRef = useRef<HTMLOListElement>(null);

  // Versi terpilih selalu terlihat di garis waktu tanpa menggulir halaman.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !item) return;
    const left = item.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + item.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = Math.max(0, left - 16);
    }
  }, [selectedId, versions.length]);

  return (
    <nav aria-label="Riwayat versi" className="min-w-0">
      {loading ? (
        <div className="flex gap-4" aria-busy="true">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[52px] w-28" />
          ))}
        </div>
      ) : (
        <ol
          ref={listRef}
          className="grid auto-cols-[minmax(8rem,1fr)] grid-flow-col overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]"
        >
          {versions.map((version) => {
            const selected = version.id === selectedId;
            return (
              <li key={version.id} className="relative min-w-0">
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-[7px] h-0.5 bg-border"
                />
                <button
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(version.id)}
                  className="relative flex min-h-[44px] w-full flex-col items-start rounded-md pt-[22px] pr-3 pb-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-0.5 left-0 size-3 rounded-full border-2",
                      MARKER[version.status],
                    )}
                  />
                  <span
                    className={cn(
                      "text-body font-semibold whitespace-nowrap text-foreground",
                      selected &&
                        "underline decoration-2 underline-offset-4",
                    )}
                  >
                    v{version.version_number} · {ruleVersionStatusLabel(version.status)}
                  </span>
                  <span className="text-caption whitespace-nowrap text-muted-foreground">
                    Mulai {getPeriodLabel(version.effective_period_id)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}
