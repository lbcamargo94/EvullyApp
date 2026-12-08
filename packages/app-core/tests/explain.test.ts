import type { NutritionDay, WeightSummary } from '@evully/contracts';
import { describe, expect, it } from 'vitest';
import { nutrientInputs, trendInputs } from '../src/features/explain/explain';

const point = (date: string, weightKg: number) => ({ date, weightKg, trend: null, tagged: false });

describe('why this number (README §21.6)', () => {
  it('gathers the days of the 7-day moving average', () => {
    const summary = {
      objective: null,
      current: { date: '2026-12-02', weightKg: 80 },
      trend: 80.5,
      start: null,
      change: null,
      trendChange: null,
      series: [
        point('2026-11-25', 82),
        point('2026-11-26', 81),
        point('2026-11-30', 80.5),
        point('2026-12-02', 80),
      ],
    } satisfies WeightSummary;
    const inputs = trendInputs(summary, '2026-12-02');
    expect(inputs).toMatchObject({
      from: '2026-11-26',
      to: '2026-12-02',
      windowDays: 7,
      minDays: 3,
    });
    expect(inputs.days.map((d) => d.date)).toEqual(['2026-11-26', '2026-11-30', '2026-12-02']);
  });

  it('counts only eaten foods against the target in force', () => {
    const log = (consumedAt: string | null) =>
      ({ consumedAt }) as unknown as NutritionDay['logs'][number];
    const day = {
      date: '2026-12-02',
      logs: [log('2026-12-02T10:00:00.000Z'), log('2026-12-02T13:00:00.000Z'), log(null)],
      totals: {
        planned: { caloriesKcal: 500, proteinG: 30, carbohydrateG: 0, fatG: 0 },
        consumed: { caloriesKcal: 1500, proteinG: 90, carbohydrateG: 0, fatG: 0 },
      },
      target: {
        id: 't',
        effectiveFrom: '2026-11-01',
        caloriesKcal: 2000,
        proteinG: 150,
        carbohydrateG: null,
        fatG: null,
        waterMl: null,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      water: { totalMl: 0, logs: [] },
      micronutrients: [],
    } satisfies NutritionDay;
    expect(nutrientInputs(day, 'protein')).toEqual({
      consumed: 90,
      consumedLogs: 2,
      plannedLogs: 1,
      target: 150,
      targetSince: '2026-11-01',
      targetPercent: 60,
    });
    expect(nutrientInputs({ ...day, target: null }, 'calories').targetPercent).toBeNull();
  });
});
