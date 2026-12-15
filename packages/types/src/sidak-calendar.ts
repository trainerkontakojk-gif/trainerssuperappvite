type SidakMonth = { year: number; month: number };

const jakartaDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** Current SIDAK calendar month in the business timezone used by reports. */
export function getSidakCalendarMonth(now: Date = new Date()): SidakMonth {
  const { year, month } = getSidakCalendarDate(now);
  return { year, month };
}

function getSidakCalendarDate(now: Date) {
  const parts = jakartaDate.formatToParts(now);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

/** December closes at the end of the 15th WIB; January then runs through Jan 31. */
export function getSidakOpenForecastPeriod(now: Date = new Date()): SidakMonth {
  const { year, month, day } = getSidakCalendarDate(now);
  return month === 12 && day > 15
    ? { year: year + 1, month: 1 }
    : { year, month };
}

/**
 * First service date (YYYY-MM-DD) that belongs to a SIDAK period. January
 * starts on 16 December of the previous year because December closes on the
 * 15th; every other month starts on its 1st.
 */
export function getSidakPeriodStartDate({ year, month }: SidakMonth): string {
  if (month === 1) return `${year - 1}-12-16`;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export function isBeforeSidakPeriod(
  period: SidakMonth,
  cutoff: SidakMonth,
): boolean {
  return (
    period.year < cutoff.year ||
    (period.year === cutoff.year && period.month < cutoff.month)
  );
}

const forecastMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatSidakForecastPeriod({ year, month }: SidakMonth): string {
  return `${forecastMonths[month - 1]} ${String(year).slice(-2)}`;
}

/** Position of a chart label within the selected year and its projection horizon. */
export function getSidakForecastMonthOffset(
  label: string,
  year: number,
): number | null {
  const [monthLabel, yearLabel] = label.split(" ");
  const monthIndex = forecastMonths.indexOf(
    monthLabel === "Agu" ? "Agt" : monthLabel,
  );
  if (monthIndex < 0) return null;
  if (yearLabel === String(year).slice(-2)) return monthIndex;
  if (yearLabel === String(year + 1).slice(-2)) return 12 + monthIndex;
  return null;
}
