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

/**
 * The SIDAK QA period that is running now. December closes at the end of the
 * 15th WIB; January of the next year then runs through Jan 31. This is the one
 * rule for "the current period": year pickers, month caps and "berjalan"
 * labels all go through it (or the helpers below), never through the calendar
 * month, so the year rollover on 16 December works the same every year.
 */
export function getSidakOpenPeriod(now: Date = new Date()): SidakMonth {
  const { year, month, day } = getSidakCalendarDate(now);
  return month === 12 && day > 15
    ? { year: year + 1, month: 1 }
    : { year, month };
}

/** Same rule as `getSidakOpenPeriod`; the name forecast code already uses. */
export const getSidakOpenForecastPeriod = getSidakOpenPeriod;

/**
 * Last month of `year` that a filter may select now: every month of a year
 * before the running period, up to the running month in its year, and none
 * (0) in later years.
 */
export function getSidakLatestSelectableMonth(
  year: number,
  now: Date = new Date(),
): number {
  const open = getSidakOpenPeriod(now);
  if (year < open.year) return 12;
  if (year === open.year) return open.month;
  return 0;
}

/**
 * Years a SIDAK year picker offers, newest first: the calendar year, the year
 * of the running period (next year from 16 December), the selected year, and
 * every year that has a QA period up to the running period's year. A period
 * created ahead of time (say January next year, made on 3 December) shows from
 * 16 December, when its findings start; years further out only come from a
 * mistyped period. Every year listed, apart from a later selected year, has
 * at least one selectable month.
 */
export function getSidakSelectableYears(
  periodYears: Iterable<number>,
  selectedYear?: number,
  now: Date = new Date(),
): number[] {
  const calendarYear = getSidakCalendarMonth(now).year;
  const openYear = getSidakOpenPeriod(now).year;
  const latest = Math.max(openYear, selectedYear ?? 0);
  const years = new Set<number>([calendarYear, openYear]);
  if (selectedYear !== undefined && Number.isInteger(selectedYear)) years.add(selectedYear);
  for (const year of periodYears) {
    if (Number.isInteger(year) && year <= latest) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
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

/**
 * The SIDAK period a date (YYYY-MM-DD) falls in: 16-31 December belong to
 * January of the next year.
 */
export function getSidakPeriodOfDate(date: string): SidakMonth {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return month === 12 && day > 15
    ? { year: year + 1, month: 1 }
    : { year, month };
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
