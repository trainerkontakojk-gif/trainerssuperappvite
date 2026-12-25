import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "../../ui/button";

/**
 * Bagian yang dipakai bersama oleh landing simulasi (KETIK, Telefun). Isi
 * per modul (contoh, aspek, kolom tabel) tetap di modulnya.
 */

export const landingHeadingClass =
  "font-display text-xl leading-7 font-bold tracking-tight text-foreground";

/** Hover hanya untuk pointer presisi; layar sentuh tidak menyisakan sorotan. */
export const landingRowHoverClass =
  "transition-colors pointer-fine:hover:bg-muted/60";

/**
 * Umpan balik tekan: tombol mengecil sedikit dan tidak ikut turun 1px seperti
 * `Button` dasar. Gerak skala hanya bila pengguna tidak meminta reduced motion.
 */
export const landingPressClass =
  "transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:not-aria-[haspopup]:translate-y-0 motion-safe:active:scale-[0.97]";

/** Menu modul di header aplikasi (laptop); di HP memakai `mobileToolClass`. */
export const landingNavButtonClass =
  "min-h-[44px] min-w-[44px] shrink-0 gap-2 px-3 text-label text-fg2 hover:text-foreground";
/** Bar skor yang tumbuh dari kiri; transisi hanya tanpa reduced motion. */
export const landingBarTransitionClass =
  "origin-left motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]";

/** Bingkai "Contoh telaah"; di landing HP (`plain`) tanpa bingkai. */
export const samplePreviewClass = (plain: boolean) =>
  plain
    ? "w-full text-left"
    : "w-full overflow-hidden rounded-xl border border-border bg-surface-sunken px-5 pt-5 text-left";

export const samplePanelClass = (plain: boolean) =>
  cn(
    "flex min-w-0 flex-col @container focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
    plain &&
      "overflow-hidden rounded-xl border border-border bg-surface-elevated",
  );

/** Panah baris yang bergeser sedikit saat baris di-hover. */
export const landingChevronClass =
  "size-4 text-fg3 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:group-hover:translate-x-0.5";

export function LandingLoadProblem({
  onRetry,
  message = "Riwayat belum bisa dimuat.",
}: {
  onRetry: () => void;
  message?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-label text-foreground"
    >
      {message}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="min-h-[44px]"
      >
        Coba lagi
      </Button>
    </div>
  );
}

export function LandingMuted({ children }: { children: ReactNode }) {
  return <p className="py-3 text-label text-fg2">{children}</p>;
}

export type ResultFilterValue = "all" | "fix";

const FILTER_OPTIONS = [
  ["all", "Semua"],
  ["fix", "Perbaiki dulu"],
] as const;

/** Saring "Semua / Perbaiki dulu" di atas tabel hasil telaah. */
export function ResultFilter({
  value,
  onChange,
  fullWidth = false,
}: {
  value: ResultFilterValue;
  onChange: (value: ResultFilterValue) => void;
  /** Selebar layar di HP, tiap pilihan sama lebar. */
  fullWidth?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Saring hasil"
      className={cn(
        "rounded-lg p-[3px]",
        fullWidth ? "flex bg-border" : "inline-flex border border-border",
      )}
    >
      {FILTER_OPTIONS.map(([option, label]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "min-h-[44px] rounded-md px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
            fullWidth && "flex-1 text-label",
            value === option
              ? cn(
                  "text-foreground",
                  fullWidth ? "bg-surface-elevated" : "bg-surface",
                )
              : "text-fg2 pointer-fine:hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Pembungkus tabel hasil yang bisa meluber ke samping: bisa difokus dan
 * digeser dengan keyboard, dengan nama sendiri untuk pembaca layar.
 */
export function ResultsTableScroller({ children }: { children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label="Tabel hasil telaah"
      tabIndex={0}
      className="@container overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
    </div>
  );
}
