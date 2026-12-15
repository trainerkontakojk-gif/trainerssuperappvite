import { z } from "zod";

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
export const sidakSessionSelectionSchema = z.enum(SIDAK_SESSION_SELECTIONS);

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
