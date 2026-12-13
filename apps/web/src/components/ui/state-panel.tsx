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
  /**
   * Pesan sedang ditutup: panel memudar keluar 0.2s sebelum dilepas pemanggil
   * (`data-leaving`, gerak di `index.css`). Lihat `useFlashMessage`.
   */
  leaving?: boolean;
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
 * 2026-12-12): kartu bergaris tanpa latar berwarna, titik status (centang untuk berhasil) + kalimat,
 * lalu paling banyak satu aksi. Kosong memakai garis putus-putus.
 */
export default function StatePanel({
  type,
  title,
  description,
  compact = false,
  action,
  className,
  leaving = false,
}: StatePanelProps) {
  // Teks di bawah judul sejajar dengan judul: titik 8px + celah 8px, centang 16px + celah 8px.
  const indent = type === "success" ? "pl-6" : "pl-4";
  return (
    <div
      data-slot="state-panel"
      data-state={type}
      data-leaving={leaving ? "true" : undefined}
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
        {type === "success" ? (
          <SuccessCheck />
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              "inline-block size-2 shrink-0 translate-y-[-1px] rounded-full",
              DOT[type],
            )}
          />
        )}
        <span>{title}</span>
      </p>
      {description ? (
        <p
          className={cn(
            "mt-1.5 max-w-prose text-body leading-relaxed text-fg2",
            indent,
          )}
        >
          {description}
        </p>
      ) : null}
      {action ? (
        <div className={cn(indent, compact ? "mt-3" : "mt-4")}>{action}</div>
      ) : null}
    </div>
  );
}

/**
 * Centang hijau pengganti titik untuk pesan berhasil (mockup "Tanda simpan
 * berhasil", disetujui Fajar 2026-12-13). Lingkaran membesar sedikit dan garis
 * centang tergambar 0.3s; dengan reduced motion centang tampil utuh.
 */
function SuccessCheck() {
  return (
    <svg
      data-slot="success-check"
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-[calc((1lh_-_16px)/2)] size-4 shrink-0 self-start text-success"
    >
      <circle className="success-check-ring" cx="8" cy="8" r="8" fill="currentColor" />
      <path
        className="success-check-tick"
        d="M4.5 8.2l2.3 2.3 4.7-4.8"
        fill="none"
        stroke="var(--background)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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
