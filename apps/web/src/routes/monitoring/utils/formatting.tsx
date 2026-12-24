import type { MonitoringHistoryEntry } from "../../../lib/api/rpc-client";
import type { SimulationSubjectSnapshot } from "@trainers/types";
import { formatSimulationSubjectLabel } from "../../../lib/simulation-subject-display";

export type ReviewStatus =
  | "not_started"
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type UnifiedHistoryEntry = MonitoringHistoryEntry;

export function formatSimulationSubject(
  subject: SimulationSubjectSnapshot | null | undefined,
): string {
  return formatSimulationSubjectLabel(subject, {
    unknownLabel: "Peserta tidak tercatat — sesi lama",
  });
}

export function getSimulationSubjectMeta(
  subject: SimulationSubjectSnapshot | null | undefined,
): { label: string; batch: string | null; team: string | null } {
  return {
    label: formatSimulationSubject(subject),
    batch: subject?.type === "participant" ? subject.batchName : null,
    team: subject?.type === "participant" ? subject.team : null,
  };
}

export function formatIdr(value: number): string {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

/** USD per million tokens, e.g. "0,75" or "0,125". */
export function formatUsdRate(value: number): string {
  return value.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** Date in WIB, e.g. "1 Jan 2027". */
export function formatPricingDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/** Waktu sesi di WIB, mis. "17 Okt, 14.15". */
export function formatSessionTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const day = date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  });
  const time = date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  return `${day}, ${time}`;
}

/** Lama sesi, mis. "6 mnt 52 dtk", "9 mnt", atau "45 dtk". */
export function formatSessionDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "-";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs} dtk`;
  return secs > 0 ? `${mins} mnt ${secs} dtk` : `${mins} mnt`;
}

/** Tanggal lengkap WIB untuk kepala detail sesi, mis. "17 Okt 2026, 14.15 WIB". */
export function formatSessionDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  return `${day}, ${formatClock(iso)} WIB`;
}

/** Jam WIB, mis. "14.15". */
export function formatClock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

/** Lama sesi ditulis penuh, mis. "6 menit 52 detik" atau "9 menit". */
export function formatLongDuration(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs} detik`;
  return secs > 0 ? `${mins} menit ${secs} detik` : `${mins} menit`;
}

/** Posisi di rekaman, mis. "0.02" atau "12.40". */
export function formatOffset(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}.${String(total % 60).padStart(2, "0")}`;
}

/** Skor dengan koma desimal, mis. "7,5". */
export function formatScoreValue(score: number): string {
  return score.toLocaleString("id-ID", { maximumFractionDigits: 1 });
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}d`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins}m ${secs}d` : `${mins}m`;
}

export function formatDate(iso: string): string {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("id", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function mapError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message;
    if (msg === "Unauthorized" || msg === "Invalid token") {
      return "Sesi Anda telah berakhir. Silakan login kembali.";
    }
    if (msg?.includes("tidak memiliki akses")) return msg;
    return msg === "API Error" ? "Gagal memuat data. Silakan coba lagi." : msg;
  }
  return "Terjadi kesalahan koneksi. Periksa jaringan Anda.";
}
