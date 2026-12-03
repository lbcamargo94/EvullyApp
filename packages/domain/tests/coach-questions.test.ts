import { describe, expect, it } from 'vitest';
import {
  buildCoachContext,
  COACH_MODULES,
  COACH_QUESTION_DAYS,
  COACH_QUESTION_IDS,
  coachQuestionAnswer,
  parseLocalDate,
  type CoachContextSources,
} from '../src';

const today = parseLocalDate('2026-12-02');

/** `YYYY-MM-DD`, `offset` days before today. */
function before(offset: number): string {
  return new Date(Date.UTC(2026, 11, 2 - offset)).toISOString().slice(0, 10);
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

const contextOf = (sources: Partial<CoachContextSources>) =>
  buildCoachContext({ ...empty, ...sources }, COACH_MODULES, COACH_QUESTION_DAYS, today);

describe('coach ready-made questions (README §21.6)', () => {
  it('says what is missing when there is nothing to read', () => {
    const context = contextOf({});
    for (const id of COACH_QUESTION_IDS) {
      expect(coachQuestionAnswer(id, context)).toMatch(/^Não há/);
    }
  });

  it('reads the weight pace against the objective', () => {
    const falling = lastDays(70).map((date, i) => ({ date, value: 90 - i * 0.05 }));
    const loss = coachQuestionAnswer(
      'pace',
      contextOf({ objective: 'fat_loss', weights: falling }),
    );
    expect(loss).toContain('a tendência de peso caiu 1,5 kg (−0,4 kg por semana).');
    expect(loss).toContain('Nos 30 dias anteriores, foi de −0,4 kg por semana.');
    expect(loss).toContain('o peso está indo na direção esperada.');
    const gain = coachQuestionAnswer(
      'pace',
      contextOf({ objective: 'muscle_gain', weights: falling }),
    );
    expect(gain).toContain('o peso não está subindo.');
    const recent = lastDays(30).map((date) => ({ date, value: 80 }));
    expect(coachQuestionAnswer('pace', contextOf({ weights: recent }))).toContain(
      'há 30 pesagens, mas não dá para calcular o ritmo',
    );
    const flat = lastDays(40).map((date) => ({ date, value: 80 }));
    const kept = coachQuestionAnswer(
      'pace',
      contextOf({ objective: 'maintenance', weights: flat }),
    );
    expect(kept).toContain('ficou estável (0 kg por semana)');
    expect(kept).toContain('o peso está estável.');
  });

  it('compares nutrition with its targets', () => {
    const day = (date: string) => ({
      date,
      caloriesKcal: 2500,
      proteinG: 120,
      carbohydrateG: 200,
      fatG: 60,
      targetCaloriesKcal: 2000,
      targetProteinG: 150,
      targetCarbohydrateG: null,
      targetFatG: null,
    });
    const answer = coachQuestionAnswer(
      'nutrition',
      contextOf({ nutrition: lastDays(20).map(day) }),
    );
    expect(answer).toContain('a alimentação foi registrada em 20 dias.');
    expect(answer).toContain('Média de 2.500 kcal por dia (125% da meta, acima da faixa de ±10%).');
    expect(answer).toContain('Média de 120 g de proteína por dia (80% da meta, abaixo dela).');
  });

  it('lists habits from the most done', () => {
    const habit = (name: string, n: number) => ({
      name,
      type: 'boolean' as const,
      targetValue: null,
      history: lastDays(n).map((date) => ({ date, value: 1 })),
    });
    const answer = coachQuestionAnswer(
      'habits',
      contextOf({ habits: [habit('Leitura', 3), habit('Água', 25)] }),
    );
    expect(answer.split('\n').slice(1)).toEqual([
      '• Água: 25 de 30 dias (antes: 0).',
      '• Leitura: 3 de 30 dias (antes: 0).',
    ]);
  });

  it('reads sleep against its target and the period before', () => {
    const answer = coachQuestionAnswer(
      'sleep',
      contextOf({
        nights: lastDays(40).map((date) => ({ date, value: 420 })),
        sleepTargetMinutes: 480,
      }),
    );
    expect(answer).toContain(
      'foram 30 noites registradas, com média de 7h00 por noite (88% da meta, abaixo dela).',
    );
    expect(answer).toContain('Nos 30 dias anteriores, a média foi de 7h00 em 10 noites.');
  });
});
