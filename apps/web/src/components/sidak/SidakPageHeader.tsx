import type { ReactNode, Ref } from "react";
import type { ServiceType } from "@trainers/types";
import { SERVICE_LABELS } from "../../lib/scoring";
import { MONTH_SHORT } from "./heatmap-insights";
import { PageHeader } from "@/components/ui/page-header";

interface SidakPageHeaderProps {
  title: string;
  /** Label kecil di atas judul (mockup: "SIDAK", "SIDAK · Audit"); null = tanpa. */
  eyebrow?: string | null;
  /** Satu kalimat fungsi halaman. */
  description?: ReactNode;
  /** Baris cakupan, mis. `<SidakScopeLine …/>`. */
  scope?: ReactNode;
  /** Aksi di kanan; turun ke bawah judul di layar sempit. */
  actions?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
}

/**
 * Kepala halaman SIDAK: membungkus `PageHeader` bersama (judul 28px, titik
 * modul SIDAK, deskripsi, baris cakupan, aksi).
 */
export function SidakPageHeader({
  title,
  eyebrow = "SIDAK",
  description,
  scope,
  actions,
  headingRef,
  className = "",
}: SidakPageHeaderProps) {
  return (
    <PageHeader
      title={title}
      module={eyebrow ? { key: "sidak", label: eyebrow } : undefined}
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

interface SidakScopeLineProps {
  layanan?: ServiceType | string | null;
  /** Nama tim terpilih; null berarti semua tim. */
  timLabel?: string | null;
  tahun: number;
  dari?: number | null;
  sampai?: number | null;
  /** Kalimat tambahan, mis. filter yang tidak dipakai halaman ini. */
  note?: ReactNode;
}

/** Baris cakupan aktif: "Call · Semua tim · Jan–Okt 2026". */
export function SidakScopeLine({
  layanan,
  timLabel,
  tahun,
  dari = null,
  sampai = null,
  note,
}: SidakScopeLineProps) {
  const parts = [
    layanan
      ? (SERVICE_LABELS[layanan as ServiceType] ?? layanan)
      : "Semua layanan",
    ...(timLabel !== undefined ? [timLabel ?? "Semua tim"] : []),
    formatSidakMonthRange(dari, sampai, tahun),
  ];
  return (
    <p data-testid="sidak-scope-line" className="text-caption text-fg2">
      <span className="text-foreground">{parts.join(" · ")}</span>
      {note ? <span> · {note}</span> : null}
    </p>
  );
}
