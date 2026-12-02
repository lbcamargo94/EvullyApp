import { parseLocalDate } from '@evully/domain';
import { describe, expect, it } from 'vitest';
import { isPartialDay, niceAxis, targetStatus, weeklyRows } from '../src/features/charts/scale';

const pt = (n: number, decimals: number) =>
  n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const labels = (axis: ReturnType<typeof niceAxis>) => axis.ticks.map((t) => pt(t, axis.decimals));

describe('niceAxis (README §20.3)', () => {
  it('weight from 85.7 to 91.7 kg uses whole steps', () => {
    const axis = niceAxis([85.7, 91.7]);
    expect(axis.ticks).toEqual([84, 86, 88, 90, 92]);
    expect(axis.domain).toEqual([84, 92]);
  });

  it('waist from 93 to 95.7 cm never repeats a label', () => {
    const axis = niceAxis([93.05, 95.7]);
    expect(new Set(labels(axis)).size).toBe(axis.ticks.length);
    expect(axis.ticks[0]).toBeLessThanOrEqual(93.05);
    expect(axis.ticks.at(-1)).toBeGreaterThanOrEqual(95.7);
  });

  it('negative rates start at zero with even steps', () => {
    const axis = niceAxis([-0.21, -0.75], { fromZero: true });
    expect(axis.ticks).toEqual([-0.8, -0.6, -0.4, -0.2, 0]);
    expect(labels(axis)).toEqual(['-0,8', '-0,6', '-0,4', '-0,2', '0,0']);
  });

  it('sleep minutes get whole-hour steps', () => {
    const axis = niceAxis([400, 570], { fromZero: true, integer: true, scale: 60 });
    expect(axis.ticks.map((t) => t / 60)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it('training volume in thousands uses round steps', () => {
    const axis = niceAxis([7600, 33_100], { fromZero: true });
    expect(axis.ticks).toEqual([0, 10_000, 20_000, 30_000, 40_000]);
  });

  it('counts never get fractions', () => {
    const axis = niceAxis([1, 4], { fromZero: true, integer: true });
    expect(axis.ticks.every(Number.isInteger)).toBe(true);
    expect(axis.decimals).toBe(0);
  });

  it('a single value or no value still gives an axis', () => {
    expect(niceAxis([80]).ticks.length).toBeGreaterThan(1);
    expect(niceAxis([], { fromZero: true }).domain[0]).toBe(0);
    expect(niceAxis([null, undefined, 5]).ticks.length).toBeGreaterThan(1);
  });
});

describe('targetStatus', () => {
  it('is within ±10% of the target', () => {
    expect(targetStatus(2000, 2150)).toBe('within');
    expect(targetStatus(1900, 2150)).toBe('below');
    expect(targetStatus(2400, 2150)).toBe('above');
  });

  it('going over is fine for sleep, steps and cardio', () => {
    expect(targetStatus(12_000, 8000, { overIsFine: true })).toBe('within');
    expect(targetStatus(6000, 8000, { overIsFine: true })).toBe('below');
  });

  it('has no status without a target or a value', () => {
    expect(targetStatus(2000, null)).toBeNull();
    expect(targetStatus(null, 2000)).toBeNull();
  });
});

describe('weeklyRows', () => {
  const today = parseLocalDate('2026-12-02');

  it('averages the days with a value and marks the current week', () => {
    const rows = weeklyRows(
      [
        { date: '2026-11-23', value: 2000, target: 2200 },
        { date: '2026-11-24', value: 1800, target: 2200 },
        { date: '2026-11-25', value: null, target: 2200 },
        { date: '2026-11-30', value: 1500, target: 2100 },
        { date: '2026-12-01', value: null, target: 2100 },
      ],
      today,
    );
    expect(rows).toEqual([
      { date: '2026-11-23', value: 1900, target: 2200, days: 2, partial: false },
      { date: '2026-11-30', value: 1500, target: 2100, days: 1, partial: true },
    ]);
  });

  it('marks today as partial', () => {
    expect(isPartialDay('2026-12-02', today)).toBe(true);
    expect(isPartialDay('2026-12-01', today)).toBe(false);
  });
});
