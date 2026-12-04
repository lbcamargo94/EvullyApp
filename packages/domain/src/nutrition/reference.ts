/**
 * Nutrition reference data (README §9.10): a read-only food composition table
 * shipped with the app, first the TACO. Each value keeps its state; nothing
 * absent becomes zero.
 */

/** A number, "traço", "não se aplica" or null when there is no data. */
export type ReferenceValue = number | 'trace' | 'not_applicable' | null;

export type ReferenceNutrientKind = 'energy' | 'macro' | 'mineral' | 'vitamin' | 'other';

export type ReferenceUnit = '%' | 'kcal' | 'kJ' | 'g' | 'mg' | 'mcg';

/**
 * Nutrients of the TACO centesimal composition, in the table's order.
 * `highlight` marks those shown first (README §9.10).
 */
export const REFERENCE_NUTRIENTS = [
  { key: 'energyKcal', unit: 'kcal', kind: 'energy', highlight: false },
  { key: 'energyKj', unit: 'kJ', kind: 'energy', highlight: false },
  { key: 'protein', unit: 'g', kind: 'macro', highlight: false },
  { key: 'carbohydrate', unit: 'g', kind: 'macro', highlight: false },
  { key: 'fat', unit: 'g', kind: 'macro', highlight: false },
  { key: 'fiber', unit: 'g', kind: 'macro', highlight: true },
  { key: 'cholesterol', unit: 'mg', kind: 'other', highlight: true },
  { key: 'sodium', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'calcium', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'iron', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'potassium', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'magnesium', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'zinc', unit: 'mg', kind: 'mineral', highlight: true },
  { key: 'phosphorus', unit: 'mg', kind: 'mineral', highlight: false },
  { key: 'manganese', unit: 'mg', kind: 'mineral', highlight: false },
  { key: 'copper', unit: 'mg', kind: 'mineral', highlight: false },
  { key: 'vitaminC', unit: 'mg', kind: 'vitamin', highlight: true },
  { key: 'retinol', unit: 'mcg', kind: 'vitamin', highlight: false },
  { key: 're', unit: 'mcg', kind: 'vitamin', highlight: false },
  { key: 'rae', unit: 'mcg', kind: 'vitamin', highlight: false },
  { key: 'thiamine', unit: 'mg', kind: 'vitamin', highlight: false },
  { key: 'riboflavin', unit: 'mg', kind: 'vitamin', highlight: false },
  { key: 'pyridoxine', unit: 'mg', kind: 'vitamin', highlight: false },
  { key: 'niacin', unit: 'mg', kind: 'vitamin', highlight: false },
  { key: 'moisture', unit: '%', kind: 'other', highlight: false },
  { key: 'ash', unit: 'g', kind: 'other', highlight: false },
] as const satisfies readonly {
  key: string;
  unit: ReferenceUnit;
  kind: ReferenceNutrientKind;
  highlight: boolean;
}[];

export type ReferenceNutrientKey = (typeof REFERENCE_NUTRIENTS)[number]['key'];

export const REFERENCE_NUTRIENT_KEYS = REFERENCE_NUTRIENTS.map(
  (n) => n.key,
) as readonly ReferenceNutrientKey[];

/** One food of a reference table; values are per 100 g. */
export interface ReferenceFood {
  code: string;
  name: string;
  group: string;
  values: Record<ReferenceNutrientKey, ReferenceValue>;
}

export interface ReferenceDataset {
  /** Stable id of the source, kept with every food taken from it. */
  source: 'taco';
  version: string;
  citation: string;
  groups: string[];
  foods: ReferenceFood[];
}

export const REFERENCE_SEARCH_LIMIT = 50;

/** Lowercase, no accents, words split on anything that is not a letter or digit. */
export function referenceSearchWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Foods whose name has a word starting with each searched word, in any order
 * ("frango grelhado" finds "Frango, peito, sem pele, grelhado"). Names that
 * start with the first word come first, then shorter names. An empty search
 * lists the chosen group, or nothing.
 */
export function searchReferenceFoods(
  foods: readonly ReferenceFood[],
  { query, group }: { query: string; group?: string | null },
  limit = REFERENCE_SEARCH_LIMIT,
): ReferenceFood[] {
  const wanted = referenceSearchWords(query);
  const inGroup = group ? foods.filter((f) => f.group === group) : foods;
  if (wanted.length === 0) {
    return group ? inGroup.slice(0, limit) : [];
  }
  const ranked = inGroup.flatMap((food) => {
    const words = referenceSearchWords(food.name);
    const matches = wanted.every((w) => words.some((word) => word.startsWith(w)));
    if (!matches) return [];
    const startsWith = words[0]?.startsWith(wanted[0] ?? '') ?? false;
    return [{ food, rank: startsWith ? 0 : 1, length: words.length }];
  });
  ranked.sort(
    (a, b) =>
      a.rank - b.rank || a.length - b.length || a.food.name.localeCompare(b.food.name, 'pt-BR'),
  );
  return ranked.slice(0, limit).map((r) => r.food);
}
