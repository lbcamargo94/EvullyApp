import type { NutritionDay, WeightSummary } from '@evully/contracts';
import {
  addDaysToLocalDate,
  parseLocalDate,
  TREND_MIN_DAYS,
  TREND_WINDOW_DAYS,
} from '@evully/domain';

/**
 * "Por que este número?" (README §21.6): the records and rules behind a
 * number already on the screen. Nothing is recomputed differently here; these
 * functions only gather what the number was made of, for the screen to show.
 */

export interface TrendInputs {
  /** First and last day of the moving average. */
  from: string;
  to: string;
  windowDays: number;
  minDays: number;
  /** The weight of each day with a weighing in the window, oldest first. */
  days: { date: string; weightKg: number }[];
  trend: number | null;
}

/** The days of the 7-day moving average that ends on `today` (README §7.2). */
export function trendInputs(summary: WeightSummary, today: string): TrendInputs {
  const to = parseLocalDate(today);
  const from = addDaysToLocalDate(to, -(TREND_WINDOW_DAYS - 1)) as string;
  return {
    from,
    to: today,
    windowDays: TREND_WINDOW_DAYS,
    minDays: TREND_MIN_DAYS,
    days: summary.series
      .filter((p) => p.date >= from && p.date <= today)
      .map((p) => ({ date: p.date, weightKg: p.weightKg })),
    trend: summary.trend,
  };
}

export type DayNutrient = 'calories' | 'protein';

export interface NutrientInputs {
  consumed: number;
  /** Foods marked as eaten on the day; planned ones do not count. */
  consumedLogs: number;
  plannedLogs: number;
  target: number | null;
  /** Day the target in force started. */
  targetSince: string | null;
  /** Consumed over the target, %; null without a target. */
  targetPercent: number | null;
}

const FIELDS = { calories: 'caloriesKcal', protein: 'proteinG' } as const;

/** What today's calories or protein were added from (README §9.4, §9.6). */
export function nutrientInputs(day: NutritionDay, nutrient: DayNutrient): NutrientInputs {
  const field = FIELDS[nutrient];
  const consumed = day.totals.consumed[field];
  const target = day.target?.[field] ?? null;
  const consumedLogs = day.logs.filter((l) => l.consumedAt !== null).length;
  return {
    consumed,
    consumedLogs,
    plannedLogs: day.logs.length - consumedLogs,
    target,
    targetSince: day.target?.effectiveFrom ?? null,
    targetPercent: target && target > 0 ? Math.round((consumed / target) * 100) : null,
  };
}
