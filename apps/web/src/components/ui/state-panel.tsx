import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatePanelType = "error" | "empty" | "loading" | "warning" | "success";

export interface StatePanelProps {
  type: StatePanelType;
  title: string;
  description?: string;
  compact?: boolean;
  action?: ReactNode;
  className?: string;
}

/** Warna titik status (docs/design.md §2: status = titik warna + kata). */
const DOT: Record<StatePanelType, string> = {
  error: "bg-destructive-text",
  warning: "bg-warning",
  success: "bg-success",
  empty: "bg-muted-foreground",
  loading: "bg-muted-foreground motion-safe:animate-pulse",
};

/**
 * Satu pola untuk keadaan gagal, kosong, memuat, peringatan, dan berhasil di
 * seluruh aplikasi (mockup "judul dan pesan galat seragam", disetujui Fajar
 * 2026-12-12): kartu bergaris tanpa latar berwarna, titik status + kalimat,
 * lalu paling banyak satu aksi. Kosong memakai garis putus-putus.
 */
export default function StatePanel({
  type,
  title,
  description,
  compact = false,
  action,
  className,
}: StatePanelProps) {
  return (
    <div
      data-slot="state-panel"
      data-state={type}
      role={type === "error" ? "alert" : "status"}
      className={cn(
        "rounded-xl border border-border bg-card text-left",
        type === "empty" && "border-dashed",
        compact ? "p-4" : "p-5",
        className,
      )}
    >
      <p
        className={cn(
          "flex items-baseline gap-2 font-semibold leading-snug text-foreground",
          compact ? "text-body" : "text-h3",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-block size-2 shrink-0 translate-y-[-1px] rounded-full",
            DOT[type],
          )}
        />
        <span>{title}</span>
      </p>
      {description ? (
        <p className="mt-1.5 max-w-prose pl-4 text-body leading-relaxed text-fg2">
          {description}
        </p>
      ) : null}
      {action ? (
        <div className={cn("pl-4", compact ? "mt-3" : "mt-4")}>{action}</div>
      ) : null}
    </div>
  );
}

/**
 * Galat aksi di tingkat halaman (mis. simpan gagal): satu baris bergaris atas
 * dan bawah, titik merah + kalimat, lalu aksi (Coba lagi / Tutup).
 */
export function InlineAlert({
  children,
  actions,
  className,
}: {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      data-slot="inline-alert"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3 text-body",
        className,
      )}
    >
      <p className="flex min-w-[min(100%,16rem)] flex-1 items-baseline gap-2 text-foreground">
        <span
          aria-hidden="true"
          className="inline-block size-2 shrink-0 translate-y-[-1px] rounded-full bg-destructive-text"
        />
        <span>{children}</span>
      </p>
      {actions ? <div className="flex gap-2">{actions}</div> : null}
    </div>
  );
}
