/**
 * Kalimat "apa yang terjadi" untuk kartu Tren temuan di Beranda.
 *
 * Teksnya berasal dari `describeFindingsChange` di `@trainers/types`, fungsi
 * pure yang juga dipakai ringkasan dashboard SIDAK, sehingga Beranda dan SIDAK
 * selalu berkata sama untuk angka yang sama. Angka yang ditampilkan berasal
 * dari respons `/sidak/dashboard/trend` yang sama dengan grafiknya.
 */
import {
  describeFindingsChange,
  formatSidakForecastPeriod,
  getSidakOpenForecastPeriod,
  type FindingsChangeCopy,
  type FindingsPeriod,
} from "@trainers/types";

/** Satu periode pada grafik: temuan dan jumlah agen yang diaudit. */
export type TrendPeriod = FindingsPeriod;

const normalizeLabel = (label: string) => label.replace(/^Agt /, "Agu ");

/**
 * Periode QA yang masih berjalan. Angkanya belum penuh, jadi tidak dibandingkan
 * dengan periode penuh (aturan yang sama dengan Dashboard SIDAK).
 */
export function isRunningPeriod(label: string): boolean {
  return (
    normalizeLabel(label) ===
    normalizeLabel(formatSidakForecastPeriod(getSidakOpenForecastPeriod()))
  );
}

/**
 * `latest` = periode selesai terakhir di grafik, `previous` = periode sebelumnya.
 * Null bila belum ada periode sama sekali (kartu sudah menampilkan keadaan
 * kosongnya sendiri).
 */
export function homeTrendSentence(
  latest: TrendPeriod | undefined,
  previous: TrendPeriod | undefined,
): FindingsChangeCopy | null {
  return latest ? describeFindingsChange(latest, previous) : null;
}
