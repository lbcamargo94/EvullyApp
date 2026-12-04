import { referenceDatasetSchema, referenceNutrientKeySchema } from '@evully/contracts';
import { REFERENCE_NUTRIENT_KEYS, searchReferenceFoods } from '@evully/domain';
import { describe, expect, it } from 'vitest';
import { tacoDataset } from '../src/modules/nutrition/adapters/reference/taco-source';
import { createTestApp } from './helpers';

describe('nutrition reference (README §9.10)', () => {
  it('ships the whole TACO, valid for the contract, with source and version', async () => {
    const app = await createTestApp();
    const dataset = referenceDatasetSchema.parse(
      await app.handlers['nutrition-reference:dataset'](undefined),
    );
    expect(dataset.source).toBe('taco');
    expect(dataset.version).toContain('4ª edição');
    expect(dataset.citation).toContain('NEPA/UNICAMP');
    expect(dataset.foods).toHaveLength(597);
    expect(dataset.groups).toHaveLength(15);
    expect(new Set(dataset.foods.map((f) => f.code)).size).toBe(597);
    expect(dataset.foods.every((f) => dataset.groups.includes(f.group))).toBe(true);
  });

  it('has the same nutrients in the contract, the domain and the file', () => {
    expect([...referenceNutrientKeySchema.options].sort()).toEqual(
      [...REFERENCE_NUTRIENT_KEYS].sort(),
    );
    expect(() =>
      tacoDataset({
        source: 'taco',
        version: 'x',
        citation: 'x',
        nutrients: ['energyKcal'],
        groups: [],
        foods: [],
      }),
    ).toThrow(/nutrients/);
  });

  it('keeps each value state instead of turning it into zero', () => {
    const { foods } = tacoDataset();
    const byCode = (code: string) => foods.find((f) => f.code === code);
    const chicken = byCode('410');
    expect(chicken?.name).toBe('Frango, peito, sem pele, grelhado');
    expect(chicken?.values.protein).toBeCloseTo(32.0, 1);
    expect(chicken?.values.fiber).toBe('not_applicable');
    expect(chicken?.values.manganese).toBe('trace');
    expect(chicken?.values.vitaminC).toBeNull();
    // Rice cooked: no vitamin C analysis, so "sem dado", not 0.
    expect(byCode('3')?.values.vitaminC).toBeNull();
    // Carbohydrate by difference a little below zero is read as traço.
    expect(byCode('288')?.values.carbohydrate).toBe('trace');
    // The spreadsheet's ",0,02" for this beef's B6 is read as 0.02.
    expect(byCode('373')?.values.pyridoxine).toBe(0.02);
  });

  it('finds foods by words in any order, without accents', () => {
    const { foods } = tacoDataset();
    const names = searchReferenceFoods(foods, { query: 'frango grelhado' }).map((f) => f.name);
    expect(names).toContain('Frango, peito, sem pele, grelhado');
    expect(searchReferenceFoods(foods, { query: 'feijao' }).length).toBeGreaterThan(3);
  });
});
