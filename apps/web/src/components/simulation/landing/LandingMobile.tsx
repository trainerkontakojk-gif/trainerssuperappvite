import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "../../ui/button";
import {
  LandingLoadProblem,
  LandingMuted,
  ResultFilter,
  type ResultFilterValue,
} from "./LandingParts";

/**
 * Bagian landing simulasi di HP (<1024px), dipakai KETIK, Telefun, dan PDKT.
 * Mockup disetujui Fajar 2026-12-25 (plans/markdown/landing-simulasi-hp.md).
 */

export type LandingLoadState = "loading" | "ready" | "error";

const listClass =
  "overflow-hidden rounded-xl border border-border bg-surface-elevated";

/** Tombol alat latihan: ikon di atas namanya, dalam kisi `LandingMobile`. */
export const mobileToolClass =
  "h-auto min-h-[68px] min-w-0 flex-col gap-1.5 rounded-xl border-border bg-surface-elevated px-0.5 py-2 text-caption text-foreground has-data-[icon=inline-start]:pl-0.5 dark:bg-surface-elevated [&_svg]:size-[20px]!";

export function LandingMobile({
  module,
  description,
  lead,
  tools,
  children,
  start,
}: {
  /** Nama modul, mis. "KETIK". */
  module: string;
  /** Fungsi modul; bersama nama modul menjadi `h1` untuk pembaca layar. */
  description: string;
  /** Ringkasan progres, atau penjelasan singkat untuk pengguna baru. */
  lead: ReactNode;
  /** Kosong bila modul belum punya alat; navigasinya tidak dirender. */
  tools?: ReactNode;
  children: ReactNode;
  start: {
    onClick: () => void;
    disabled: boolean;
    label?: string;
    describedBy?: string;
    /** Alasan tombol nonaktif atau sisa jatah, tepat di atas tombol. */
    note?: ReactNode;
  };
}) {
  return (
    <div className="flex min-h-[calc(100dvh-var(--header-height,48px)-var(--tab-bar-h,0px)-env(safe-area-inset-bottom,0px))] flex-col">
      <h1 className="sr-only">
        {module}: {description}
      </h1>
      <div className="flex flex-1 flex-col gap-6 px-4 pt-3 pb-6">
        <div className="text-[17px] leading-[26px] text-pretty text-fg2">
          {lead}
        </div>
        {tools && (
          <nav
            aria-label={`Menu ${module}`}
            className="grid auto-cols-fr grid-flow-col gap-2"
          >
            {tools}
          </nav>
        )}
        {children}
      </div>
      <div className="sticky bottom-0 z-10 flex flex-col gap-2 border-t border-border bg-background px-4 py-2.5 text-center">
        {start.note}
        <Button
          type="button"
          onClick={start.onClick}
          disabled={start.disabled}
          aria-describedby={start.describedBy}
          className="h-[50px] w-full rounded-xl text-h3 font-semibold"
        >
          {start.label ?? "Mulai simulasi"}
        </Button>
      </div>
    </div>
  );
}

export function MobileSection({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h2
          id={titleId}
          className="font-display text-[18px] leading-6 font-bold tracking-[-0.02em] text-foreground"
        >
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export interface MobileRowItem {
  id: string;
  title: string;
  meta: string;
  onOpen: () => void;
  trailing?: ReactNode;
  leading?: ReactNode;
}

/** Daftar baris; seluruh baris satu tombol. */
export function MobileRows({ items }: { items: readonly MobileRowItem[] }) {
  return (
    <ul className={cn(listClass, "divide-y divide-border")}>
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={item.onOpen}
            className="flex min-h-[64px] w-full items-center gap-2.5 py-2.5 pr-2.5 pl-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring active:bg-foreground/5"
          >
            {item.leading}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="line-clamp-2 text-[15px] leading-5 font-semibold text-foreground">
                {item.title}
              </span>
              <span className="truncate text-label text-fg3">{item.meta}</span>
            </span>
            {item.trailing}
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-fg3"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MobileRowStatus({
  warn,
  children,
}: {
  warn: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "max-w-[45%] shrink-0 text-right text-label",
        warn ? "font-semibold text-warning" : "text-fg2",
      )}
    >
      {children}
    </span>
  );
}

export interface MobileResult {
  id: string;
  title: string;
  meta: string;
  score: string;
  /** Kata untuk skor ("Cukup"), supaya arti tidak hanya lewat warna. */
  verdict: string;
  low: boolean;
  onOpen: () => void;
}

export function MobileResults({
  state,
  onRetry,
  results,
  empty,
  emptyFilter,
}: {
  state: LandingLoadState;
  onRetry: () => void;
  results: readonly MobileResult[];
  empty: string;
  /** Kalimat saat "Perbaiki dulu" tidak menemukan sesi. */
  emptyFilter: string;
}) {
  const [filter, setFilter] = useState<ResultFilterValue>("all");
  const visible = filter === "fix" ? results.filter((row) => row.low) : results;
  return (
    <MobileSection title="Hasil telaah terbaru">
      {state === "error" ? (
        <LandingLoadProblem onRetry={onRetry} />
      ) : state === "loading" ? (
        <LandingMuted>Memuat riwayat…</LandingMuted>
      ) : results.length === 0 ? (
        <LandingMuted>{empty}</LandingMuted>
      ) : (
        <>
          <ResultFilter value={filter} onChange={setFilter} fullWidth />
          {visible.length === 0 ? (
            <LandingMuted>{emptyFilter}</LandingMuted>
          ) : (
            <MobileRows
              items={visible.map((row) => ({
                ...row,
                trailing: (
                  <span
                    className={cn(
                      "shrink-0 text-[17px] font-bold tabular-nums",
                      row.low ? "text-warning" : "text-foreground",
                    )}
                  >
                    <span className="sr-only">Skor </span>
                    {row.score}
                    <span className="sr-only">, {row.verdict}</span>
                  </span>
                ),
              }))}
            />
          )}
        </>
      )}
    </MobileSection>
  );
}

export function MobileAspects({
  aspects,
  lowestLabel,
  max,
  sample,
  format = String,
  barClassName,
}: {
  aspects: ReadonlyArray<{ label: string; score: number }>;
  lowestLabel?: string;
  max: number;
  /** Dasar rata-rata, mis. "5 sesi". */
  sample?: string;
  format?: (score: number) => string;
  barClassName: string;
}) {
  if (aspects.length === 0) return null;
  return (
    <MobileSection
      title="Rata-rata per aspek"
      aside={sample && <span className="text-label text-fg3">{sample}</span>}
    >
      <ul
        aria-label="Rata-rata per aspek"
        className={cn(listClass, "flex flex-col gap-3 p-3.5")}
      >
        {aspects.map(({ label, score }) => {
          const lowest = label === lowestLabel;
          const share = Math.max(0, Math.min(max, score)) / max;
          return (
            <li
              key={label}
              className="grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_2rem] items-center gap-2.5 text-body leading-5"
            >
              <span
                className={lowest ? "font-semibold text-warning" : "text-fg2"}
              >
                {label}
                {lowest && <span className="sr-only"> (terendah)</span>}
              </span>
              <span
                aria-hidden="true"
                className="h-1.5 overflow-hidden rounded-full bg-border"
              >
                <span
                  className={cn(
                    "block h-full origin-left",
                    lowest ? "bg-warning" : barClassName,
                  )}
                  style={{ transform: `scaleX(${share})` }}
                />
              </span>
              <span className="text-right font-semibold text-foreground tabular-nums">
                {format(score)}
              </span>
            </li>
          );
        })}
      </ul>
    </MobileSection>
  );
}

/** Baris yang membuka contoh telaah di lembar bawah. */
export function MobileExampleSheet({ children }: { children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger
        className={cn(
          listClass,
          "flex min-h-[52px] w-full shrink-0 cursor-pointer items-center justify-between pr-2.5 pl-3.5 text-left text-[15px] font-medium text-foreground active:bg-foreground/5",
        )}
      >
        Lihat contoh telaah
        <ChevronRight aria-hidden="true" className="size-4 text-fg3" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="filter-sheet-backdrop fixed inset-0 z-50 bg-scrim" />
        <Dialog.Popup
          className="filter-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl bg-background shadow-lg outline-none"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="flex justify-center pt-2" aria-hidden="true">
            <span className="h-[5px] w-10 rounded-full bg-border" />
          </div>
          <div className="flex items-center justify-between pr-2 pl-4">
            <Dialog.Title className="font-display text-h2 font-extrabold text-foreground">
              Contoh telaah
            </Dialog.Title>
            <Dialog.Close
              aria-label="Tutup contoh telaah"
              className="flex size-[44px] cursor-pointer items-center justify-center rounded-md text-fg2"
            >
              <X className="size-[20px]" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
            {children}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Contoh untuk pengguna baru: langsung di halaman. */
export function MobileExampleInline({ children }: { children: ReactNode }) {
  return <MobileSection title="Contoh telaah">{children}</MobileSection>;
}

/** Angka tebal di dalam kalimat progres. */
export function LeadStrong({ children }: { children: ReactNode }) {
  return (
    <strong className="font-semibold text-foreground tabular-nums">
      {children}
    </strong>
  );
}

/** Kalimat progres yang sama di tiga modul; `null` bila belum ada skor. */
export function MobileProgressLead({
  testId,
  average,
  focus,
  reviewing,
}: {
  testId: string;
  /** Skor siap tampil dan dasarnya, mis. "dari 5 sesi telaah terakhir". */
  average: { score: string; basis: string } | null;
  focus: { label: string; score: string } | null;
  /** Mis. "2 sesi sedang ditelaah AI." */
  reviewing?: ReactNode;
}) {
  return (
    <p data-testid={testId}>
      {average ? (
        <>
          Rata-rata skor <LeadStrong>{average.score}</LeadStrong>{" "}
          {average.basis}.
        </>
      ) : (
        "Belum ada skor."
      )}
      {focus && (
        <>
          {" "}
          Aspek terendah:{" "}
          <strong className="font-semibold text-warning">
            {focus.label} ({focus.score})
          </strong>
          .
        </>
      )}
      {reviewing && <> {reviewing}</>}
    </p>
  );
}
