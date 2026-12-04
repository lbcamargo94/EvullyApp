import { describe, expect, it } from 'vitest';
import {
  REFERENCE_NUTRIENT_KEYS,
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
