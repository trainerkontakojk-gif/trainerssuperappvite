import type { ReactNode, Ref } from "react";
import { MONTH_SHORT } from "./heatmap-insights";
import { PageHeader } from "@/components/ui/page-header";

interface SidakPageHeaderProps {
  title: string;
  /** Satu kalimat fungsi halaman. */
  description?: ReactNode;
  /** Baris cakupan, mis. "Call · Jan–Okt 2026". */
  scope?: ReactNode;
  /** Aksi di kanan; turun ke bawah judul di layar sempit. */
  actions?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
}

/**
 * Kepala halaman SIDAK: membungkus `PageHeader` bersama (judul 28px,
 * deskripsi, baris cakupan, aksi).
 */
export function SidakPageHeader({
  title,
  description,
  scope,
  actions,
  headingRef,
  className = "",
}: SidakPageHeaderProps) {
  return (
    <PageHeader
      title={title}
      description={description}
      meta={scope}
      actions={actions}
      headingRef={headingRef}
      className={className}
    />
  );
}

export function formatSidakMonthRange(
  dari: number | null,
  sampai: number | null,
  tahun: number,
): string {
  if (!dari || !sampai) return String(tahun);
  if (dari === sampai) return `${MONTH_SHORT[dari - 1]} ${tahun}`;
  return `${MONTH_SHORT[dari - 1]}–${MONTH_SHORT[sampai - 1]} ${tahun}`;
}
