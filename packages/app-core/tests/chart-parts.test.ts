import { describe, expect, it } from 'vitest';
import { foldParts, macroShares, partsOf, wholePercents } from '../src/features/charts/parts';

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

describe('wholePercents (README §20.3)', () => {
  it('always adds up to 100', () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(sum(wholePercents([2, 3, 5, 7, 11]))).toBe(100);
  });

  it('gives 0% to nothing and to negatives', () => {
    expect(wholePercents([0, 0])).toEqual([0, 0]);
    expect(wholePercents([5, 0, -2])).toEqual([100, 0, 0]);
  });
});

describe('partsOf and foldParts', () => {
  const items = [
    { key: 'walk', label: 'Caminhada', value: 120 },
    { key: 'run', label: 'Corrida', value: 90 },
    { key: 'bike', label: 'Bike', value: 60 },
    { key: 'swim', label: 'Natação', value: 20 },
    { key: 'other_custom', label: 'Remo', value: 10 },
    { key: 'none', label: 'Nada', value: 0 },
  ];

  it('drops empty items and sorts the largest first', () => {
    const parts = partsOf(items);
    expect(parts.map((p) => p.key)).toEqual(['walk', 'run', 'bike', 'swim', 'other_custom']);
    expect(sum(parts.map((p) => p.percent))).toBe(100);
  });

  it('folds anything past three into "Outros"', () => {
    const parts = foldParts(items, 'Outros');
    expect(parts.map((p) => [p.key, p.value])).toEqual([
      ['walk', 120],
      ['run', 90],
      ['bike', 60],
      ['other', 30],
    ]);
    expect(parts.map((p) => p.percent)).toEqual([40, 30, 20, 10]);
  });

  it('keeps up to three parts as they are', () => {
    expect(foldParts(items.slice(0, 2), 'Outros').map((p) => p.key)).toEqual(['walk', 'run']);
  });
});

describe('macroShares', () => {
  it('uses 4, 4 and 9 kcal per gram, in a fixed order', () => {
    const parts = macroShares({ proteinG: 150, carbohydrateG: 200, fatG: 60 });
    expect(parts).toEqual([
      { key: 'proteinG', grams: 150, kcal: 600, percent: 31 },
      { key: 'carbohydrateG', grams: 200, kcal: 800, percent: 41 },
      { key: 'fatG', grams: 60, kcal: 540, percent: 28 },
    ]);
  });

  it('is null when nothing was eaten', () => {
    expect(macroShares({ proteinG: 0, carbohydrateG: 0, fatG: 0 })).toBeNull();
  });
});
