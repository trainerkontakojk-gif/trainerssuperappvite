/**
 * Runs `fn` with this process's clock moved to `iso`; time keeps ticking from
 * there. Only `new Date()` with no argument and `Date.now()` move: a date built
 * from a value stays that value. For in-process API specs (`app.request`),
 * whose server code reads the clock in the same process. Supabase still checks
 * JWTs with its own real clock, so tokens stay valid.
 */
export async function withShiftedClock<T>(
  iso: string,
  fn: () => Promise<T>,
): Promise<T> {
  const RealDate = Date;
  const offset = new RealDate(iso).getTime() - RealDate.now();
  if (Number.isNaN(offset)) throw new Error(`Waktu tidak valid: ${iso}`);
  const shiftedNow = () => RealDate.now() + offset;
  function ShiftedDate(this: unknown, ...args: unknown[]) {
    if (!new.target) return new RealDate(shiftedNow()).toString();
    return args.length === 0
      ? new RealDate(shiftedNow())
      : Reflect.construct(RealDate, args);
  }
  Object.setPrototypeOf(ShiftedDate, RealDate);
  ShiftedDate.prototype = RealDate.prototype;
  (ShiftedDate as unknown as { now: () => number }).now = shiftedNow;
  globalThis.Date = ShiftedDate as unknown as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
  }
}
