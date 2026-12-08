/**
 * Micronutrients in the records (README §9.10): a food taken from a reference
 * table keeps its highlighted micronutrients, the log copies them, and the day
 * adds them up. A value without data never becomes zero: the total says how
 * many items had none and is shown as incomplete.
 */
import type { FoodNutrients } from './food';
import { scaleReferenceValue, type ReferenceFood, type ReferenceValue } from './reference';

/** Highlighted micronutrients a catalog item keeps besides fiber and sodium. */
export const LOGGED_MICRONUTRIENTS = [
  'cholesterol',
  'calcium',
  'iron',
  'potassium',
  'magnesium',
  'zinc',
  'vitaminC',
] as const;
export type LoggedMicronutrientKey = (typeof LOGGED_MICRONUTRIENTS)[number];

/** Per the food's reference amount, each value with its state. */
export type Micronutrients = Record<LoggedMicronutrientKey, ReferenceValue>;

/** What the day and the report add up: fiber and sodium, then the others. */
export const DAY_MICRONUTRIENTS = ['fiber', 'sodium', ...LOGGED_MICRONUTRIENTS] as const;
export type DayMicronutrientKey = (typeof DAY_MICRONUTRIENTS)[number];

/** The micronutrients a catalog item keeps from a reference food (per 100 g). */
export function referenceMicronutrients(food: ReferenceFood): Micronutrients {
  return Object.fromEntries(
    LOGGED_MICRONUTRIENTS.map((key) => [key, food.values[key]]),
  ) as Micronutrients;
}

/** Micronutrients for `quantity` of a food given per `referenceAmount`; null without data. */
export function micronutrientsFor(
  micronutrients: Micronutrients | null | undefined,
  referenceAmount: number,
  quantity: number,
): Micronutrients | null {
  if (!micronutrients) return null;
  const grams = (quantity / referenceAmount) * 100;
  return Object.fromEntries(
    LOGGED_MICRONUTRIENTS.map((key) => [key, scaleReferenceValue(micronutrients[key], grams)]),
  ) as Micronutrients;
}

export interface MicronutrientTotal {
  key: DayMicronutrientKey;
  /** Sum of the items with data; null when none had it. */
  total: number | null;
  /** Items without data: the total is incomplete when above 0. */
  missing: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Traço and não se aplica add 0; no data adds nothing and is counted. */
const amountOf = (value: ReferenceValue | undefined): number | null =>
  value === null || value === undefined ? null : typeof value === 'number' ? value : 0;

function itemValue(
  item: { nutrients: FoodNutrients; micronutrients: Micronutrients | null },
  key: DayMicronutrientKey,
): number | null {
  if (key === 'fiber') return item.nutrients.fiberG;
  if (key === 'sodium') return item.nutrients.sodiumMg;
  return amountOf(item.micronutrients?.[key]);
}

/** Totals of the given items (the consumed ones of a day), with what is missing. */
export function micronutrientTotals(
  items: readonly { nutrients: FoodNutrients; micronutrients: Micronutrients | null }[],
): MicronutrientTotal[] {
  return DAY_MICRONUTRIENTS.map((key) => {
    let total = 0;
    let withData = 0;
    for (const item of items) {
      const value = itemValue(item, key);
      if (value === null) continue;
      total += value;
      withData++;
    }
    return { key, total: withData > 0 ? round2(total) : null, missing: items.length - withData };
  });
}

export interface MicronutrientAverage {
  key: DayMicronutrientKey;
  /** Mean of the days with a total; null when no day had data. */
  average: number | null;
  /** Some item of some day had no data, so the real intake may be higher. */
  incomplete: boolean;
}

/** Means per day of a period (README §21.6), flagged when any item had no data. */
export function micronutrientAverages(
  days: readonly { micronutrients: readonly MicronutrientTotal[] }[],
): MicronutrientAverage[] {
  return DAY_MICRONUTRIENTS.map((key) => {
    const totals = days.map((d) => d.micronutrients.find((m) => m.key === key));
    const known = totals.flatMap((t) => (t && t.total !== null ? [t.total] : []));
    const average =
      known.length > 0 ? round2(known.reduce((sum, v) => sum + v, 0) / known.length) : null;
    const incomplete = totals.some((t) => !t || t.missing > 0);
    return { key, average, incomplete };
  });
}
