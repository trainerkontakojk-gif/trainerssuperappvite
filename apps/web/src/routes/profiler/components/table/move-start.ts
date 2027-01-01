import { getSidakOpenPeriod, type ProfilerMoveStart } from "@trainers/types";

const MONTHS_BACK = 11;
const MONTHS_AHEAD = 2;

const monthName = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export interface MoveStartOption {
  value: string;
  label: string;
  start: ProfilerMoveStart;
}

/** Periode mulai yang bisa dipilih, terbaru dulu, di sekitar periode berjalan. */
export function moveStartOptions(
  open: ProfilerMoveStart = getSidakOpenPeriod(),
): MoveStartOption[] {
  return Array.from({ length: MONTHS_BACK + MONTHS_AHEAD + 1 }, (_, index) => {
    const date = new Date(
      Date.UTC(open.year, open.month - 1 + MONTHS_AHEAD - index, 1),
    );
    const start = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    return {
      value: `${start.year}-${start.month}`,
      label: monthName.format(date),
      start,
    };
  });
}
