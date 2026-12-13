/**
 * Status skor QA SIDAK untuk detail agent dan laporannya (HTML/PDF).
 *
 * Satu sumber ambang supaya halaman dan ekspor tidak berbeda. Ambang mengikuti
 * target QA 95%: skor di bawah target tidak boleh tampil "baik".
 */

import { SIDAK_QA_TARGET, SIDAK_QA_NEAR_TARGET } from "@trainers/types";
export { SIDAK_QA_TARGET };

export type SidakScoreTone = "ok" | "warn" | "bad";

export function sidakScoreTone(score: number): SidakScoreTone {
  const safe = Number.isFinite(score) ? score : 0;
  if (safe >= SIDAK_QA_TARGET) return "ok";
  if (safe >= SIDAK_QA_NEAR_TARGET) return "warn";
  return "bad";
}

const LABELS: Record<SidakScoreTone, string> = {
  ok: "Memenuhi target",
  // Skor tiap agen mulai dari 100 di awal bulan lalu turun karena temuan, jadi
  // skor 85 sampai di bawah 95 berarti sudah turun melewati target, bukan
  // sedang mendekatinya (masukan Fajar 13 Des).
  warn: "Sedikit di bawah target",
  bad: "Perlu perhatian",
};

export function sidakScoreLabel(score: number): string {
  return LABELS[sidakScoreTone(score)];
}

/** Kelas warna teks per status, aman untuk mode terang dan gelap. */
export const SIDAK_SCORE_TEXT: Record<SidakScoreTone, string> = {
  ok: "text-success",
  warn: "text-warning",
  bad: "text-destructive-text",
};

/** Kelas warna isian (batang grafik) per status. */
export const SIDAK_SCORE_FILL: Record<SidakScoreTone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
};

const SCORE_ID = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Skor atau poin dengan satu desimal berformat Indonesia, mis. "84,1". */
export function formatSidakScore(value: number): string {
  return SCORE_ID.format(Number.isFinite(value) ? value : 0);
}

/**
 * Kalimat perubahan skor antarbulan, mis. "naik 4,3 poin dari Mei". Selisih
 * dua persentase dinyatakan dalam poin, bukan persen. Huruf kecil karena
 * kalimat ini selalu tampil di tengah baris.
 */
export function describeScoreChange(
  delta: number,
  previousMonth: string,
): string {
  const amount = formatSidakScore(Math.abs(delta));
  if (amount === formatSidakScore(0)) return `sama dengan ${previousMonth}`;
  return `${delta > 0 ? "naik" : "turun"} ${amount} poin dari ${previousMonth}`;
}
