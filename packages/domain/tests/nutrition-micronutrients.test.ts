import { describe, expect, it } from 'vitest';
import {
  micronutrientAverages,
  micronutrientsFor,
  micronutrientTotals,
  REFERENCE_NUTRIENT_KEYS,
  referenceMicronutrients,
  type FoodNutrients,
  type Micronutrients,
  type ReferenceFood,
  type ReferenceValue,
} from '../src';

const micros = (values: Partial<Micronutrients> = {}): Micronutrients => ({
  cholesterol: null,
  calcium: null,
  iron: null,
  potassium: null,
  magnesium: null,
  zinc: null,
  vitaminC: null,
  ...values,
});

const nutrients = (fiberG: number | null, sodiumMg: number | null): FoodNutrients => ({
  caloriesKcal: 100,
  proteinG: 1,
  carbohydrateG: 1,
  fatG: 1,
  fiberG,
  sodiumMg,
});

const total = (list: ReturnType<typeof micronutrientTotals>, key: string) =>
  list.find((t) => t.key === key);

describe('micronutrients in the records (README §9.10)', () => {
  it('takes the highlighted micronutrients of a reference food, with their states', () => {
    const values = Object.fromEntries(REFERENCE_NUTRIENT_KEYS.map((k) => [k, 1])) as Record<
      (typeof REFERENCE_NUTRIENT_KEYS)[number],
      ReferenceValue
    >;
    const food: ReferenceFood = {
      code: '182',
      name: 'Banana',
      group: 'Frutas',
      values: { ...values, cholesterol: 'not_applicable', vitaminC: null, zinc: 'trace' },
    };
    expect(referenceMicronutrients(food)).toEqual(
      micros({
        cholesterol: 'not_applicable',
        calcium: 1,
        iron: 1,
        potassium: 1,
        magnesium: 1,
        zinc: 'trace',
        vitaminC: null,
      }),
    );
  });

  it('scales to the logged quantity and keeps the states', () => {
    const per100 = micros({ calcium: 8, zinc: 'trace' });
    expect(micronutrientsFor(per100, 100, 150)).toMatchObject({
      calcium: 12,
      zinc: 'trace',
      iron: null,
    });
    expect(micronutrientsFor(undefined, 100, 150)).toBeNull();
  });

  it('adds up the items, counts those without data and never turns them into zero', () => {
    const totals = micronutrientTotals([
      { nutrients: nutrients(2, 1), micronutrients: micros({ calcium: 12, zinc: 'trace' }) },
      { nutrients: nutrients(null, 300), micronutrients: null },
      { nutrients: nutrients(1.5, 4), micronutrients: micros({ calcium: 5.5, zinc: 0.3 }) },
    ]);
    expect(total(totals, 'fiber')).toEqual({ key: 'fiber', total: 3.5, missing: 1 });
    expect(total(totals, 'sodium')).toEqual({ key: 'sodium', total: 305, missing: 0 });
    expect(total(totals, 'calcium')).toEqual({ key: 'calcium', total: 17.5, missing: 1 });
    expect(total(totals, 'zinc')).toEqual({ key: 'zinc', total: 0.3, missing: 1 });
    expect(total(totals, 'vitaminC')).toEqual({ key: 'vitaminC', total: null, missing: 3 });
    expect(micronutrientTotals([]).every((t) => t.total === null && t.missing === 0)).toBe(true);
  });

  it('averages the days with data and flags the period as incomplete', () => {
    const day = (calcium: number | null, missing: number) => ({
      micronutrients: [{ key: 'calcium' as const, total: calcium, missing }],
    });
    const calciumOf = (list: ReturnType<typeof micronutrientAverages>) =>
      list.find((a) => a.key === 'calcium');
    expect(calciumOf(micronutrientAverages([day(100, 0), day(200, 0)]))).toEqual({
      key: 'calcium',
      average: 150,
      incomplete: false,
    });
    expect(calciumOf(micronutrientAverages([day(100, 0), day(null, 2)]))).toEqual({
      key: 'calcium',
      average: 100,
      incomplete: true,
    });
  });
});
