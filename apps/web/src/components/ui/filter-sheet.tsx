import { Dialog } from "@base-ui/react/dialog";
import { SlidersHorizontal, X } from "lucide-react";
import type { ReactNode } from "react";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";

interface FilterSheetProps {
  /** Cakupan yang sedang aktif, mis. "Call · Tim Call · Jan–Jun 2026". */
  summary: string;
  /** Kontrol filter. Dirender sekali: sebaris di desktop, di lembar di HP. */
  children: ReactNode;
}

/**
 * Filter yang ringkas di HP (<1024px): satu tombol berisi cakupan aktif
 * membuka lembar dari bawah layar berisi kontrol filter yang sama. Di layar
 * lebar kontrol tampil sebaris seperti biasa. Filter tetap langsung berlaku
 * saat diubah, jadi tombol bawah berlabel "Selesai" dan hanya menutup lembar.
 */
export function FilterSheet({ summary, children }: FilterSheetProps) {
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  if (isDesktop) return <>{children}</>;

  return (
    <Dialog.Root>
      <Dialog.Trigger
        aria-label={`Ubah filter: ${summary}`}
        className="filter-sheet-trigger flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface-elevated px-3 text-left text-foreground hover:border-foreground/30"
      >
        <SlidersHorizontal
          className="size-[18px] shrink-0 text-fg2"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate text-body font-semibold">
          {summary}
        </span>
        <span className="shrink-0 text-label text-fg2" aria-hidden="true">
          Ubah
        </span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="filter-sheet-backdrop fixed inset-0 z-50 bg-scrim" />
        <Dialog.Popup
          className="filter-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl bg-surface-elevated shadow-lg outline-none"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="flex justify-center pt-2" aria-hidden="true">
            <span className="h-[5px] w-10 rounded-full bg-border" />
          </div>
          <div className="flex items-center justify-between pl-4 pr-2">
            <Dialog.Title className="font-display text-h2 font-extrabold text-foreground">
              Filter
            </Dialog.Title>
            <Dialog.Close
              aria-label="Tutup filter"
              className="flex size-[44px] cursor-pointer items-center justify-center rounded-md text-fg2 hover:bg-foreground/5"
            >
              <X className="size-[20px]" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-2">
            {children}
          </div>
          <div className="border-t border-border px-4 py-3">
            <Dialog.Close className="flex h-[48px] w-full cursor-pointer items-center justify-center rounded-lg bg-primary text-body font-semibold text-primary-foreground">
              Selesai
            </Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
