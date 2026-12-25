const WIB_DAY_MONTH = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
});

/** Tanggal ringkas untuk baris daftar di HP, mis. "24 Des"; "-" bila tidak terbaca. */
export function formatLandingDay(value: string): string {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? WIB_DAY_MONTH.format(time) : "-";
}
