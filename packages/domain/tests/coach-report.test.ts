import { describe, expect, it } from 'vitest';
import {
  buildCoachContext,
  buildCoachReport,
  COACH_MODULES,
  parseLocalDate,
  type CoachContextSources,
} from '../src';

const today = parseLocalDate('2026-12-03');
const before = (offset: number) =>
  new Date(Date.UTC(2026, 11, 3 - offset)).toISOString().slice(0, 10);
const lastDays = (n: number) => Array.from({ length: n }, (_, i) => before(n - 1 - i));

const empty: CoachContextSources = {
  objective: 'fat_loss',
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

const result = (analyteName: string, value: number, min: number | null, max: number | null) => ({
  analyteCode: null,
  analyteName,
  value,
  unit: 'mg/dL',
  referenceMin: min,
  referenceMax: max,
  referenceText: null,
});

describe('report for the professional (README §21.6)', () => {
  const context = buildCoachContext(
    {
      ...empty,
      weights: lastDays(70).map((date, i) => ({ date, value: 90 - i * 0.05 })),
      nutrition: lastDays(20).map((date) => ({
        date,
        caloriesKcal: 2500,
        proteinG: 120,
        carbohydrateG: 250,
        fatG: 80,
        targetCaloriesKcal: 2000,
        targetProteinG: 150,
        targetCarbohydrateG: null,
        targetFatG: null,
        micronutrients: [
          { key: 'fiber' as const, total: 24.5, missing: 0 },
          { key: 'sodium' as const, total: 2100, missing: 1 },
          { key: 'calcium' as const, total: null, missing: 3 },
        ],
      })),
    },
    ['body', 'nutrition'],
    30,
    today,
  );

  it('opens with what changed, what is off target and the questions', () => {
    const report = buildCoachReport({
      profileName: 'Lucas',
      today: '2026-12-03',
      context,
      exams: null,
      questions: ['Posso aumentar o cardio?'],
    });
    expect(report).toMatchObject({
      objective: 'Perda de gordura',
      period: 'Últimos 30 dias: 04/11/2026 a 03/12/2026',
      generatedOn: '03/12/2026',
      questions: ['Posso aumentar o cardio?'],
      exam: null,
    });
    expect(report.changes[0]).toMatch(/^Tendência de peso caiu 1,5 kg no período/);
    expect(report.offTarget).toEqual([
      'Calorias médias em 125% da meta (fora da faixa de ±10%).',
      'Proteína média em 80% da meta.',
    ]);
    expect(report.sections.map((s) => s.title)).toEqual([
      'Corpo',
      'Alimentação (média por dia registrado)',
    ]);
    expect(report.sections[1]?.rows[1]).toEqual({
      label: 'Calorias',
      current: '2.500 kcal (125% da meta)',
      previous: '—',
    });
    // README §9.10: micronutrient means, marked when some food eaten had no data.
    expect(report.sections[1]?.rows.slice(5)).toEqual([
      { label: 'Fibra', current: '24,5 g', previous: '—' },
      { label: 'Sódio', current: '2.100 mg (incompleto)', previous: '—' },
      { label: 'Cálcio', current: '—', previous: '—' },
      { label: 'Ferro', current: '—', previous: '—' },
      { label: 'Potássio', current: '—', previous: '—' },
    ]);
  });

  it('lists only the results outside the range of the latest exam, when marked', () => {
    const exams = [
      {
        collectedOn: '2026-11-20',
        laboratory: 'Lab',
        results: [result('Glicose', 110, 70, 99), result('Colesterol', 150, null, 190)],
      },
      { collectedOn: '2026-05-01', laboratory: null, results: [result('Glicose', 130, 70, 99)] },
    ];
    const report = buildCoachReport({
      profileName: 'Lucas',
      today: '2026-12-03',
      context: buildCoachContext(empty, COACH_MODULES, 30, today),
      exams,
      questions: [],
    });
    expect(report.exam).toEqual({
      collectedOn: '20/11/2026',
      laboratory: 'Lab',
      total: 2,
      outOfRange: [{ name: 'Glicose', value: '110 mg/dL', range: '70 a 99 mg/dL', flag: 'above' }],
    });
    expect(report.offTarget).toContain(
      '1 marcador fora da faixa de referência no exame de 20/11/2026.',
    );
    const none = buildCoachReport({
      profileName: 'Lucas',
      today: '2026-12-03',
      context,
      exams: [],
      questions: [],
    });
    expect(none.exam).toBe('missing');
  });
});
