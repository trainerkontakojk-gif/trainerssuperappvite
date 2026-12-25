import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { useSampleCaseTabs } from "./useSampleCaseTabs";

export interface SampleCaseTab {
  id: string;
  title: string;
  meta: string;
  score: ReactNode;
  /** Kelas warna skor, mis. `text-warning` di bawah ambang. */
  scoreClassName: string;
}

interface SampleCaseTabsProps {
  /** Nama tablist untuk pembaca layar, mis. "Contoh panggilan". */
  label: string;
  cases: readonly SampleCaseTab[];
  tabs: ReturnType<typeof useSampleCaseTabs>;
}

/**
 * Kolom daftar contoh. Tab terpilih ditandai garis 2px di `::after`
 * (sisi awal saat vertikal, bawah di ponsel) dari `aria-selected`, sehingga
 * tidak bergantung pada warna dan tetap terlihat di mode forced-colors.
 */
export function SampleCaseTabs({ label, cases, tabs }: SampleCaseTabsProps) {
  const { selected, select, onKeyDown, tabRefs, tabId, vertical } = tabs;
  return (
    <div className="min-w-0 border-b border-border bg-surface sm:border-r sm:border-b-0">
      <div className="hidden h-[44px] items-center justify-between border-b border-border px-3.5 text-caption font-semibold text-fg2 sm:flex">
        <span>Contoh telaah</span>
        <span className="font-medium text-fg3">{cases.length}</span>
      </div>
      <div
        role="tablist"
        aria-label={label}
        aria-orientation={vertical ? "vertical" : "horizontal"}
        className="flex overflow-x-auto [scrollbar-width:thin] sm:block sm:overflow-visible"
      >
        {cases.map((item, index) => {
          const isActive = index === selected;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={tabId(index)}
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={onKeyDown}
              className={cn(
                "relative grid min-h-[44px] w-56 flex-none grid-cols-[minmax(0,1fr)] gap-0.5 border-r border-border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:w-full sm:border-r-0 sm:border-b",
                "aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:border-b-2 aria-selected:after:border-foreground aria-selected:after:content-['']",
                "sm:aria-selected:after:inset-x-auto sm:aria-selected:after:inset-y-0 sm:aria-selected:after:start-0 sm:aria-selected:after:border-b-0 sm:aria-selected:after:border-s-2",
                isActive
                  ? "bg-background"
                  : "pointer-fine:hover:bg-background/60",
              )}
            >
              <span className="flex justify-between gap-2">
                <span
                  className={cn(
                    "min-w-0 truncate text-label font-semibold",
                    isActive ? "text-foreground" : "text-fg2",
                  )}
                >
                  {item.title}
                </span>
                <span
                  className={cn(
                    "text-label font-semibold tabular-nums",
                    item.scoreClassName,
                  )}
                >
                  {item.score}
                </span>
              </span>
              <span className="truncate text-caption text-fg3">{item.meta}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
