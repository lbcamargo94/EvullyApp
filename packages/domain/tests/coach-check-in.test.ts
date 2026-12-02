import { describe, expect, it } from 'vitest';
import {
  buildCoachContext,
  COACH_CHECKIN_VERSION,
  COACH_MODULES,
  coachCheckIn,
  coachCheckInText,
  coachCheckInTitle,
  parseLocalDate,
  type CoachContextSources,
} from '../src';

const today = parseLocalDate('2026-12-02');

/** `YYYY-MM-DD`, `offset` days before today. */
function before(offset: number): string {
  const d = new Date(Date.UTC(2026, 11, 2 - offset));
  return d.toISOString().slice(0, 10);
}

const lastDays = (n: number) => Array.from({ length: n }, (_, i) => before(n - 1 - i));

const empty: CoachContextSources = {
  objective: null,
  weights: [],
  measurements: [],
  sessions: [],
  plans: [],
  nutrition: [],
  nights: [],
  sleepTargetMinutes: null,
  cardio: [],
  cardioTargetMinutes: null,
  steps: null,
  stepsTarget: null,
  habits: [],
};

const checkInOf = (sources: Partial<CoachContextSources>) =>
  coachCheckIn(buildCoachContext({ ...empty, ...sources }, COACH_MODULES, 7, today));

const keys = (items: { key: string }[]) => items.map((i) => i.key);

describe('coach weekly check-in (README §21.6)', () => {
  it('lists what was not recorded when there is nothing', () => {
    const checkIn = checkInOf({});
    expect(checkIn.version).toBe(COACH_CHECKIN_VERSION);
    expect(checkIn.good).toEqual([]);
    expect(checkIn.attention).toEqual([]);
    expect(keys(checkIn.missing)).toEqual(['weight', 'nutrition', 'training', 'sleep']);
  });

  it('reads the weight trend against the objective', () => {
    const falling = lastDays(30).map((date, i) => ({ date, value: 85 - i * 0.05 }));
    const loss = checkInOf({ objective: 'fat_loss', weights: falling });
    expect(loss.good.find((i) => i.key === 'weight')?.text).toMatch(/^A tendência de peso caiu/);
    const gain = checkInOf({ objective: 'muscle_gain', weights: falling });
    expect(keys(gain.attention)).toContain('weight');
    const flat = lastDays(30).map((date) => ({ date, value: 80 }));
    expect(keys(checkInOf({ objective: 'fat_loss', weights: flat }).attention)).toContain('weight');
    expect(keys(checkInOf({ objective: 'maintenance', weights: flat }).good)).toContain('weight');
  });

  it('compares calories within ±10% and protein from 90% of the target', () => {
    const day = (date: string, caloriesKcal: number, proteinG: number) => ({
      date,
      caloriesKcal,
      proteinG,
      carbohydrateG: 200,
      fatG: 60,
      targetCaloriesKcal: 2000,
      targetProteinG: 150,
      targetCarbohydrateG: null,
      targetFatG: null,
    });
    const onTarget = checkInOf({ nutrition: lastDays(7).map((d) => day(d, 2100, 140)) });
    expect(keys(onTarget.good)).toEqual(['calories', 'protein']);
    expect(onTarget.good[0]?.text).toBe('Calorias dentro da meta (105% da meta).');
    const low = checkInOf({ nutrition: lastDays(5).map((d) => day(d, 1500, 100)) });
    expect(low.attention.map((i) => i.text)).toEqual([
      'Calorias abaixo da meta (75% da meta).',
      'Proteína abaixo da meta (67% da meta).',
    ]);
    const few = checkInOf({ nutrition: lastDays(2).map((d) => day(d, 2000, 150)) });
    expect(few.missing.find((i) => i.key === 'nutrition')?.text).toBe(
      'Alimentação registrada em 2 de 7 dias.',
    );
  });

  it('reads sleep against its target and habits by days done', () => {
    const checkIn = checkInOf({
      nights: lastDays(7).map((date) => ({ date, value: 450 })),
      sleepTargetMinutes: 480,
      habits: [
        {
          name: 'Água',
          type: 'boolean',
          targetValue: null,
          history: lastDays(6).map((date) => ({ date, value: 1 })),
        },
        {
          name: 'Leitura',
          type: 'boolean',
          targetValue: null,
          history: lastDays(1).map((date) => ({ date, value: 1 })),
        },
      ],
    });
    expect(checkIn.good.map((i) => i.text)).toEqual([
      'Média de 7h30 de sono por noite (94% da meta).',
      'Água: 6 de 7 dias.',
    ]);
    expect(checkIn.attention.map((i) => i.text)).toEqual(['Leitura: 1 de 7 dias.']);
  });

  it('only reads the modules sent', () => {
    const context = buildCoachContext(empty, ['sleep'], 7, today);
    expect(keys(coachCheckIn(context).missing)).toEqual(['sleep']);
  });

  it('writes three titled parts and a dated title', () => {
    const text = coachCheckInText(checkInOf({}));
    expect(text).toContain('O que foi bem\nNada a destacar.');
    expect(text).toContain('O que faltou registrar\n• Nenhuma pesagem nos últimos 7 dias.');
    expect(coachCheckInTitle({ from: '2026-11-26', to: '2026-12-02' })).toBe(
      'Check-in da semana · 26/11 a 02/12',
    );
  });
});
