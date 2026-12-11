/**
 * Forecast method shared by the SIDAK service and agent forecasts.
 *
 * Simple exponential smoothing (SES) with alpha 0.4. A rolling-origin
 * backtest on Jan–Nov 2026 production data (docs/forecasting-sidak.md)
 * found linear regression less accurate than repeating the last month,
 * while SES beat it for services and agents alike. The projection is the
 * last smoothed level, the same for every month of the horizon.
 */

export const SES_ALPHA = 0.4;

/** Periods that form the "recent" window when judging a level shift. */
const RECENT_PERIODS = 3;

/** A backtest needs at least this many training points per forecast. */
const MIN_TRAINING_POINTS = 2;

export type ForecastDirection = "up" | "down" | "stable";

/**
 * December's QA period closes on the 15th WIB, so it holds about half a
 * month of audits: in Dec 2025 every service had about half its usual
 * findings (docs/forecasting-sidak.md). Finding counts are divided by this
 * weight before smoothing, and a December projection is multiplied by it.
 */
export const DECEMBER_PERIOD_WEIGHT = 0.5;

export function periodWeight(month: number): number {
  return month === 12 ? DECEMBER_PERIOD_WEIGHT : 1;
}

/**
 * Years whose completed periods feed a forecast. A window that starts in
 * January also reads the previous year, so history carries over the turn of
 * the year; a window that starts later stays inside the selected year.
 */
export function forecastHistoryYears(
  year: number,
  startMonth: number | null | undefined,
): number[] {
  return startMonth == null || startMonth <= 1 ? [year - 1, year] : [year];
}
export type ForecastConfidence = "low" | "medium" | "high";

/** Smoothed level after each observation. */
export function smoothLevels(values: number[]): number[] {
  const levels: number[] = [];
  for (const value of values) {
    const previous = levels.at(-1);
    levels.push(
      previous === undefined
        ? value
        : SES_ALPHA * value + (1 - SES_ALPHA) * previous,
    );
  }
  return levels;
}

/** The projected value: the last smoothed level, or 0 without data. */
export function projectLevel(values: number[]): number {
  return Math.max(0, smoothLevels(values).at(-1) ?? 0);
}

/**
 * Mean absolute error of rolling-origin SES forecasts `horizon` periods
 * ahead, each made from the points before it. `null` when the series is too
 * short to test even once.
 */
export function backtestMae(values: number[], horizon: number): number | null {
  const errors: number[] = [];
  for (
    let trained = MIN_TRAINING_POINTS;
    trained + horizon <= values.length;
    trained++
  ) {
    const predicted = projectLevel(values.slice(0, trained));
    errors.push(Math.abs(predicted - values[trained + horizon - 1]));
  }
  if (errors.length === 0) return null;
  return errors.reduce((sum, error) => sum + error, 0) / errors.length;
}

/**
 * How far the current level sits from the average of the periods before the
 * recent window. A single spike moves the smoothed level only partly and
 * fades, so it rarely outgrows the backtest error; a sustained change does.
 */
export function levelShift(values: number[]): { shift: number; baseline: number } {
  if (values.length < 2) return { shift: 0, baseline: values[0] ?? 0 };
  const recent = Math.min(RECENT_PERIODS, values.length - 1);
  const earlier = values.slice(0, values.length - recent);
  const baseline = earlier.reduce((sum, value) => sum + value, 0) / earlier.length;
  return { shift: projectLevel(values) - baseline, baseline };
}

/** |z| at which an agent's recent findings rate counts as a real change. */
const RATE_SHIFT_Z = 1.28;

/**
 * Findings rate of the last three periods minus the rate of the periods
 * before them, with a Poisson rate-test z. Each period counts with its
 * `weights` entry as exposure (December is half a month), so a rate is
 * findings per full month; without weights every period counts as 1.
 * Findings per agent-month behave like Poisson counts (variance near the mean,
 * no month-to-month autocorrelation), so a change only counts when it is too
 * large for sampling noise. A 2026-12-09 backtest on prod data
 * (docs/forecasting-sidak.md) found this rule right more often than the SES
 * level shift against the backtest error. The shift needs one earlier period
 * and `z` needs two; below that each is 0.
 */
export function recentRateShift(
  values: number[],
  weights: number[] = values.map(() => 1),
): { shift: number; z: number } {
  const split = values.length - RECENT_PERIODS;
  if (split <= 0) return { shift: 0, z: 0 };
  const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
  const recentExposure = sum(weights.slice(split));
  const earlierExposure = sum(weights.slice(0, split));
  const recentRate = sum(values.slice(split)) / recentExposure;
  const earlierRate = sum(values.slice(0, split)) / earlierExposure;
  const shift = recentRate - earlierRate;
  const standardError = Math.sqrt(
    recentRate / recentExposure + earlierRate / earlierExposure,
  );
  const testable = split >= 2 && standardError > 0;
  return { shift, z: testable ? shift / standardError : 0 };
}

export function classifyRateShift(z: number): ForecastDirection {
  if (Math.abs(z) < RATE_SHIFT_Z) return "stable";
  return z > 0 ? "up" : "down";
}

/** A direction only when the shift exceeds the one-step backtest error. */
export function classifyLevelShift(
  shift: number,
  oneStepError: number | null,
): ForecastDirection {
  if (oneStepError === null || Math.abs(shift) <= oneStepError) return "stable";
  return shift > 0 ? "up" : "down";
}

export function forecastConfidence(
  values: number[],
  oneStepError: number | null,
): ForecastConfidence {
  if (oneStepError === null || values.length < 4) return "low";
  const confidence: ForecastConfidence = values.length >= 8 ? "high" : "medium";
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (average > 0 && oneStepError / average > 0.4) {
    return confidence === "high" ? "medium" : "low";
  }
  return confidence;
}
