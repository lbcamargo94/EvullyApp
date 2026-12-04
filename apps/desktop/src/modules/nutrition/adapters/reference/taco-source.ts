import {
  REFERENCE_NUTRIENT_KEYS,
  type ReferenceDataset,
  type ReferenceNutrientKey,
  type ReferenceValue,
} from '@evully/domain';
import type { NutritionReferenceSource } from '../../ports/reference-source';
import raw from './taco-4.json';

/** The file written by scripts/build-taco.mjs: values in `nutrients` order. */
interface TacoFile {
  source: 'taco';
  version: string;
  citation: string;
  nutrients: string[];
  groups: string[];
  foods: { code: string; name: string; group: number; values: (number | 'tr' | 'na' | null)[] }[];
}

const state = (v: number | 'tr' | 'na' | null): ReferenceValue =>
  v === 'tr' ? 'trace' : v === 'na' ? 'not_applicable' : v;

/** Builds the dataset once; checks the file has exactly the expected nutrients. */
export function tacoDataset(file: TacoFile = raw as TacoFile): ReferenceDataset {
  const index = new Map(file.nutrients.map((key, i) => [key, i]));
  if (
    index.size !== REFERENCE_NUTRIENT_KEYS.length ||
    REFERENCE_NUTRIENT_KEYS.some((key) => !index.has(key))
  ) {
    throw new Error('TACO dataset nutrients do not match the domain');
  }
  return {
    source: file.source,
    version: file.version,
    citation: file.citation,
    groups: file.groups,
    foods: file.foods.map((f) => ({
      code: f.code,
      name: f.name,
      group: file.groups[f.group] ?? '',
      values: Object.fromEntries(
        REFERENCE_NUTRIENT_KEYS.map((key) => [key, state(f.values[index.get(key) ?? -1] ?? null)]),
      ) as Record<ReferenceNutrientKey, ReferenceValue>,
    })),
  };
}

let cached: ReferenceDataset | undefined;

export const tacoReference: NutritionReferenceSource = {
  dataset: () => (cached ??= tacoDataset()),
};
