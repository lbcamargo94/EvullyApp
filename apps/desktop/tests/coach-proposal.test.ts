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
  objective: 'fat_loss',
  // A weighing a day in November: the context has an average weight.
  weights: Array.from({ length: 27 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    value: 80,
  })),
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
const context = buildCoachContext(sources, ['body', 'nutrition'], 30, today);
const answer = (calories: string, protein: string) => ({
  ok: true as const,
  text: JSON.stringify({ calories, protein, explanation: 'Seu peso ficou estável.' }),
  inputTokens: 300,
  outputTokens: 40,
});

describe('coach target proposals (README §21.5, §21.2)', () => {
  let dispose: () => Promise<void> = async () => {};
  afterEach(() => dispose());

  const setup = async (available = true) => {
    const coach = memoryCoach({ ok: true, modelIds: ['gpt-x'] });
    const app = await createTestApp(
      fixedClock('2026-11-27T12:00:00.000Z', '2026-11-27'),
      noDialogs,
      noImportFiles,
      undefined,
      noExportFiles,
      undefined,
      undefined,
      { ...coach, available },
    );
    dispose = app.dispose;
    const { handlers } = app;
    const lucas = await handlers['profiles:create']({ ...person, name: 'Lucas' });
    const ana = await handlers['profiles:create']({ ...person, name: 'Ana' });
    const ready = async (profileId: string) => {
      await handlers['coach:set-enabled']({ profileId, enabled: true });
      await handlers['coach:save-key']({ profileId, apiKey: KEY });
      await handlers['coach:set-model']({ profileId, model: 'gpt-x' });
      await handlers['nutrition-targets:set']({
        profileId,
        caloriesKcal: 2200,
        proteinG: 150,
        carbohydrateG: 250,
        fatG: null,
        waterMl: 3000,
      });
    };
    if (available) await ready(lucas.id);
    return { ...app, coach, lucas, ana, ready };
  };

  const propose = async (app: Awaited<ReturnType<typeof setup>>, profileId: string) => {
    const result = await app.handlers['coach:propose-target']({ profileId, context });
    if (!result.ok) throw new Error(`expected a proposal, got ${result.error}`);
    const [proposal] = await app.handlers['coach:proposals']({
      profileId,
      conversationId: result.conversation.id,
    });
    if (!proposal) throw new Error('expected a saved proposal');
    return { conversation: result.conversation, proposal };
  };

  it('sends the computed options with a strict format and saves the pick', async () => {
    const app = await setup();
    app.coach.state.answer = answer('minus_200', 'per_kg_2_0');
    const { conversation, proposal } = await propose(app, app.lucas.id);

    const request = app.coach.state.chats[0];
    expect(request?.instructions).toContain('não crie valores fora das opções');
    expect(request?.format?.name).toBe('nutrition_target_proposal');
    expect(request?.messages[0]?.content).toContain('"id":"minus_200","value":2000');

    expect(conversation).toMatchObject({ kind: 'proposal', title: 'Proposta de meta · 27/11' });
    expect(conversation.messages[0]?.content).toBe('Proponha uma meta nutricional.');
    expect(conversation.messages[1]?.content).toBe('Seu peso ficou estável.');
    expect(proposal).toMatchObject({
      status: 'open',
      stale: false,
      messageId: conversation.messages[1]?.id,
      base: { caloriesKcal: 2200, proteinG: 150, carbohydrateG: 250, fatG: null },
      proposed: { caloriesKcal: 2000, proteinG: 160, carbohydrateG: 250, fatG: null },
      applied: null,
    });
    const usage = await app.handlers['coach:usage']({ profileId: app.lucas.id });
    expect(usage.entries[0]).toMatchObject({ purpose: 'proposal', ok: true });
    // Nothing changed yet (README §21.2).
    expect(
      await app.handlers['nutrition-targets:current']({ profileId: app.lucas.id }),
    ).toMatchObject({ caloriesKcal: 2200, proteinG: 150 });
  });

  it('accepting saves a new target from today with the source and reason', async () => {
    const app = await setup();
    app.coach.state.answer = answer('minus_200', 'keep');
    const { proposal } = await propose(app, app.lucas.id);
    const decided = await app.handlers['coach:decide']({
      profileId: app.lucas.id,
      proposalId: proposal.id,
      decision: { action: 'accept' },
    });
    expect(decided).toMatchObject({
      status: 'accepted',
      applied: { caloriesKcal: 2000, proteinG: 150 },
      decidedAt: '2026-11-27T12:00:00.000Z',
    });
    expect(
      await app.handlers['nutrition-targets:current']({ profileId: app.lucas.id }),
    ).toMatchObject({ caloriesKcal: 2000, proteinG: 150, carbohydrateG: 250, waterMl: 3000 });
    const targets = await app.db
      .selectFrom('nutrition_targets')
      .select(['source', 'reason'])
      .where('profile_id', '=', app.lucas.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    expect(targets).toEqual([
      { source: 'manual', reason: null },
      { source: 'coach', reason: 'Proposta do Evully Coach' },
    ]);
    // A decision is written once.
    await expect(
      app.handlers['coach:decide']({
        profileId: app.lucas.id,
        proposalId: proposal.id,
        decision: { action: 'reject' },
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_decided' });
  });

  it('editing saves the edited values; rejecting changes nothing', async () => {
    const app = await setup();
    app.coach.state.answer = answer('plus_100', 'keep');
    const first = await propose(app, app.lucas.id);
    const edited = await app.handlers['coach:decide']({
      profileId: app.lucas.id,
      proposalId: first.proposal.id,
      decision: {
        action: 'edit',
        values: { caloriesKcal: 2250, proteinG: 155, carbohydrateG: null, fatG: 70 },
      },
    });
    expect(edited).toMatchObject({ status: 'edited', applied: { caloriesKcal: 2250, fatG: 70 } });
    expect(
      await app.handlers['nutrition-targets:current']({ profileId: app.lucas.id }),
    ).toMatchObject({
      caloriesKcal: 2250,
      proteinG: 155,
      carbohydrateG: null,
      fatG: 70,
      waterMl: 3000,
    });

    const second = await propose(app, app.lucas.id);
    const rejected = await app.handlers['coach:decide']({
      profileId: app.lucas.id,
      proposalId: second.proposal.id,
      decision: { action: 'reject' },
    });
    expect(rejected).toMatchObject({ status: 'rejected', applied: null });
    expect(
      await app.handlers['nutrition-targets:current']({ profileId: app.lucas.id }),
    ).toMatchObject({ caloriesKcal: 2250 });
  });

  it('marks an open proposal stale when the target changed since', async () => {
    const app = await setup();
    app.coach.state.answer = answer('keep', 'keep');
    const { conversation } = await propose(app, app.lucas.id);
    await app.handlers['nutrition-targets:set']({
      profileId: app.lucas.id,
      caloriesKcal: 2100,
      proteinG: 150,
      carbohydrateG: null,
      fatG: null,
      waterMl: null,
    });
    const [proposal] = await app.handlers['coach:proposals']({
      profileId: app.lucas.id,
      conversationId: conversation.id,
    });
    expect(proposal?.stale).toBe(true);
  });

  it('keeps only the usage row when the answer is not as asked', async () => {
    const app = await setup();
    for (const text of [
      'not json',
      JSON.stringify({ calories: 'minus_900', protein: 'keep', explanation: 'x' }),
    ]) {
      app.coach.state.answer = { ok: true, text, inputTokens: 10, outputTokens: 5 };
      expect(
        await app.handlers['coach:propose-target']({ profileId: app.lucas.id, context }),
      ).toEqual({ ok: false, error: 'provider_error' });
    }
    expect(await app.handlers['coach:conversations']({ profileId: app.lucas.id })).toEqual([]);
    const usage = await app.handlers['coach:usage']({ profileId: app.lucas.id });
    expect(usage.entries.slice(0, 2)).toMatchObject([
      { purpose: 'proposal', ok: false, error: 'provider_error', inputTokens: 10 },
      { purpose: 'proposal', ok: false, error: 'provider_error' },
    ]);
  });

  it('needs a target and the nutrition module, and sends nothing otherwise', async () => {
    const app = await setup();
    await expect(
      app.handlers['coach:propose-target']({
        profileId: app.lucas.id,
        context: buildCoachContext(sources, ['body'], 30, today),
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_needs_nutrition' });
    await app.handlers['coach:set-enabled']({ profileId: app.ana.id, enabled: true });
    await expect(
      app.handlers['coach:propose-target']({ profileId: app.ana.id, context }),
    ).rejects.toMatchObject({ code: 'coach.no_target' });
    expect(app.coach.state.chats).toHaveLength(0);
  });

  it('isolates profiles and stays off while the Coach is hidden (README §6.1)', async () => {
    const app = await setup();
    await app.ready(app.ana.id);
    app.coach.state.answer = answer('keep', 'keep');
    const { conversation, proposal } = await propose(app, app.lucas.id);
    expect(
      await app.handlers['coach:proposals']({
        profileId: app.ana.id,
        conversationId: conversation.id,
      }),
    ).toEqual([]);
    await expect(
      app.handlers['coach:decide']({
        profileId: app.ana.id,
        proposalId: proposal.id,
        decision: { action: 'accept' },
      }),
    ).rejects.toMatchObject({ code: 'coach.proposal_not_found' });
    await dispose();

    const hidden = await setup(false);
    await expect(
      hidden.handlers['coach:propose-target']({ profileId: hidden.lucas.id, context }),
    ).rejects.toMatchObject({ code: 'coach.unavailable' });
    expect(hidden.coach.state.chats).toHaveLength(0);
  });
});
