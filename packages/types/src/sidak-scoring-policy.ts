/*
 * Tanpa zod, sengaja: file ini dipakai Beranda staf, halaman pertama setelah masuk.
 * Kalau file ini memuat zod, seluruh pustaka zod (sekitar 90 KB) ikut terunduh
 * di sana. Schema-nya (`sidakSessionSelectionSchema`) ada di `sidak.ts`.
 */
import { getSidakPeriodStartDate } from "./sidak-calendar";

/**
 * Cara SIDAK memilih 5 sesi terburuk untuk nilai agen per periode.
 *
 * - `nilai_terburuk`: semua sesi di periode ikut dipilih (perilaku lama).
 * - `aturan_qa`: sesi yang tanggal layanannya sebelum awal periode SIDAK
 *   (`getSidakPeriodStartDate`: tanggal 1, Januari mulai 16 Desember tahun
 *   sebelumnya; mis. tiket 30 November di periode Desember) tetap tersimpan
 *   dan tampil, tetapi tidak ikut dipilih. Ini mengikuti form kontrol
 *   monitoring QA, yang hanya memuat tiket mulai awal periode.
 */
export const SIDAK_SESSION_SELECTIONS = [
  "nilai_terburuk",
  "aturan_qa",
] as const;
export type SidakSessionSelection = (typeof SIDAK_SESSION_SELECTIONS)[number];

/** Dipakai bila belum ada pengaturan tersimpan: nilai tidak berubah. */
export const SIDAK_SESSION_SELECTION_DEFAULT: SidakSessionSelection =
  "nilai_terburuk";

export const SIDAK_SESSION_SELECTION_LABELS: Record<
  SidakSessionSelection,
  string
> = {
  nilai_terburuk: "Nilai terburuk riil",
  aturan_qa: "Ikuti aturan QA",
};

export interface SidakScoringPolicy {
  sessionSelection: SidakSessionSelection;
  source: "default" | "policy";
  updatedAt: string | null;
  updatedByName: string | null;
}

/**
 * Batas tanggal layanan satu periode untuk mode `aturan_qa`: awal periode
 * SIDAK (`getSidakPeriodStartDate`). `null` berarti semua sesi ikut dipilih.
 * Dipakai API dan web supaya batasnya sama di semua tampilan.
 */
export function getSidakSessionCutoff(
  selection: SidakSessionSelection | null | undefined,
  period: { year: number; month: number } | null | undefined,
): string | null {
  if (selection !== "aturan_qa" || !period) return null;
  return getSidakPeriodStartDate(period);
}

/**
 * Sesi dilewati hanya bila tanggal layanannya diketahui dan sebelum batas.
 * Kalau baris satu sesi memuat tanggal berbeda, tanggal paling akhir yang
 * dipakai, sehingga satu baris salah ketik tidak membuat sesi dilewati.
 */
export function isSidakSessionBeforeCutoff(
  rows: ReadonlyArray<{ tanggal_layanan?: string | null }>,
  cutoff: string | null | undefined,
): boolean {
  if (!cutoff) return false;
  let latest: string | null = null;
  for (const row of rows) {
    const date = row.tanggal_layanan?.slice(0, 10);
    if (date && (latest === null || date > latest)) latest = date;
  }
  return latest !== null && latest < cutoff;
}
