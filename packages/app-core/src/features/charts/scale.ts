import { parseLocalDate, weekStartOf, type LocalDate } from '@evully/domain';

/**
 * Chart helpers shared by the desktop and, later, the mobile app (README
 * §20.3): round axis steps, the status of a value against its target and
 * the grouping of daily rows into weeks. Display only; no business rule.
 */

export interface NiceAxis {
  /** Lowest and highest tick, which are the chart's domain. */
  domain: [number, number];
  ticks: number[];
  /** Decimal places the tick labels need so that none repeats. */
  decimals: number;
}

const STEPS = [1, 2, 2.5, 5, 10];
const WHOLE_STEPS = [1, 2, 5, 10];

/**
 * The smallest round step (1, 2, 2.5 or 5 × 10ⁿ; no 2.5 for whole numbers)
 * that covers min..max in at most `count + 1` ticks.
 */
function niceStep(min: number, max: number, count: number, integer: boolean): number {
  const raw = (max - min) / Math.max(1, count - 1);
  const start = 10 ** (Math.floor(Math.log10(raw)) - 1);
  for (let magnitude = start; ; magnitude *= 10) {
    const factors = integer && magnitude < 10 ? WHOLE_STEPS : STEPS;
    for (const f of factors) {
      const step = f * magnitude;
      if (integer && !Number.isInteger(Math.round(step * 1e6) / 1e6)) continue;
      const ticks = Math.ceil(max / step - 1e-9) - Math.floor(min / step + 1e-9) + 1;
      if (ticks <= count + 1) return step;
    }
  }
}

const decimalsOf = (step: number) => {
  for (let d = 0; d <= 6; d++) {
    if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-6) return d;
  }
  return 6;
};

/** The range to cover, in the axis unit; never empty. */
function rangeOf(
  values: readonly (number | null | undefined)[],
  fromZero: boolean,
  scale: number,
): [number, number] {
  const finite = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const scaled = finite.length ? finite.map((v) => v / scale) : [0, 1];
  let min = Math.min(...scaled, ...(fromZero ? [0] : []));
  let max = Math.max(...scaled, ...(fromZero ? [0] : []));
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min = fromZero && min >= 0 ? 0 : min - pad;
    max += pad;
  }
  return [min, max];
}

/**
 * Round ticks (1, 2, 2.5 or 5 × 10ⁿ apart) covering the values, about
 * `count` of them. `fromZero` keeps zero inside (bars start at zero);
 * `integer` avoids fractional steps (counts). `scale` computes the steps in
 * another unit (60: minutes shown as hours) and returns them in the original.
 */
export function niceAxis(
  values: readonly (number | null | undefined)[],
  options: { fromZero?: boolean; integer?: boolean; count?: number; scale?: number } = {},
): NiceAxis {
  const { fromZero = false, integer = false, count = 5, scale = 1 } = options;
  const [min, max] = rangeOf(values, fromZero, scale);
  const step = niceStep(min, max, count, integer);
  const decimals = decimalsOf(step);
  const round = (n: number) => Number(n.toFixed(decimals));
  const low = round(Math.floor(min / step + 1e-9) * step);
  const high = round(Math.ceil(max / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let t = low; t <= high + step / 2; t = round(t + step)) ticks.push(round(t));
  return {
    domain: [low * scale, high * scale],
    ticks: ticks.map((t) => t * scale),
    decimals,
  };
}

export type TargetStatus = 'within' | 'below' | 'above';

/** Share of the target counted as "within" on either side. */
export const TARGET_TOLERANCE = 0.1;

/**
 * Where a value stands against its target (README §20.3): within ±10%,
 * below or above. When going over is fine (sleep, steps, cardio), anything
 * from 90% of the target up is "within". No target, no status.
 */
export function targetStatus(
  value: number | null,
  target: number | null,
  options: { overIsFine?: boolean } = {},
): TargetStatus | null {
  if (value === null || target === null || target <= 0) return null;
  if (value < target * (1 - TARGET_TOLERANCE)) return 'below';
  if (options.overIsFine) return 'within';
  return value > target * (1 + TARGET_TOLERANCE) ? 'above' : 'within';
}

/** True for today's row: the day is not over, its value is partial. */
export const isPartialDay = (date: string, today: string) => date === today;

/** A daily row of a chart: the value of the day and the target in force. */
export interface DayRow {
  date: string;
  value: number | null;
  target: number | null;
}

export interface WeekRow extends DayRow {
  /** Days of that week with a value. */
  days: number;
  /** The week of today: not over yet. */
  partial: boolean;
}

const mean = (values: readonly number[]) =>
  values.length
    ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 100) / 100
    : null;

/**
 * Daily rows grouped by ISO week (Monday first), oldest first: the mean of
 * the days with a value and of the targets of those days. Days without a
 * value do not pull the mean down.
 */
export function weeklyRows(rows: readonly DayRow[], today: LocalDate): WeekRow[] {
  const weeks = new Map<LocalDate, DayRow[]>();
  for (const row of rows) {
    const start = weekStartOf(parseLocalDate(row.date));
    weeks.set(start, [...(weeks.get(start) ?? []), row]);
  }
  const current = weekStartOf(today);
  return [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([weekStart, days]) => {
      const filled = days.filter((d) => d.value !== null);
      return {
        date: weekStart,
        value: mean(filled.map((d) => d.value as number)),
        target: mean(filled.flatMap((d) => (d.target === null ? [] : [d.target]))),
        days: filled.length,
        partial: weekStart === current,
      };
    });
}

/** True for the week of today (its Monday): the week is not over. */
export const isCurrentWeek = (weekStart: string, today: LocalDate) =>
  weekStart === weekStartOf(today);
