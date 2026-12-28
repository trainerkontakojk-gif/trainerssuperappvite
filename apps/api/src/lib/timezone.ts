export function getWibMonthBounds(
  year: number,
  month: number,
): { start: string; end: string } {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  start.setUTCHours(start.getUTCHours() - 7);

  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  end.setUTCHours(end.getUTCHours() - 7);

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  };
}
