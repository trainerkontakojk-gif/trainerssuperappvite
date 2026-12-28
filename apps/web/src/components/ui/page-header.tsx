import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * Gaya judul halaman kerja (docs/design.md §3): 22px di HP, 28px mulai 640px,
 * Outfit tebal. Dipakai `PageHeader`, dan langsung oleh halaman yang kepalanya
 * punya susunan sendiri (mis. profil peserta).
 */
export const pageTitleClass =
  "font-display text-h2 sm:text-h1 font-extrabold leading-tight tracking-[-0.02em] text-balance text-foreground";

export interface PageHeaderProps {
  title: ReactNode;
  /** Satu kalimat fungsi halaman. */
  description?: ReactNode;
  /** Baris info kecil, mis. cakupan "Call · Semua tim · Jan–Des 2026". */
  meta?: ReactNode;
  /** Aksi di kanan (paling banyak satu tombol utama); di HP turun ke bawah. */
  actions?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  headingId?: string;
  className?: string;
}

/**
 * Satu kepala halaman untuk semua halaman kerja (mockup "judul dan pesan galat
 * seragam", disetujui Fajar 2026-12-12). Nama modul tidak diulang di sini: sudah
 * ada di breadcrumb dan sidebar (disetujui Fajar 2026-12-28). Halaman depan KETIK/PDKT/Telefun dan
 * Kegiatan tetap memakai hero sendiri.
 */
export function PageHeader({
  title,
  description,
  meta,
  actions,
  headingRef,
  headingId,
  className,
}: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1
          ref={headingRef}
          id={headingId}
          tabIndex={headingRef ? -1 : undefined}
          className={cn(pageTitleClass, "focus:outline-none")}
        >
          {title}
        </h1>
        {description ? (
          <p className="max-w-[62ch] text-body leading-relaxed text-fg2 text-pretty">
            {description}
          </p>
        ) : null}
        {meta ? (
          <div className="text-caption text-muted-foreground">{meta}</div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 max-sm:[&>*]:min-h-[44px] max-sm:[&>*]:flex-1">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
