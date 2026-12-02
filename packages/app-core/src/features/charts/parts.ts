/**
 * Parts of a whole for the donut and ranked-bar charts (README §20.3).
 * Display only; the numbers come from the records.
 */

export interface Part {
  key: string;
  label: string;
  value: number;
  /** Share of the total, in whole percent; the shares add up to exactly 100. */
  percent: number;
}

/** Donut slices with their own color; anything past them folds into "Outros". */
export const MAX_COLORED_PARTS = 3;

/**
 * Whole-percent shares that add up to 100 (largest remainder), so a legend
 * never reads 33 + 33 + 33. Zero or negative values get 0%.
 */
export function wholePercents(values: readonly number[]): number[] {
  const positive = values.map((v) => (v > 0 ? v : 0));
  const total = positive.reduce((s, v) => s + v, 0);
  if (total === 0) return values.map(() => 0);
  const exact = positive.map((v) => (v / total) * 100);
  const floors = exact.map(Math.floor);
  let missing = 100 - floors.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (missing <= 0) break;
    if (positive[i] === 0) continue;
    floors[i] = (floors[i] ?? 0) + 1;
    missing -= 1;
  }
  return floors;
}

/** Items with a value above zero, largest first, with their whole-percent share. */
export function partsOf(items: readonly { key: string; label: string; value: number }[]): Part[] {
  const kept = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const percents = wholePercents(kept.map((i) => i.value));
  return kept.map((i, n) => ({ ...i, percent: percents[n] ?? 0 }));
}

/**
 * The largest `max` parts and, when there are more, one "Outros" part with
 * the rest, so a donut never needs more colors than the palette has.
 */
export function foldParts(
  items: readonly { key: string; label: string; value: number }[],
  otherLabel: string,
  max = MAX_COLORED_PARTS,
): Part[] {
  const sorted = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= max) return partsOf(sorted);
  const rest = sorted.slice(max).reduce((s, i) => s + i.value, 0);
  const top = sorted.slice(0, max);
  const percents = wholePercents([...top.map((i) => i.value), rest]);
  return [
    ...top.map((i, n) => ({ ...i, percent: percents[n] ?? 0 })),
    { key: 'other', label: otherLabel, value: rest, percent: percents[max] ?? 0 },
  ];
}

/** Energy per gram (Atwater): protein and carbohydrate 4 kcal, fat 9 kcal. */
export const KCAL_PER_GRAM = { proteinG: 4, carbohydrateG: 4, fatG: 9 } as const;

export type MacroKey = keyof typeof KCAL_PER_GRAM;

export interface MacroPart {
  key: MacroKey;
  grams: number;
  kcal: number;
  percent: number;
}

/**
 * Share of each macronutrient in the energy from macronutrients, in the
 * fixed order protein, carbohydrate, fat (the colors follow the nutrient,
 * not its rank). Null when nothing was eaten.
 */
export function macroShares(totals: Record<MacroKey, number>): MacroPart[] | null {
  const keys = Object.keys(KCAL_PER_GRAM) as MacroKey[];
  const kcal = keys.map((k) => Math.max(0, totals[k]) * KCAL_PER_GRAM[k]);
  if (kcal.every((v) => v === 0)) return null;
  const percents = wholePercents(kcal);
  return keys.map((key, i) => ({
    key,
    grams: Math.max(0, totals[key]),
    kcal: kcal[i] ?? 0,
    percent: percents[i] ?? 0,
  }));
}
