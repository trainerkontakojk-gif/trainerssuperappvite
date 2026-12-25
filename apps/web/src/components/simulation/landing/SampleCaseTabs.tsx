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

/** Chip HP: isi gelap saat terpilih, dan garis bawah di mode forced-colors. */
const chipClass =
  "min-h-[44px] flex-none rounded-lg border border-border bg-surface-elevated px-3.5 text-body font-medium whitespace-nowrap text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-ring aria-selected:border-foreground aria-selected:bg-foreground aria-selected:text-background aria-selected:focus-visible:outline-background forced-colors:aria-selected:underline";

/**
 * Daftar contoh. Di laptop tab terpilih ditandai garis 2px di `::after` dari
 * `aria-selected`, sehingga tidak bergantung pada warna dan tetap terlihat di
 * mode forced-colors.
 */
export function SampleCaseTabs({ label, cases, tabs }: SampleCaseTabsProps) {
  const { selected, select, onKeyDown, tabRefs, tabId, plain } = tabs;
  return (
    <div
      className={cn("min-w-0", !plain && "border-r border-border bg-surface")}
    >
      {!plain && (
        <div className="flex h-[44px] items-center justify-between border-b border-border px-3.5 text-caption font-semibold text-fg2">
          <span>Contoh telaah</span>
          <span className="font-medium text-fg3">{cases.length}</span>
        </div>
      )}
      <div
        role="tablist"
        aria-label={label}
        aria-orientation={plain ? "horizontal" : "vertical"}
        className={
          plain
            ? "-mx-4 flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none]"
            : undefined
        }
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
              className={
                plain
                  ? chipClass
                  : cn(
                      "relative grid min-h-[44px] w-full grid-cols-[minmax(0,1fr)] gap-0.5 border-b border-border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                      "aria-selected:after:absolute aria-selected:after:inset-y-0 aria-selected:after:start-0 aria-selected:after:border-s-2 aria-selected:after:border-foreground aria-selected:after:content-['']",
                      isActive
                        ? "bg-background"
                        : "pointer-fine:hover:bg-background/60",
                    )
              }
            >
              {plain ? (
                item.title
              ) : (
                <>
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
                  <span className="truncate text-caption text-fg3">
                    {item.meta}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
