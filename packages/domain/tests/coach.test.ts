import { describe, expect, it } from 'vitest';
import {
  buildCoachContext,
  COACH_CHAT_INSTRUCTIONS,
  COACH_SUMMARY_DAYS,
  COACH_SUMMARY_INSTRUCTIONS,
  coachConversationTitle,
  coachHistory,
  coachInstructionsFor,
  coachSummaryQuestion,
  coachSummaryTitle,
  COACH_PROPOSAL_INSTRUCTIONS,
  coachProposalFormat,
  coachProposalTitle,
  coachTargetOptions,
  pickCoachTarget,
  COACH_MAX_RECORDS,
  COACH_MODULES,
  openAiChatModels,
  parseLocalDate,
  usageTotals,
  type CoachContextSources,
} from '../src';

describe('coach target proposals (README §21.5, §22)', () => {
  it('offers fixed calorie steps and protein per kg of the average weight', () => {
    const options = coachTargetOptions({ caloriesKcal: 2200, proteinG: 150 }, 81.4);
    expect(options.calories).toEqual([
      { id: 'minus_300', value: 1900 },
      { id: 'minus_200', value: 2000 },
      { id: 'minus_100', value: 2100 },
      { id: 'keep', value: 2200 },
      { id: 'plus_100', value: 2300 },
      { id: 'plus_200', value: 2400 },
      { id: 'plus_300', value: 2500 },
    ]);
    expect(options.protein).toEqual([
      { id: 'keep', value: 150 },
      { id: 'per_kg_1_6', value: 130 },
      { id: 'per_kg_2_0', value: 163 },
      { id: 'per_kg_2_2', value: 179 },
    ]);
  });

  it('keeps only valid options: no weight means only "keep" for protein', () => {
    const options = coachTargetOptions({ caloriesKcal: 250, proteinG: 0 }, null);
    expect(options.calories.map((o) => o.value)).toEqual([50, 150, 250, 350, 450, 550]);
    expect(options.protein).toEqual([{ id: 'keep', value: 0 }]);
  });

  it('turns the chosen ids into values and refuses anything else', () => {
    const options = coachTargetOptions({ caloriesKcal: 2200, proteinG: 150 }, 80);
    expect(pickCoachTarget(options, { calories: 'minus_200', protein: 'per_kg_2_0' })).toEqual({
      caloriesKcal: 2000,
      proteinG: 160,
    });
    expect(() => pickCoachTarget(options, { calories: 'minus_500', protein: 'keep' })).toThrow(
      expect.objectContaining({ code: 'coach.proposal_option' }),
    );
  });

  it('asks for a strict answer with only the offered ids', () => {
    const options = coachTargetOptions({ caloriesKcal: 2200, proteinG: 150 }, null);
    const format = coachProposalFormat(options);
    expect(format.schema.additionalProperties).toBe(false);
    expect(format.schema.properties.protein.enum).toEqual(['keep']);
    expect(coachProposalTitle('2026-12-01')).toBe('Proposta de meta · 01/12');
    expect(COACH_PROPOSAL_INSTRUCTIONS.startsWith(COACH_CHAT_INSTRUCTIONS)).toBe(true);
    expect(coachInstructionsFor('coach.proposal@1')).toBe(COACH_PROPOSAL_INSTRUCTIONS);
  });
});

describe('coach summaries (README §21.5)', () => {
  it('covers the last 7 or 30 days and names the days in the title', () => {
    expect(COACH_SUMMARY_DAYS).toEqual({ week: 7, month: 30 });
    expect(coachSummaryTitle('week', { from: '2026-11-24', to: '2026-11-30' })).toBe(
      'Resumo da semana · 24/11 a 30/11',
    );
    expect(coachSummaryTitle('month', { from: '2026-11-01', to: '2026-11-30' })).toBe(
      'Resumo do mês · 01/11 a 30/11',
    );
    expect(coachSummaryQuestion('month')).toBe('Faça o resumo do meu mês.');
  });

  it('keeps the chat rules and finds the instructions of each recorded version', () => {
    expect(COACH_SUMMARY_INSTRUCTIONS.startsWith(COACH_CHAT_INSTRUCTIONS)).toBe(true);
    expect(COACH_SUMMARY_INSTRUCTIONS).toContain('O que faltou registrar');
    expect(coachInstructionsFor('coach.chat@1')).toBe(COACH_CHAT_INSTRUCTIONS);
    expect(coachInstructionsFor('coach.summary@1')).toBe(COACH_SUMMARY_INSTRUCTIONS);
    expect(coachInstructionsFor('coach.other@9')).toBeNull();
  });
});

describe('coach models (README §21.5)', () => {
  it('keeps only chat models, without dated snapshots, sorted', () => {
    expect(
      openAiChatModels([
        'gpt-5.5',
        'gpt-5.5-2026-03-01',
        'gpt-4o-audio-preview',
        'gpt-realtime',
        'gpt-image-1',
        'text-embedding-3-small',
        'omni-moderation-latest',
        'whisper-1',
        'dall-e-3',
        'o3',
        'gpt-5-mini',
        'gpt-10',
        'gpt-5.5',
        'davinci-002',
      ]),
    ).toEqual(['gpt-5-mini', 'gpt-5.5', 'gpt-10', 'o3']);
    expect(openAiChatModels([])).toEqual([]);
  });
});

describe('coach usage (README §21.4)', () => {
  const call = (createdAt: string, ok = true, input: number | null = 10, output = 5) => ({
    createdAt,
    ok,
    inputTokens: input,
    outputTokens: output,
  });

  it('sums the calls of a period, counting missing tokens as zero', () => {
    const calls = [
      call('2026-10-31T23:59:59.000Z'),
      call('2026-11-01T00:00:00.000Z'),
      call('2026-11-15T10:00:00.000Z', false, null, 0),
      call('2026-11-30T12:00:00.000Z', true, 100, 50),
      call('2026-12-01T00:00:00.000Z'),
    ];
    expect(usageTotals(calls, '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')).toEqual({
      calls: 3,
      failed: 1,
      inputTokens: 110,
      outputTokens: 55,
    });
    expect(usageTotals([], 'a', 'b')).toEqual({
      calls: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
    });
  });
});

describe('coach context (README §21.3)', () => {
  const today = parseLocalDate('2026-11-30');
  const sources: CoachContextSources = {
    objective: 'fat_loss',
    weights: [
      { date: '2026-11-20', value: 81 },
      { date: '2026-11-25', value: 80.6 },
      { date: '2026-11-29', value: 80.2 },
    ],
    measurements: [
      { name: 'Cintura', points: [{ date: '2026-11-28', value: 88 }] },
      { name: 'Coxa', points: [{ date: '2025-01-01', value: 60 }] },
    ],
    sessions: [
      {
        date: '2026-11-27',
        exercises: [
          {
            exerciseId: 'e1',
            name: 'Supino reto',
            muscleGroup: 'chest',
            volumeKg: 1200,
            completedSets: 3,
            loadedSets: [{ weightKg: 40, repetitions: 10 }],
          },
        ],
      },
    ],
    plans: [],
    nutrition: [],
    nights: [{ date: '2026-11-29', value: 420 }],
    sleepTargetMinutes: 480,
    cardio: [],
    cardioTargetMinutes: null,
    steps: null,
    stepsTarget: null,
    habits: [{ name: 'Água', type: 'boolean', targetValue: null, history: [] }],
  };

  it('sends only the chosen modules, with the two windows', () => {
    const context = buildCoachContext(sources, ['body', 'sleep'], 7, today);
    expect(Object.keys(context).sort()).toEqual(
      ['body', 'days', 'objective', 'ranges', 'sleep', 'today', 'version'].sort(),
    );
    expect(context.ranges).toEqual({
      current: { from: '2026-11-24', to: '2026-11-30' },
      previous: { from: '2026-11-17', to: '2026-11-23' },
    });
    expect(context.sleep?.current).toEqual({ nights: 1, averageMinutes: 420, targetPercent: 88 });
  });

  it('leaves out measurements without records in either window', () => {
    const context = buildCoachContext(sources, ['body'], 7, today);
    expect(context.body?.measurements.map((m) => m.name)).toEqual(['Cintura']);
  });

  it('sends training without exercise ids', () => {
    const context = buildCoachContext(sources, ['training'], 7, today);
    expect(context.training?.current.workouts).toBe(1);
    expect(JSON.stringify(context)).not.toContain('e1');
  });

  it('never carries health exams, whatever is chosen', () => {
    const context = buildCoachContext(sources, COACH_MODULES, 30, today);
    expect(JSON.stringify(context)).not.toMatch(/exam|analyte|marker/i);
  });

  it('titles a conversation from its first question', () => {
    expect(coachConversationTitle('  Como   foi\nmeu treino?  ')).toBe('Como foi meu treino?');
    expect(coachConversationTitle('a'.repeat(80))).toHaveLength(60);
  });

  it('keeps only the last earlier messages', () => {
    expect(coachHistory([1, 2, 3, 4], 2)).toEqual([3, 4]);
    expect(coachHistory([1, 2], 0)).toEqual([]);
  });
});

describe('coach context training records (README §21.3)', () => {
  it('sends the latest record of each exercise, capped, with the count of all', () => {
    const exercise = (id: string, weightKg: number) => ({
      exerciseId: id,
      name: `Exercício ${id}`,
      muscleGroup: 'chest' as const,
      volumeKg: weightKg * 10,
      completedSets: 1,
      loadedSets: [{ weightKg, repetitions: 10 }],
    });
    // 40 exercises, each heavier on 3 days in a row: 80 records in the window.
    const ids = Array.from({ length: 40 }, (_, i) => `e${i}`);
    const sessions = ['2026-11-20', '2026-11-21', '2026-11-22'].map((date, day) => ({
      date,
      exercises: ids.map((id) => exercise(id, 20 + day)),
    }));
    const context = buildCoachContext(
      {
        objective: null,
        weights: [],
        measurements: [],
        sessions,
        plans: [],
        nutrition: [],
        nights: [],
        sleepTargetMinutes: null,
        cardio: [],
        cardioTargetMinutes: null,
        steps: null,
        stepsTarget: null,
        habits: [],
      },
      ['training'],
      30,
      parseLocalDate('2026-11-30'),
    );
    const window = context.training?.current;
    expect(window?.recordCount).toBe(80);
    expect(window?.records).toHaveLength(COACH_MAX_RECORDS);
    expect(window?.records.every((r) => r.date === '2026-11-22')).toBe(true);
    expect(new Set(window?.records.map((r) => r.exercise)).size).toBe(COACH_MAX_RECORDS);
  });
});
