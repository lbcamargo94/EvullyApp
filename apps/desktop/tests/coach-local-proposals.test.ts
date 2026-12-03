import { buildCoachContext, parseLocalDate, type CoachContextSources } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import type { Clock } from '../src/modules/shared/ports';
import { createTestApp, memoryCoach, noDialogs, noExportFiles, noImportFiles } from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const TODAY = '2026-12-03';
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
const month = (modules: ('body' | 'nutrition' | 'training')[]) =>
  buildCoachContext(empty, modules, 30, parseLocalDate(TODAY));
const food = {
  name: 'Arroz branco cozido',
  brand: null,
  referenceAmount: 100,
  referenceUnit: 'g',
  caloriesKcal: 128,
  proteinG: 2.5,
  carbohydrateG: 28.1,
  fatG: 0.2,
  fiberG: 1.6,
  sodiumMg: 1,
  source: null,
} as const;

/** `YYYY-MM-DD`, `offset` days before today. */
const before = (offset: number) =>
  new Date(Date.parse(TODAY) - offset * 86_400_000).toISOString().slice(0, 10);

/** A clock whose day the test moves. */
function movableClock(start: string) {
  let today = start;
  const clock: Clock = {
    nowIso: () => `${today}T12:00:00.000Z`,
    today: () => parseLocalDate(today),
    localTime: () => '12:00',
    localToIso: (date, t) => `${date}T${t}:00.000Z`,
    isoToLocal: (iso) => ({ date: parseLocalDate(iso.slice(0, 10)), time: iso.slice(11, 16) }),
  };
  return { clock, goTo: (date: string) => (today = date) };
}

describe('local Coach proposals (README §21.6)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  // The Coach AI hidden, as in the installed app: rule proposals still work.
  const setup = async () => {
    const { clock, goTo } = movableClock(TODAY);
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] }, true);
    const app = await createTestApp(
      clock,
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      { ...coach, available: false },
    );
    dispose = app.dispose;
    const lucas = await app.handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await app.handlers['profiles:create']({ ...person, name: 'Ana' });
    return { ...app, coach, lucas, ana, goTo };
  };

  it('says what is missing and proposes nothing without the data', async () => {
    const { handlers, lucas, coach } = await setup();
    const result = await handlers['coach:propose-local-target']({
      profileId: lucas.id,
      context: month(['body', 'nutrition']),
    });
    if (!result.ok) throw new Error('proposal failed');
    expect(result.conversation).toMatchObject({
      title: 'Revisão da meta · 03/12',
      kind: 'proposal',
    });
    const [question, answer] = result.conversation.messages;
    expect(question?.sent?.promptVersion).toBe('coach.target_rule@1');
    expect(answer?.model).toBe('local');
    expect(answer?.content).toContain('Não há meta nutricional em vigor.');
    const proposals = await handlers['coach:proposals']({
      profileId: lucas.id,
      conversationId: result.conversation.id,
    });
    expect(proposals).toEqual([]);
    expect(coach.state.chats).toHaveLength(0);
  });

  it('proposes 100 kcal less when the weight stalls, and applies it on accept', async () => {
    const { handlers, lucas, ana, goTo } = await setup();
    const profileId = lucas.id;
    await handlers['projects:create']({
      profileId,
      name: 'Verão',
      objective: 'fat_loss',
      startDate: before(40),
      targetDate: '2027-03-01',
    });
    const rice = await handlers['foods:create'](food);
    for (let offset = 27; offset >= 0; offset--) {
      const date = before(offset);
      goTo(date);
      await handlers['weights:register']({
        profileId,
        measuredOn: date,
        measuredAt: `${date}T07:00:00.000Z`,
        weightKg: 80,
        tagIds: [],
        notes: null,
      });
      if (offset < 14) {
        const meal = { mealType: 'lunch' as const, mealName: null };
        await handlers['nutrition:add']({
          profileId,
          logDate: date,
          ...meal,
          foodId: rice.id,
          quantity: 300,
        });
        await handlers['nutrition:set-meal-consumed']({ profileId, date, ...meal, consumed: true });
      }
    }
    goTo(before(20));
    await handlers['nutrition-targets:set']({
      profileId,
      caloriesKcal: 2000,
      proteinG: 150,
      carbohydrateG: null,
      fatG: null,
      waterMl: null,
    });
    goTo(TODAY);

    const result = await handlers['coach:propose-local-target']({
      profileId,
      context: month(['body', 'nutrition']),
    });
    if (!result.ok) throw new Error('proposal failed');
    expect(result.conversation.messages[1]?.content).toContain(
      'Para perda de gordura, o peso não caiu nas últimas 3 semanas.',
    );
    const [proposal] = await handlers['coach:proposals']({
      profileId,
      conversationId: result.conversation.id,
    });
    expect(proposal?.proposed).toMatchObject({ caloriesKcal: 1900, proteinG: 150 });
    // Accepting needs no AI: the target changes from today, with source "coach".
    const decided = await handlers['coach:decide']({
      profileId,
      proposalId: proposal?.id ?? '',
      decision: { action: 'accept' },
    });
    expect(decided).toMatchObject({ status: 'accepted', applied: { caloriesKcal: 1900 } });
    const day = await handlers['nutrition:day']({ profileId, date: TODAY });
    expect(day.target).toMatchObject({ caloriesKcal: 1900, effectiveFrom: TODAY });
    // Each profile apart.
    expect(await handlers['coach:conversations']({ profileId: ana.id })).toHaveLength(0);
    await expect(
      handlers['coach:decide']({
        profileId: ana.id,
        proposalId: proposal?.id ?? '',
        decision: { action: 'reject' },
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_not_found' });
  });

  it('reviews a workout plan and needs workouts to propose', async () => {
    const { handlers, lucas } = await setup();
    const plan = await handlers['workout-plans:create']({ profileId: lucas.id, name: 'Push' });
    const day = await handlers['workout-days:add']({
      profileId: lucas.id,
      planId: plan.id,
      name: 'PUSH',
      weekday: 1,
    });
    const [bench] = (await handlers['exercises:list']({ profileId: lucas.id })).filter(
      (e) => e.muscleGroup === 'chest',
    );
    if (!bench) throw new Error('expected a chest exercise');
    await handlers['plan-exercises:add']({
      profileId: lucas.id,
      dayId: day.days[0]?.id ?? '',
      exerciseId: bench.id,
      prescription: {
        sets: 3,
        targetType: 'reps',
        minReps: 6,
        maxReps: 8,
        minSeconds: null,
        maxSeconds: null,
        perSide: false,
        minRir: null,
        maxRir: null,
        minRestSeconds: null,
        maxRestSeconds: null,
        notes: null,
      },
    });
    const result = await handlers['coach:propose-local-workout']({
      profileId: lucas.id,
      planId: plan.id,
      context: month(['training']),
    });
    if (!result.ok) throw new Error('proposal failed');
    expect(result.conversation.title).toBe('Revisão do treino · 03/12');
    expect(result.conversation.messages[1]?.content).toContain(
      'Nenhum treino nas últimas 4 semanas.',
    );
    await expect(
      handlers['coach:propose-local-workout']({
        profileId: lucas.id,
        planId: plan.id,
        context: buildCoachContext(empty, ['training'], 7, parseLocalDate(TODAY)),
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_period' });
  });
});
