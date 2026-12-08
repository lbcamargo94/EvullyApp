import { describe, expect, it } from 'vitest';
import {
  assertReferenceValuesKept,
  missingRequiredNutrients,
  REFERENCE_NUTRIENT_KEYS,
  referenceFoodDraft,
  scaleReferenceValue,
  referenceSearchWords,
  searchReferenceFoods,
  type ReferenceFood,
  type ReferenceValue,
} from '../src';

function food(code: string, name: string, group = 'Carnes e derivados'): ReferenceFood {
  const values = Object.fromEntries(REFERENCE_NUTRIENT_KEYS.map((k) => [k, null])) as Record<
    (typeof REFERENCE_NUTRIENT_KEYS)[number],
    ReferenceValue
  >;
  return { code, name, group, values };
}

const foods = [
  food('410', 'Frango, peito, sem pele, grelhado'),
  food('409', 'Frango, peito, com pele, assado'),
  food('3', 'Arroz, tipo 1, cozido', 'Cereais e derivados'),
  food('528', 'Arroz carreteiro', 'Alimentos preparados'),
  food('126', 'Maçã, Fuji, com casca, crua', 'Frutas e derivados'),
  food('99', 'Pão, de forma, de milho', 'Cereais e derivados'),
];

describe('reference food search', () => {
  it('ignores accents, case and punctuation', () => {
    expect(referenceSearchWords('Maçã, Fuji')).toEqual(['maca', 'fuji']);
    expect(searchReferenceFoods(foods, { query: 'MACA' }).map((f) => f.code)).toEqual(['126']);
  });

  it('matches every word as a word start, in any order', () => {
    expect(searchReferenceFoods(foods, { query: 'grelhado frango' }).map((f) => f.code)).toEqual([
      '410',
    ]);
    expect(searchReferenceFoods(foods, { query: 'rango' })).toEqual([]);
  });

  it('puts names that start with the first word first, then shorter names', () => {
    const codes = searchReferenceFoods(foods, { query: 'arroz' }).map((f) => f.code);
    expect(codes).toEqual(['528', '3']);
    expect(searchReferenceFoods(foods, { query: 'milho' }).map((f) => f.code)).toEqual(['99']);
  });

  it('filters by group, lists the group on an empty search and nothing otherwise', () => {
    expect(
      searchReferenceFoods(foods, { query: 'arroz', group: 'Cereais e derivados' }).map(
        (f) => f.code,
      ),
    ).toEqual(['3']);
    expect(
      searchReferenceFoods(foods, { query: ' ', group: 'Cereais e derivados' }).map((f) => f.code),
    ).toEqual(['3', '99']);
    expect(searchReferenceFoods(foods, { query: '' })).toEqual([]);
  });

  it('stops at the limit', () => {
    expect(searchReferenceFoods(foods, { query: 'frango' }, 1)).toHaveLength(1);
  });
});

describe('reference values for a quantity', () => {
  it('scales numbers and keeps the other states', () => {
    expect(scaleReferenceValue(32, 150)).toBe(48);
    expect(scaleReferenceValue(0.333, 50)).toBe(0.167);
    expect(scaleReferenceValue('trace', 150)).toBe('trace');
    expect(scaleReferenceValue('not_applicable', 150)).toBe('not_applicable');
    expect(scaleReferenceValue(null, 150)).toBeNull();
  });
});

describe('catalog item from a reference food', () => {
  const chicken = (): ReferenceFood => ({
    ...food('410', 'Frango, peito, sem pele, grelhado'),
    values: {
      ...food('410', '').values,
      energyKcal: 159.2,
      protein: 32.03,
      carbohydrate: 'trace',
      fat: 2.48,
      fiber: 'not_applicable',
      sodium: 50,
    },
  });

  it('is per 100 g with the source, traço and não se aplica as 0', () => {
    expect(referenceFoodDraft(chicken(), 'taco')).toEqual({
      name: 'Frango, peito, sem pele, grelhado',
      brand: null,
      referenceAmount: 100,
      referenceUnit: 'g',
      caloriesKcal: 159.2,
      proteinG: 32,
      carbohydrateG: 0,
      fatG: 2.5,
      fiberG: 0,
      sodiumMg: 50,
      source: 'TACO 4ª ed., nº 410',
    });
  });

  it('keeps fiber and sodium without data empty', () => {
    const f = chicken();
    f.values.fiber = null;
    f.values.sodium = null;
    expect(referenceFoodDraft(f, 'taco')).toMatchObject({ fiberG: null, sodiumMg: null });
  });

  it('refuses a food without energy or a macronutrient', () => {
    const f = chicken();
    f.values.protein = null;
    expect(missingRequiredNutrients(f)).toEqual(['protein']);
    expect(() => referenceFoodDraft(f, 'taco')).toThrow(
      expect.objectContaining({ code: 'reference.missing_macro' }),
    );
  });

  it('lets only the name and brand of the item change', () => {
    const item = referenceFoodDraft(chicken(), 'taco');
    expect(() =>
      assertReferenceValuesKept(item, { ...item, name: 'Frango grelhado', brand: 'Casa' }),
    ).not.toThrow();
    expect(() => assertReferenceValuesKept(item, { ...item, proteinG: 30 })).toThrow(
      expect.objectContaining({ code: 'food.reference_locked' }),
    );
    expect(() => assertReferenceValuesKept(item, { ...item, source: null })).toThrow();
  });
});
