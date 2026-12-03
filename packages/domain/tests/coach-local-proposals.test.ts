import { describe, expect, it } from 'vitest';
import {
  coachPlanSnapshot,
  coachTargetRule,
  coachWorkoutOptions,
  coachWorkoutRule,
  parseLocalDate,
  type DailyWeight,
  type TargetRuleInput,
} from '../src';

const today = parseLocalDate('2026-12-03');

function before(offset: number): string {
  return new Date(Date.UTC(2026, 11, 3 - offset)).toISOString().slice(0, 10);
}

/** Daily weights for the last `n` days, oldest first, changing `perDay` kg a day. */
const weights = (n: number, end: number, perDay: number): DailyWeight[] =>
  Array.from({ length: n }, (_, i) => ({
    date: parseLocalDate(before(n - 1 - i)),
    weightKg: Math.round((end - perDay * (n - 1 - i)) * 100) / 100,
    tagged: false,
  }));

const logged = Array.from({ length: 14 }, (_, i) => before(i));

const base: TargetRuleInput = {
  objective: 'fat_loss',
  band: null,
  target: { caloriesKcal: 2000, proteinG: 150 },
  daily: weights(28, 80, 0),
  loggedDays: logged,
};

describe('coach.target_rule@1 (README §21.6)', () => {
  it('lists every missing precondition', () => {
    const result = coachTargetRule(
      { ...base, target: null, objective: null, daily: [], loggedDays: logged.slice(0, 3) },
      today,
    );
    expect(result.kind).toBe('blocked');
    expect(result.lines).toEqual([
      'Ainda não dá para revisar a meta:',
      'Não há meta nutricional em vigor.',
      'Não há projeto ativo com objetivo.',
      'Calorias registradas em 3 de 7 dias na última semana (o mínimo é 5).',
      'Calorias registradas em 0 de 7 dias na semana anterior (o mínimo é 5).',
      'Falta a tendência de peso das últimas 3 semanas (pesagens em pelo menos 3 de cada 7 dias).',
    ]);
  });

  it('takes 100 kcal off when the weight does not fall in fat loss', () => {
    const result = coachTargetRule(base, today);
    expect(result).toMatchObject({
      kind: 'change',
      choice: { calories: 'minus_100', protein: 'keep' },
    });
    expect(result.lines).toContain('Para perda de gordura, o peso não caiu nas últimas 3 semanas.');
  });

  it('adds 100 kcal when the loss is faster than the band or 1% a week', () => {
    const fast = { ...base, daily: weights(28, 80, -0.2) };
    expect(coachTargetRule(fast, today)).toMatchObject({ choice: { calories: 'plus_100' } });
    const inBand = { ...base, daily: weights(28, 80, -0.07), band: { minKg: -1, maxKg: -0.25 } };
    expect(coachTargetRule(inBand, today).kind).toBe('keep');
    const outOfBand = { ...inBand, band: { minKg: -0.4, maxKg: -0.2 } };
    expect(coachTargetRule(outOfBand, today)).toMatchObject({ choice: { calories: 'plus_100' } });
  });

  it('mirrors the rule for muscle gain and moves maintenance past 0.25% a week', () => {
    const flatGain = { ...base, objective: 'muscle_gain' as const };
    expect(coachTargetRule(flatGain, today)).toMatchObject({ choice: { calories: 'plus_100' } });
    const fastGain = { ...flatGain, daily: weights(28, 80, 0.1) };
    expect(coachTargetRule(fastGain, today)).toMatchObject({ choice: { calories: 'minus_100' } });
    const keep = { ...base, objective: 'maintenance' as const };
    expect(coachTargetRule(keep, today).kind).toBe('keep');
    const rising = { ...keep, daily: weights(28, 80, 0.05) };
    expect(coachTargetRule(rising, today)).toMatchObject({ choice: { calories: 'minus_100' } });
  });

  it('proposes 1.6 g/kg of protein when the target is below it', () => {
    const low = {
      ...base,
      objective: 'recomposition' as const,
      target: { caloriesKcal: 2000, proteinG: 100 },
    };
    const result = coachTargetRule(low, today);
    expect(result).toMatchObject({
      kind: 'change',
      choice: { calories: 'keep', protein: 'per_kg_1_6' },
    });
    expect(result.lines).toContain(
      'Proposta: proteína de 100 g para 128 g (1,6 g por kg da tendência de 80 kg).',
    );
  });
});

describe('coach.workout_rule@1 (README §21.6)', () => {
  const prescription = (minReps: number, maxReps: number) => ({
    sets: 3,
    targetType: 'reps' as const,
    minReps,
    maxReps,
    minSeconds: null,
    maxSeconds: null,
    perSide: false,
    minRir: null,
    maxRir: null,
    minRestSeconds: null,
    maxRestSeconds: null,
    notes: null,
  });
  const snapshot = coachPlanSnapshot({
    id: 'p',
    name: 'ABC',
    days: [
      {
        id: 'd1',
        name: 'A',
        exercises: [
          {
            id: 'pe1',
            exerciseId: 'bench',
            exerciseName: 'Supino',
            muscleGroup: 'chest',
            prescription: prescription(6, 8),
          },
          {
            id: 'pe2',
            exerciseId: 'fly',
            exerciseName: 'Crucifixo',
            muscleGroup: 'chest',
            prescription: prescription(10, 12),
          },
        ],
      },
    ],
  });
  const options = coachWorkoutOptions(snapshot, [
    { id: 'bench', name: 'Supino', muscleGroup: 'chest' },
    { id: 'fly', name: 'Crucifixo', muscleGroup: 'chest' },
    { id: 'press', name: 'Supino inclinado', muscleGroup: 'chest' },
  ]);
  const session = (offset: number, bench: number) => ({
    date: before(offset),
    dayId: 'd1',
    best: new Map([['bench', bench]]),
  });

  it('moves a stalled exercise to the next range and swaps one not done', () => {
    const sessions = [25, 22, 18, 15, 10, 7, 3].map((d) => session(d, 80));
    const result = coachWorkoutRule({ snapshot, options, planSince: before(60), sessions }, today);
    expect(result).toMatchObject({
      kind: 'change',
      choice: [
        { item: 'e1', reps: 'reps_8_10', swap: 'keep' },
        { item: 'e2', reps: 'keep', swap: 't1' },
      ],
    });
    expect(result.lines[2]).toBe(
      'Crucifixo: ficou de fora nas 7 vezes em que o treino A foi feito em 4 semanas. Proposta: trocar por Supino inclinado, do mesmo grupo muscular.',
    );
  });

  it('keeps an exercise whose load went up, and a new plan', () => {
    const sessions = [25, 22, 18, 15, 10, 7, 3].map((d, i) => session(d, 80 + i));
    const result = coachWorkoutRule({ snapshot, options, planSince: before(10), sessions }, today);
    expect(result.kind).toBe('keep');
  });

  it('only swaps an exercise left out of a day that was trained', () => {
    const free = [25, 22, 18, 15, 10, 7, 3].map((d) => ({ ...session(d, 100 - d), dayId: null }));
    const result = coachWorkoutRule(
      { snapshot, options, planSince: before(60), sessions: free },
      today,
    );
    expect(result.kind).toBe('keep');
  });

  it('needs a workout in the last 4 weeks', () => {
    const result = coachWorkoutRule(
      { snapshot, options, planSince: before(60), sessions: [] },
      today,
    );
    expect(result.kind).toBe('blocked');
  });
});
