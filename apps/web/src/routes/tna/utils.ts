import { useState } from "react";
import type {
  RootCauseClusterId,
  TnaFollowUp,
  TnaGapType,
  TnaMetricsSnapshot,
  TnaPlanStatus,
  TnaPracticeModule,
  TnaPracticeStatus,
  TnaPracticeTarget,
  TnaVerdict,
} from "@trainers/types";
import {
  formatTnaPracticeTargets,
  TNA_PRACTICE_MODULE_LABELS,
  tnaPracticeModuleSchema,
} from "@trainers/types";
import { unwrapResponse } from "../../lib/api/unwrap-response";

class TnaConflictError extends Error {}
// Keep typed RPC envelopes and the existing auth transport; classify actual HTTP 409.
// Only call this where a 409 can only mean a stale revision.
export async function tnaResponse<
  T extends Parameters<typeof unwrapResponse>[0],
>(request: Promise<T>, conflictMessage = "Rencana sudah berubah, muat ulang") {
  const response = await request;
  if (response.status === 409) throw new TnaConflictError(conflictMessage);
  return unwrapResponse(response);
}
export const planStatusLabels: Record<TnaPlanStatus, string> = {
  draft: "Draf",
  aktif: "Aktif",
  evaluasi: "Evaluasi",
  selesai: "Selesai",
  dibatalkan: "Dibatalkan",
};
export const verdictLabels: Record<TnaVerdict, string> = {
  tercapai: "Tercapai",
  tercapai_sebagian: "Tercapai sebagian",
  tidak_tercapai: "Tidak tercapai",
};
export const followUpLabels: Record<TnaFollowUp, string> = {
  selesai_tuntas: "Selesai tuntas",
  perlu_rencana_lanjutan: "Perlu rencana lanjutan",
  eskalasi_non_training: "Eskalasi non-training",
};
export const interventionLabels = {
  kelas: "Kelas",
  kelompok_kecil: "Kelompok kecil",
  coaching_individu: "Coaching individu",
};
export const gapTypeLabels: Record<TnaGapType, string> = {
  knowledge: "Pengetahuan",
  skill: "Keterampilan",
  proses: "Proses",
  perilaku: "Perilaku",
};
export const clusterLabels: Record<RootCauseClusterId, string> = {
  salah_nama_perusahaan_produk: "Salah nama perusahaan atau produk",
  kelebihan_standar_jawaban: "Kelebihan standar jawaban",
  salah_penggunaan_sistem: "Salah penggunaan sistem",
  hold_waktu_tunggu: "Durasi hold/waktu tunggu",
  salah_jawaban: "Salah jawaban",
  proses_ideb_slik: "Proses iDeb SLIK",
  kurang_teliti_verifikasi_data: "Kurang teliti verifikasi data",
  kurang_paham_standar_jawaban: "Kurang paham standar jawaban",
  kurang_menggali: "Kurang menggali",
  komunikasi_layanan: "Komunikasi layanan telepon",
  lainnya: "Lainnya",
};
export const number = (value: number | null) =>
  value === null
    ? "Belum tersedia"
    : value.toLocaleString("id-ID", { maximumFractionDigits: 1 });
/** Calendar date (`YYYY-MM-DD`) shown as-is, independent of browser timezone. */
export const calendarDate = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
export const sessionDates = (s: { start_date: string; end_date: string }) =>
  s.start_date === s.end_date
    ? calendarDate(s.start_date)
    : `${calendarDate(s.start_date)} – ${calendarDate(s.end_date)}`;
export function trend(m: TnaMetricsSnapshot) {
  switch (m.trendStatus) {
    case "no_current_audit":
      return "Belum ada audit pada periode ini";
    case "no_comparison_data":
      return "Belum ada periode pembanding";
    case "new_from_zero":
      return "Baru muncul; periode pembanding tidak punya temuan";
    case "no_findings_both":
      return "Tidak ada temuan, baik pada periode ini maupun periode pembanding";
    case "period_in_progress":
      return "Tren belum dihitung; periode masih berjalan";
    case "computed":
      return Math.abs(m.trendPct ?? 0) < 5
        ? "Stabil dari rata-rata periode pembanding"
        : `${(m.trendPct ?? 0) > 0 ? "Naik" : "Turun"} ${number(Math.abs(m.trendPct ?? 0))}% dari rata-rata periode pembanding`;
  }
}
export const runningPeriodNotice = {
  title: "Periode ini masih berjalan",
  description:
    "Data audit belum lengkap. Tren dan kandidat belum dihitung sampai periode selesai.",
};
export const selectClass =
  "h-[44px] w-full min-w-0 rounded-md border border-border bg-background px-3 text-label text-foreground focus-visible:outline-2 focus-visible:outline-foreground";
export function useTnaMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const reset = () => {
    setError(null);
    setConflict(false);
    setSuccess(null);
  };
  async function run(
    action: () => Promise<unknown>,
    message = "Perubahan tersimpan",
  ) {
    if (busy || conflict) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(message);
    } catch (e) {
      const stale = e instanceof TnaConflictError;
      setConflict(stale);
      setError(
        stale
          ? e.message
          : e instanceof Error
            ? e.message
            : "Perubahan gagal disimpan. Coba lagi.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, conflict, success, reset, run };
}
export function parameterQuery(
  service: string,
  period: string,
  indicator: string,
  compare: number,
) {
  return new URLSearchParams({
    service_type: service,
    period_id: period,
    indicator_id: indicator,
    compare_count: String(compare),
  }).toString();
}

// Phase 3 practice labels (plans/markdown/tna-phase-3.md D19, Q-1, Q-2).
export const practiceModules: TnaPracticeModule[] =
  tnaPracticeModuleSchema.options;
export const practiceModuleLabels = TNA_PRACTICE_MODULE_LABELS;
export const practiceStatusLabels: Record<TnaPracticeStatus, string> = {
  belum_mulai: "Belum mulai",
  berjalan: "Berjalan",
  memenuhi: "Memenuhi",
};
/** Native score scale per module: Telefun 0-10, KETIK/PDKT 0-100 (Q-2). */
export const practiceScoreScale: Record<TnaPracticeModule, number> = {
  ketik: 100,
  pdkt: 100,
  telefun: 10,
};
export const practiceTargetsText = (targets: TnaPracticeTarget[]) =>
  formatTnaPracticeTargets(targets) || "Tanpa target latihan";
export const telefunPracticeNote =
  "Sesi Telefun dijalankan trainer atas nama peserta, karena agent belum bisa memulai Telefun sendiri.";
