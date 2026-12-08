import {
  referenceDatasetSchema,
  referenceNutrientKeySchema,
  type FoodDto,
  type FoodInput,
} from '@evully/contracts';
import { REFERENCE_NUTRIENT_KEYS, searchReferenceFoods } from '@evully/domain';
import { describe, expect, it } from 'vitest';
import { tacoDataset } from '../src/modules/nutrition/adapters/reference/taco-source';
import { createTestApp, fixedClock } from './helpers';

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

/** The editable fields of a catalog food. */
const inputOf = (food: FoodDto): FoodInput => ({
  name: food.name,
  brand: food.brand,
  referenceAmount: food.referenceAmount,
  referenceUnit: food.referenceUnit,
  caloriesKcal: food.caloriesKcal,
  proteinG: food.proteinG,
  carbohydrateG: food.carbohydrateG,
  fatG: food.fatG,
  fiberG: food.fiberG,
  sodiumMg: food.sodiumMg,
  source: food.source,
});

describe('"Usar este alimento" (README §9.10)', () => {
  const setup = () => createTestApp(fixedClock('2026-12-07T12:00:00.000Z', '2026-12-07'));

  it('creates the catalog item per 100 g with source and code, once', async () => {
    const app = await setup();
    const { handlers } = app;
    const first = await handlers['foods:use-reference']({ code: '410' });
    expect(first.created).toBe(true);
    expect(first.food).toMatchObject({
      name: 'Frango, peito, sem pele, grelhado',
      brand: null,
      referenceAmount: 100,
      referenceUnit: 'g',
      proteinG: 32,
      fiberG: 0, // não se aplica
      source: 'TACO 4ª ed., nº 410',
      referenceSource: 'taco',
      referenceCode: '410',
    });
    const again = await handlers['foods:use-reference']({ code: '410' });
    expect(again).toEqual({ food: first.food, created: false });
    expect(await handlers['foods:list'](undefined)).toHaveLength(1);
    await app.dispose();
  });

  it('refuses a food without energy or a macronutrient, and unknown codes', async () => {
    const app = await setup();
    // Leite, de vaca, integral: no centesimal composition in the TACO.
    await expect(app.handlers['foods:use-reference']({ code: '458' })).rejects.toMatchObject({
      code: 'reference.missing_macro',
    });
    await expect(app.handlers['foods:use-reference']({ code: '9999' })).rejects.toMatchObject({
      code: 'reference.not_found',
    });
    expect(await app.handlers['foods:list'](undefined)).toEqual([]);
    await app.dispose();
  });

  it('keeps the values of the item; the name and brand can change', async () => {
    const app = await setup();
    const { handlers } = app;
    const { food } = await handlers['foods:use-reference']({ code: '3' });
    const { id } = food;
    const input = inputOf(food);
    const renamed = await handlers['foods:update']({ ...input, id, name: 'Arroz da casa' });
    expect(renamed).toMatchObject({ name: 'Arroz da casa', referenceCode: '3' });
    await expect(
      handlers['foods:update']({ ...input, id, caloriesKcal: input.caloriesKcal + 10 }),
    ).rejects.toMatchObject({ code: 'food.reference_locked' });
    // Renamed, it is still the same reference food: no second item.
    expect(await handlers['foods:use-reference']({ code: '3' })).toMatchObject({
      food: { id },
      created: false,
    });
    await app.dispose();
  });

  it('creates a new item after the old one was removed, and warns on a name in use', async () => {
    const app = await setup();
    const { handlers } = app;
    const { food } = await handlers['foods:use-reference']({ code: '182' });
    await handlers['foods:remove']({ id: food.id });
    const next = await handlers['foods:use-reference']({ code: '182' });
    expect(next.created).toBe(true);
    expect(next.food.id).not.toBe(food.id);

    await handlers['foods:remove']({ id: next.food.id });
    await handlers['foods:create']({ ...inputOf(next.food), source: null });
    await expect(handlers['foods:use-reference']({ code: '182' })).rejects.toMatchObject({
      code: 'food.duplicate',
    });
    await app.dispose();
  });
});

describe('micronutrients in the records (README §9.10)', () => {
  it('copies them into the log, adds up the consumed ones and marks what is missing', async () => {
    const app = await createTestApp(fixedClock('2026-12-07T12:00:00.000Z', '2026-12-07'));
    const { handlers } = app;
    const person = { birthDate: null, sex: null, heightCm: null };
    const lucas = await handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await handlers['profiles:create']({ ...person, name: 'Ana' });
    const { food: banana } = await handlers['foods:use-reference']({ code: '182' });
    expect(banana.micronutrients).toMatchObject({
      cholesterol: 'not_applicable',
      calcium: 7.563,
      vitaminC: 21.59,
    });
    const typed = await handlers['foods:create']({
      ...inputOf(banana),
      name: 'Pão caseiro',
      fiberG: null,
      sodiumMg: 200,
      source: null,
    });
    const add = (foodId: string, quantity: number) =>
      handlers['nutrition:add']({
        profileId: lucas.id,
        logDate: '2026-12-07',
        mealType: 'breakfast',
        mealName: null,
        foodId,
        quantity,
      });
    await add(banana.id, 120);
    const day = await add(typed.id, 50);
    const [bananaLog, breadLog] = day.logs;
    expect(bananaLog?.micronutrients).toMatchObject({ calcium: 9.076, zinc: 0.176 });
    expect(breadLog?.micronutrients).toBeNull();
    // Nothing consumed yet: nothing to add up.
    expect(day.micronutrients.every((m) => m.total === null && m.missing === 0)).toBe(true);

    const eaten = await handlers['nutrition:set-meal-consumed']({
      profileId: lucas.id,
      date: '2026-12-07',
      mealType: 'breakfast',
      mealName: null,
      consumed: true,
    });
    const total = (key: string) => eaten.micronutrients.find((m) => m.key === key);
    expect(total('calcium')).toEqual({ key: 'calcium', total: 9.08, missing: 1 });
    expect(total('cholesterol')).toEqual({ key: 'cholesterol', total: 0, missing: 1 });
    expect(total('sodium')).toEqual({ key: 'sodium', total: 100, missing: 0 });
    expect(total('fiber')).toEqual({ key: 'fiber', total: 2.4, missing: 1 });

    const [history] = await handlers['nutrition:history']({ profileId: lucas.id });
    expect(history?.micronutrients).toEqual(eaten.micronutrients);
    expect(await handlers['nutrition:history']({ profileId: ana.id })).toEqual([]);
    await app.dispose();
  });
});
