import { buildCoachContext, parseLocalDate, type CoachContextSources } from '@evully/domain';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  fixedClock,
  memoryCoach,
  noDialogs,
  noExportFiles,
  noImportFiles,
} from './helpers';

const person = { birthDate: null, sex: null, heightCm: null };
const KEY = 'sk-test-0123456789abcdefghij';

const sources: CoachContextSources = {
  objective: 'muscle_gain',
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
const today = parseLocalDate('2026-11-27');
const context = buildCoachContext(sources, ['training'], 30, today);
const prescription = {
  sets: 3,
  targetType: 'reps' as const,
  minReps: 6,
  maxReps: 8,
  minSeconds: null,
  maxSeconds: null,
  perSide: false,
  minRir: 1,
  maxRir: 2,
  minRestSeconds: 90,
  maxRestSeconds: 120,
  notes: 'Pegada média',
};
type Choice = { item: string; sets: string; reps: string; swap: string };
const answer = (changes: Choice[]) => ({
  ok: true as const,
  text: JSON.stringify({ changes, explanation: 'Você treinou pouco peito.' }),
  inputTokens: 400,
  outputTokens: 50,
});

describe('coach workout proposals (README §21.5, alpha.5)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  const setup = async () => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] });
    const app = await createTestApp(
      fixedClock('2026-11-27T12:00:00.000Z', '2026-11-27'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      coach,
    );
    dispose = app.dispose;
    const { handlers } = app;
    const lucas = await handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await handlers['profiles:create']({ ...person, name: 'Ana' });
    const ready = async (profileId: string) => {
      await handlers['coach:set-enabled']({ profileId, enabled: true });
      await handlers['coach:save-key']({ profileId, apiKey: KEY });
      await handlers['coach:set-model']({ profileId, model: 'gpt-x' });
    };
    await ready(lucas.id);
    const chest = (await handlers['exercises:list']({ profileId: lucas.id })).filter(
      (e) => e.muscleGroup === 'chest',
    );
    const [first, second, third] = chest;
    if (!first || !second || !third) throw new Error('expected chest exercises in the catalog');
    const created = await handlers['workout-plans:create']({ profileId: lucas.id, name: 'Push' });
    const withDay = await handlers['workout-days:add']({
      profileId: lucas.id,
      planId: created.id,
      name: 'PUSH',
      weekday: 1,
    });
    const dayId = withDay.days[0]?.id ?? '';
    await handlers['plan-exercises:add']({
      profileId: lucas.id,
      dayId,
      exerciseId: first.id,
      prescription,
    });
    const plan = await handlers['plan-exercises:add']({
      profileId: lucas.id,
      dayId,
      exerciseId: second.id,
      prescription: { ...prescription, sets: 2, minReps: 10, maxReps: 12 },
    });
    const items = plan.days[0]?.exercises ?? [];
    return { ...app, coach, lucas, ana, ready, plan, items, swapTo: third };
  };

  const propose = async (app: Awaited<ReturnType<typeof setup>>) => {
    const result = await app.handlers['coach:propose-workout']({
      profileId: app.lucas.id,
      planId: app.plan.id,
      context,
    });
    if (!result.ok) throw new Error(`expected a proposal, got ${result.error}`);
    const [proposal] = await app.handlers['coach:workout-proposals']({
      profileId: app.lucas.id,
      conversationId: result.conversation.id,
    });
    return { conversation: result.conversation, proposal };
  };

  const currentPlan = async (app: Awaited<ReturnType<typeof setup>>) =>
    (await app.handlers['workout-plans:list']({ profileId: app.lucas.id })).find(
      (p) => p.id === app.plan.id,
    );

  it('sends the plan and options by ref, and saves the pick without changing the plan', async () => {
    const app = await setup();
    app.coach.state.answer = answer([
      { item: 'e1', sets: 'plus_1', reps: 'reps_8_12', swap: 'keep' },
    ]);
    const { conversation, proposal } = await propose(app);

    expect(app.coach.state.chats[0]).toMatchObject({
      format: { name: 'workout_plan_proposal' },
      instructions: expect.stringContaining('Não crie valores nem exercícios fora das opções'),
    });
    const sent = JSON.stringify(app.coach.state.chats[0]?.messages);
    expect(sent).toContain('ref');
    // Database ids never leave (README §21.5).
    const [bench] = app.items;
    for (const id of [app.plan.id, bench?.id, bench?.exerciseId]) {
      expect(sent).not.toContain(String(id));
    }

    expect(conversation).toMatchObject({ kind: 'proposal', title: 'Proposta de treino · 27/11' });
    expect(proposal).toMatchObject({
      status: 'open',
      stale: false,
      planName: 'Push',
      proposed: [
        {
          planExerciseId: bench?.id,
          before: { sets: 3, minReps: 6, maxReps: 8 },
          after: { sets: 4, minReps: 8, maxReps: 12 },
        },
      ],
      applied: null,
    });
    const usage = await app.handlers['coach:usage']({ profileId: app.lucas.id });
    expect(usage.entries[0]).toMatchObject({ purpose: 'proposal', ok: true });
    const [day] = (await currentPlan(app))?.days ?? [];
    expect(day?.exercises[0]?.prescription.sets).toBe(3);
  });

  it('accepting applies the changes through the plan rules', async () => {
    const app = await setup();
    app.coach.state.answer = answer([
      { item: 'e1', sets: 'plus_1', reps: 'reps_8_12', swap: 'keep' },
      { item: 'e2', sets: 'keep', reps: 'keep', swap: 't1' },
    ]);
    const { proposal } = await propose(app);
    if (!proposal) throw new Error('expected a proposal');
    const swapTo = proposal.proposed[1]?.after.exerciseId;
    const decided = await app.handlers['coach:decide-workout']({
      profileId: app.lucas.id,
      proposalId: proposal.id,
      decision: { action: 'accept' },
    });
    expect(decided).toMatchObject({ status: 'accepted', decidedAt: '2026-11-27T12:00:00.000Z' });
    expect(decided.applied).toHaveLength(2);
    const [bench, other] = (await currentPlan(app))?.days[0]?.exercises ?? [];
    expect(bench?.prescription).toMatchObject({
      sets: 4,
      minReps: 8,
      maxReps: 12,
      minRir: 1,
      notes: 'Pegada média',
    });
    expect(other).toMatchObject({ exerciseId: swapTo, prescription: { sets: 2, minReps: 10 } });
    await expect(
      app.handlers['coach:decide-workout']({
        profileId: app.lucas.id,
        proposalId: proposal.id,
        decision: { action: 'reject' },
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_decided' });
  });

  it('editing applies only the kept changes; rejecting changes nothing', async () => {
    const app = await setup();
    const both = [
      { item: 'e1', sets: 'minus_1', reps: 'keep', swap: 'keep' },
      { item: 'e2', sets: 'plus_1', reps: 'keep', swap: 'keep' },
    ];
    app.coach.state.answer = answer(both);
    const first = await propose(app);
    const edited = await app.handlers['coach:decide-workout']({
      profileId: app.lucas.id,
      proposalId: first.proposal?.id ?? '',
      decision: { action: 'edit', keep: [app.items[1]?.id ?? ''] },
    });
    expect(edited).toMatchObject({ status: 'edited', applied: [{ after: { sets: 3 } }] });
    let sets = (await currentPlan(app))?.days[0]?.exercises.map((e) => e.prescription.sets);
    expect(sets).toEqual([3, 3]);

    const second = await propose(app);
    expect(
      await app.handlers['coach:decide-workout']({
        profileId: app.lucas.id,
        proposalId: second.proposal?.id ?? '',
        decision: { action: 'reject' },
      }),
    ).toMatchObject({ status: 'rejected', applied: null });
    sets = (await currentPlan(app))?.days[0]?.exercises.map((e) => e.prescription.sets);
    expect(sets).toEqual([3, 3]);
  });

  it('marks it stale when the plan changed, and skips a removed exercise', async () => {
    const app = await setup();
    app.coach.state.answer = answer([
      { item: 'e1', sets: 'plus_1', reps: 'keep', swap: 'keep' },
      { item: 'e2', sets: 'plus_1', reps: 'keep', swap: 'keep' },
    ]);
    const { conversation } = await propose(app);
    await app.handlers['plan-exercises:remove']({
      profileId: app.lucas.id,
      id: app.items[0]?.id ?? '',
    });
    const [proposal] = await app.handlers['coach:workout-proposals']({
      profileId: app.lucas.id,
      conversationId: conversation.id,
    });
    expect(proposal?.stale).toBe(true);
    const decided = await app.handlers['coach:decide-workout']({
      profileId: app.lucas.id,
      proposalId: proposal?.id ?? '',
      decision: { action: 'accept' },
    });
    expect(decided.applied?.map((c) => c.planExerciseId)).toEqual([app.items[1]?.id]);
    expect((await currentPlan(app))?.days[0]?.exercises[0]?.prescription.sets).toBe(3);
  });

  it('keeps only the usage row when the answer is not as asked; "keep all" saves no proposal', async () => {
    const app = await setup();
    for (const changes of [
      [{ item: 'e7', sets: 'keep', reps: 'keep', swap: 'keep' }],
      [{ item: 'e1', sets: 'plus_9', reps: 'keep', swap: 'keep' }],
    ]) {
      app.coach.state.answer = answer(changes);
      expect(
        await app.handlers['coach:propose-workout']({
          profileId: app.lucas.id,
          planId: app.plan.id,
          context,
        }),
      ).toEqual({ ok: false, error: 'provider_error' });
    }
    expect(await app.handlers['coach:conversations']({ profileId: app.lucas.id })).toEqual([]);

    app.coach.state.answer = answer([]);
    const { conversation, proposal } = await propose(app);
    expect(conversation.messages[1]?.content).toBe('Você treinou pouco peito.');
    expect(proposal).toBeUndefined();
  });

  it('needs the training module and an active plan with exercises', async () => {
    const app = await setup();
    await expect(
      app.handlers['coach:propose-workout']({
        profileId: app.lucas.id,
        planId: app.plan.id,
        context: buildCoachContext(sources, ['body'], 30, today),
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_needs_training' });
    const empty = await app.handlers['workout-plans:create']({
      profileId: app.lucas.id,
      name: 'Vazio',
    });
    await expect(
      app.handlers['coach:propose-workout']({ profileId: app.lucas.id, planId: empty.id, context }),
    ).rejects.toMatchObject({ code: 'coach.plan_empty' });
    await app.handlers['workout-plans:update']({
      profileId: app.lucas.id,
      id: app.plan.id,
      name: 'Push',
      status: 'archived',
    });
    await expect(
      app.handlers['coach:propose-workout']({
        profileId: app.lucas.id,
        planId: app.plan.id,
        context,
      }),
    ).rejects.toMatchObject({ code: 'workout_plan.not_found' });
    expect(app.coach.state.chats).toHaveLength(0);
  });

  it('isolates profiles (README §6.1)', async () => {
    const app = await setup();
    await app.ready(app.ana.id);
    app.coach.state.answer = answer([{ item: 'e1', sets: 'plus_1', reps: 'keep', swap: 'keep' }]);
    await expect(
      app.handlers['coach:propose-workout']({
        profileId: app.ana.id,
        planId: app.plan.id,
        context,
      }),
    ).rejects.toMatchObject({ code: 'workout_plan.not_found' });
    const { conversation, proposal } = await propose(app);
    expect(
      await app.handlers['coach:workout-proposals']({
        profileId: app.ana.id,
        conversationId: conversation.id,
      }),
    ).toEqual([]);
    await expect(
      app.handlers['coach:decide-workout']({
        profileId: app.ana.id,
        proposalId: proposal?.id ?? '',
        decision: { action: 'accept' },
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_not_found' });
    // Nutrition and workout proposals do not mix.
    expect(
      await app.handlers['coach:proposals']({
        profileId: app.lucas.id,
        conversationId: conversation.id,
      }),
    ).toEqual([]);
  });
});
