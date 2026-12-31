/*
 * Tanpa zod, sengaja: fungsi ini dipakai kerangka aplikasi web (router dan
 * navigasi) yang diunduh di setiap kunjungan pertama. Kalau file ini memuat
 * zod, seluruh pustaka zod (sekitar 90 KB) ikut terunduh di awal.
 */
/** Today's Asia/Jakarta date as YYYY-MM-DD. */
export function wibToday(now = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}

/** "31 Des 2026" for a YYYY-MM-DD day. */
export function formatWibDay(day: string, withYear = true): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** True once the account's last day has passed (it works through that day). */
export function isAccountExpired(
  activeUntil: string | null | undefined,
  today = wibToday(),
): boolean {
  return Boolean(activeUntil) && activeUntil! < today;
}

/**
 * A dialog's masa aktif choice: null (no limit) or a day not yet past.
 * "" means a date was wanted but not picked.
 */
export function activeUntilValid(value: string | null): boolean {
  return value === null || (value !== "" && value >= wibToday());
}

export function accountExpiredMessage(activeUntil: string): string {
  return `Masa aktif akun Anda berakhir ${formatWibDay(activeUntil)}. Hubungi trainer Anda untuk memperpanjang.`;
}

/** Days from today to the last day: 0 on the last day itself. */
export function daysLeft(activeUntil: string, today = wibToday()): number {
  return Math.round(
    (Date.parse(`${activeUntil}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}
